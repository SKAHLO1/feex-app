import { randomUUID } from "node:crypto";
import bs58 from "bs58";
import {
  address,
  appendTransactionMessageInstructions,
  blockhash,
  compileTransaction,
  createTransactionMessage,
  createNoopSigner,
  getTransactionEncoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from "@solana/kit";
import {
  getTransferCheckedInstruction,
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import { devnetRpc, inspectTransfer, mint } from "./rpc";

const memo = address("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
export type Intent = {
  id: string;
  wallet: string;
  source: string;
  destination: string;
  recipient: string;
  atomic: string;
  created: number;
  expires: number;
  blockhash: string;
  lastValidBlockHeight: number;
  wire: string;
  createRecipient?: boolean;
  signature?: string;
  slot?: number;
};
function unavailable(message: string): never {
  throw Object.assign(Error(message), { safe: true });
}
export async function tokenAccounts(owner: string, rpc = devnetRpc) {
  const data = await rpc("getTokenAccountsByOwner", [
    address(owner),
    { mint },
    { encoding: "jsonParsed", commitment: "finalized" },
  ]);
  return data.value
    .filter((row: any) => {
      const info = row.account.data?.parsed?.info;
      return (
        row.account.owner === TOKEN_PROGRAM_ADDRESS &&
        info?.state === "initialized" &&
        info.owner === owner &&
        info.mint === mint &&
        info.tokenAmount.decimals === 6
      );
    })
    .map((row: any) => ({
      key: address(row.pubkey),
      amount: BigInt(row.account.data.parsed.info.tokenAmount.amount),
    })) as { key: string; amount: bigint }[];
}
export async function prepare(
  wallet: string,
  cents: number,
  rpc = devnetRpc,
): Promise<Intent> {
  const recipient = process.env.DEVNET_RECIPIENT_OWNER;
  const destination = process.env.DEVNET_TEST_RECIPIENT;
  if (
    !recipient ||
    !destination ||
    recipient === wallet ||
    cents < 1 ||
    cents > 1000
  )
    unavailable(
      "Use a separate Devnet recipient and an amount up to 10 test USDC.",
    );
  const atomic = BigInt(cents) * 10000n;
  const [sources, targets] = await Promise.all([
    tokenAccounts(wallet, rpc),
    tokenAccounts(recipient, rpc),
  ]);
  const source = sources.find((row) => row.amount >= atomic)?.key;
  const createRecipient = !targets.some((row) => row.key === destination);
  if (createRecipient) {
    const [expected] = await findAssociatedTokenPda({
      owner: address(recipient),
      mint: address(mint),
      tokenProgram: TOKEN_PROGRAM_ADDRESS,
    });
    if (destination !== expected)
      unavailable("Check the receiving Devnet USDC account.");
  }
  if (!source)
    unavailable(
      "The linked wallet needs enough Devnet USDC in one token account.",
    );
  const { value } = await rpc("getLatestBlockhash", [
    { commitment: "finalized" },
  ]);
  const id = randomUUID(),
    created = Date.now();
  const message = pipe(
    createTransactionMessage({ version: "legacy" }),
    (m) => setTransactionMessageFeePayer(address(wallet), m),
    (m) =>
      setTransactionMessageLifetimeUsingBlockhash(
        {
          blockhash: blockhash(value.blockhash),
          lastValidBlockHeight: BigInt(value.lastValidBlockHeight),
        },
        m,
      ),
    (m) =>
      appendTransactionMessageInstructions(
        [
          ...(createRecipient
            ? [
                getCreateAssociatedTokenIdempotentInstruction({
                  payer: createNoopSigner(address(wallet)),
                  ata: address(destination),
                  owner: address(recipient),
                  mint: address(mint),
                  tokenProgram: TOKEN_PROGRAM_ADDRESS,
                }),
              ]
            : []),
          {
            programAddress: memo,
            data: new TextEncoder().encode("Feex Devnet " + id),
          },
          getTransferCheckedInstruction({
            source: address(source),
            mint: address(mint),
            destination: address(destination),
            authority: address(wallet),
            amount: atomic,
            decimals: 6,
          }),
        ],
        m,
      ),
  );
  const wire = Buffer.from(
    getTransactionEncoder().encode(compileTransaction(message)),
  ).toString("base64");
  return {
    id,
    wallet,
    source,
    destination,
    recipient,
    atomic: String(atomic),
    created,
    expires: created + 120000,
    blockhash: value.blockhash,
    lastValidBlockHeight: value.lastValidBlockHeight,
    wire,
    createRecipient,
  };
}
export function checkIntent(tx: any, intent: Intent) {
  const msg = tx.transaction.message;
  // Wallets may prepend one compute limit and one priority fee, in either order.
  const budget = new Set<number>();
  for (const ix of msg.instructions) {
    if (ix.programId !== "ComputeBudget111111111111111111111111111111") break;
    const bytes =
      typeof ix.data === "string" && ix.data.length <= 13
        ? bs58.decodeUnsafe(ix.data)
        : undefined;
    if (
      !bytes ||
      !Array.isArray(ix.accounts) ||
      ix.accounts.length ||
      budget.has(bytes[0]) ||
      !(
        (bytes[0] === 2 && bytes.length === 5) ||
        (bytes[0] === 3 && bytes.length === 9)
      )
    )
      return "Unexpected compute budget instruction.";
    budget.add(bytes[0]);
  }
  const offset = budget.size + (intent.createRecipient ? 1 : 0);
  const [reference, transfer] = msg.instructions.slice(offset);
  if (intent.createRecipient) {
    const setup = msg.instructions[budget.size],
      info = setup?.parsed?.info;
    if (
      setup?.programId !== ASSOCIATED_TOKEN_PROGRAM_ADDRESS ||
      setup.parsed?.type !== "createIdempotent" ||
      info?.source !== intent.wallet ||
      info.account !== intent.destination ||
      info.wallet !== intent.recipient ||
      info.mint !== mint ||
      info.tokenProgram !== TOKEN_PROGRAM_ADDRESS ||
      info.systemProgram !== "11111111111111111111111111111111"
    )
      return "Unexpected receiving account setup.";
  }
  if (
    intent.destination !== process.env.DEVNET_TEST_RECIPIENT ||
    intent.recipient !== process.env.DEVNET_RECIPIENT_OWNER ||
    msg.accountKeys[0]?.pubkey !== intent.wallet ||
    msg.recentBlockhash !== intent.blockhash ||
    msg.instructions.length !== 2 + offset ||
    reference?.programId !== memo ||
    reference.parsed !== "Feex Devnet " + intent.id ||
    transfer?.parsed?.info?.source !== intent.source ||
    !Number.isInteger(tx.blockTime) ||
    tx.blockTime * 1000 < intent.created - 30000 ||
    tx.blockTime * 1000 > intent.expires
  )
    return "Transfer does not match this Devnet request.";
  return inspectTransfer(
    tx,
    intent.wallet,
    intent.destination,
    intent.atomic,
    intent.createRecipient ? budget.size : undefined,
  );
}
