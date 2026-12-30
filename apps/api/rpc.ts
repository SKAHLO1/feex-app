import { request, Agent } from "node:https";
import { lookup } from "node:dns/promises";
import ipaddr from "ipaddr.js";
import { z } from "zod";
const host = "api.devnet.solana.com";
export function publicAddress(ip: string) {
  const addr = ipaddr.parse(ip);
  if (addr.kind() !== "ipv4" || addr.range() !== "unicast")
    throw Error("Unsafe address");
  return ip;
}
export async function devnetRpc(
  method:
    | "getLatestBlockhash"
    | "simulateTransaction"
    | "getMultipleAccounts"
    | "getTokenAccountsByOwner"
    | "getTransaction"
    | "getBlockHeight",
  params: unknown[],
): Promise<any> {
  const proxied =
    process.env.FEEX_TRUST_PROXY === "true" && !!process.env.HTTPS_PROXY;
  const answers = proxied ? [] : await lookup(host, { all: true, family: 4 });
  const [address] = answers.map((a) => publicAddress(a.address));
  if (!proxied && !address) throw Error();
  const body = JSON.stringify({
    jsonrpc: "2.0",
    method,
    id: 1,
    params,
  });
  return new Promise<any>((resolve, reject) => {
    // Connect directly to the vetted address. Keep the original hostname for SNI and certificate verification.
    const req = request(
      {
        hostname: host,
        servername: host,
        path: "/",
        method: "POST",
        agent: proxied ? new Agent({ proxyEnv: process.env }) : false,
        family: 4,
        lookup: proxied
          ? undefined
          : (_name, _opts, cb) => cb(null, address, 4),
        minVersion: "TLSv1.2",
        rejectUnauthorized: true,
        signal: AbortSignal.timeout(8000),
        headers: { "Content-Type": "application/json" },
      },
      (res) => {
        res.on("error", reject);
        if (res.statusCode !== 200) {
          res.destroy();
          reject(Error());
          return;
        }
        const parts: Buffer[] = [];
        let n = 0;
        res.on("data", (b: Buffer) => {
          n += b.length;
          if (n > 2_000_000) {
            res.destroy(Error());
            return;
          }
          parts.push(b);
        });
        res.on("end", () => {
          try {
            const raw = JSON.parse(Buffer.concat(parts).toString());
            if (raw.id !== 1 || raw.error || !("result" in raw))
              throw Error("Devnet RPC unavailable");
            resolve(raw.result);
          } catch (e) {
            reject(e);
          }
        });
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

export async function transaction(
  signature: string,
  inspect?: (tx: any) => string,
) {
  const raw = {
    id: 1,
    result: await devnetRpc("getTransaction", [
      signature,
      {
        encoding: "jsonParsed",
        commitment: "finalized",
        maxSupportedTransactionVersion: 0,
      },
    ]),
  };
  const { result } = z
    .object({
      id: z.literal(1),
      result: z
        .object({
          slot: z.number().int(),
          transaction: z.object({ signatures: z.array(z.string()) }),
          meta: z.object({
            err: z.union([
              z.null(),
              z.string(),
              z.record(z.string(), z.unknown()),
            ]),
          }),
        })
        .nullable(),
    })
    .parse(raw);
  if (result === null) return "No finalized transaction found on Devnet.";
  if (result.transaction.signatures[0] !== signature) throw Error();
  if (inspect && result.meta.err === null) return inspect(raw.result);
  return result.meta.err === null
    ? "Transaction finalized in slot " + result.slot + "."
    : "Transaction failed.";
}
export const mint = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
export function inspectTransfer(
  tx: any,
  wallet: string,
  recipient: string,
  atomic: string,
  verifiedSetupIndex?: number,
) {
  const msg = tx.transaction.message;
  const ix = msg.instructions.filter(
    (x: any) =>
      x.programId === "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" &&
      x.parsed?.type === "transferChecked",
  );
  if (
    ix.length !== 1 ||
    tx.meta.err !== null ||
    tx.meta.innerInstructions?.some(
      (i: any) =>
        i.instructions.length &&
        (verifiedSetupIndex === undefined ||
          i.index !== verifiedSetupIndex ||
          i.instructions.some(
            (ix: any) =>
              ![
                "11111111111111111111111111111111",
                "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
              ].includes(ix.programId),
          )),
    )
  )
    return "Unsupported transfer";
  const a = ix[0].parsed.info;
  const balances = (arr: any[], account: string, owner: string) =>
    arr.find(
      (b) =>
        msg.accountKeys[b.accountIndex]?.pubkey === account &&
        b.mint === mint &&
        b.owner === owner &&
        b.uiTokenAmount.decimals === 6,
    )?.uiTokenAmount.amount;
  const newAccount =
    verifiedSetupIndex !== undefined &&
    !tx.meta.preTokenBalances.some(
      (b: any) => msg.accountKeys[b.accountIndex]?.pubkey === recipient,
    );
  const before = newAccount
    ? "0"
    : balances(
        tx.meta.preTokenBalances,
        recipient,
        process.env.DEVNET_RECIPIENT_OWNER!,
      );
  const after = balances(
    tx.meta.postTokenBalances,
    recipient,
    process.env.DEVNET_RECIPIENT_OWNER!,
  );
  if (
    !process.env.DEVNET_RECIPIENT_OWNER ||
    !before ||
    !after ||
    !balances(tx.meta.preTokenBalances, a.source, wallet) ||
    !msg.accountKeys.some((k: any) => k.pubkey === wallet && k.signer) ||
    a.authority !== wallet ||
    a.destination !== recipient ||
    a.mint !== mint ||
    a.tokenAmount.decimals !== 6 ||
    a.tokenAmount.amount !== atomic ||
    BigInt(after) - BigInt(before) !== BigInt(atomic)
  )
    return "Transfer mismatch";
  return "Verified Devnet USDC transfer";
}
