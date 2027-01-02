"use client";
import { useEffect, useState } from "react";
import { getWallets } from "@wallet-standard/app";
import bs58 from "bs58";
import { ActionIcon } from "./ActionIcon";

export function DevnetTransfer({
  state,
  run,
  command,
}: {
  state: any;
  run: (fn: () => Promise<void>) => Promise<void>;
  command: (name: string, data?: any, version?: number) => Promise<any>;
}) {
  const [wallets, setWallets] = useState<any[]>([]);
  const [now, setNow] = useState(0);
  const [signature, setSignature] = useState("");
  const intent = state.intent;
  const [history, setHistory] = useState<
    {
      id: string;
      atomic: string;
      slot: number;
      signature: string;
      verifiedAt: string;
    }[]
  >([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/v1/workspace/receipts", { signal: abort.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const list = await r.json();
        if (!abort.signal.aborted) {
          setHistory(list);
          setFailed(false);
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) setFailed(true);
      });
    return () => abort.abort();
  }, [intent?.slot]);
  const prior = history.filter((x) => x.id !== intent?.id);
  useEffect(() => {
    const registry = getWallets();
    const sync = () =>
      setWallets(
        registry
          .get()
          .filter(
            (w) =>
              w.chains.includes("solana:devnet") &&
              w.features["standard:connect"] &&
              w.features["solana:signMessage"] &&
              w.features["solana:signAndSendTransaction"],
          ),
      );
    sync();
    const off = registry.on("register", sync),
      remove = registry.on("unregister", sync);
    return () => {
      off();
      remove();
    };
  }, []);
  useEffect(() => {
    setNow(Date.now());
    setSignature(
      intent ? localStorage.getItem("devnet:" + intent.id) || "" : "",
    );
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [intent?.id]);
  const pending = intent && !intent.slot;
  const active = pending && now && now < intent.expires;
  async function connect(wallet: any, send = false) {
    const { accounts } = await wallet.features["standard:connect"].connect();
    const account = send
      ? accounts.find((a: any) => a.address === state.wallet)
      : accounts[0];
    if (!account) throw Error("Select the linked account in your wallet.");
    if (!send) {
      const { challenge } = await command("challenge");
      const [signed] = await wallet.features["solana:signMessage"].signMessage({
        account,
        message: new TextEncoder().encode(challenge),
      });
      await command(
        "link",
        { address: account.address, signature: bs58.encode(signed.signature) },
        state.version + 1,
      );
      return;
    }
    if (
      Date.now() >= intent.expires ||
      signature ||
      localStorage.getItem("devnet:" + intent.id)
    )
      throw Error("Check the previous transfer in your wallet.");
    const [sent] = await wallet.features[
      "solana:signAndSendTransaction"
    ].signAndSendTransaction({
      account,
      chain: "solana:devnet",
      transaction: Uint8Array.from(atob(intent.wire), (c) => c.charCodeAt(0)),
    });
    const sig = bs58.encode(sent.signature);
    setSignature(sig);
    localStorage.setItem("devnet:" + intent.id, sig);
  }
  return (
    <div className="split equal wallet-layout">
      <div className="panel">
        <h3>Solana Devnet</h3>
        <p>
          Test USDC only. Transfers here do not fund a Vibed card. Use a Devnet
          account with test SOL for network fees.
        </p>
        {state.wallet && (
          <>
            <strong>Linked wallet</strong>
            <p>{state.wallet}</p>
            <details><summary>Manage linked wallets</summary>
              <p>Select another account in your wallet extension and sign a new link request to add it.</p>
              {(state.wallets ?? [state.wallet]).map((address:string)=><div key={address}>
                <p>{address}</p>
                {address!==state.wallet && <button onClick={()=>run(()=>command("switchWallet",{address}))}>Make active</button>}
                <button onClick={()=>{ if(confirm("Unlink "+address+"?")) run(()=>command("unlinkWallet",{address})); }}>Unlink wallet</button>
              </div>)}
            </details>
          </>
        )}
        {!wallets.length && (
          <p>
            Open Feex in a browser with a compatible Wallet Standard extension
            and enable Devnet.
          </p>
        )}
        {!pending &&
          wallets.map((w, i) => (
            <button key={i} onClick={() => run(() => connect(w))}>
              <ActionIcon name="link" />
              Link {w.name}
            </button>
          ))}
        {!state.devnetReady ? (
          <p>The Devnet receiving account has not been configured yet.</p>
        ) : (
          state.wallet &&
          !active && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const amount = Math.round(
                  Number(new FormData(e.currentTarget).get("amount")) * 100,
                );
                run(() => command("prepare", { amount }));
              }}
            >
              {pending && (
                <p>
                  Check your wallet for a previous transfer first. A new request
                  replaces this reference.
                </p>
              )}
              <label>
                Test USDC
                <input
                  type="number"
                  step=".01"
                  min=".01"
                  max="10"
                  required
                  name="amount"
                  defaultValue="1"
                />
              </label>
              <button className="cta">
                Prepare transfer <ActionIcon name="next" />
              </button>
            </form>
          )
        )}
      </div>
      <div className="panel receipt">
        <h3>Devnet receipt</h3>
        {!intent && (
          <p>
            Prepare a request to review the amount and recipient before signing.
          </p>
        )}
        {intent && (
          <>
            <h2>{(Number(intent.atomic) / 1000000).toFixed(2)} USDC</h2>
            <strong>Receiving wallet</strong>
            <p>{intent.recipient}</p>
            <strong>Token account</strong>
            <p>{intent.destination}</p>
            {intent.createRecipient && !intent.slot && (
              <p role="status">
                This transfer also sets up the recipient’s Devnet USDC account
                if needed. Your sending wallet pays the account deposit and
                network fee in test SOL. Review both in your wallet.
              </p>
            )}
            <strong>Reference</strong>
            <p>{intent.id}</p>
            {intent.slot ? (
              <p role="status" className="verified">
                <ActionIcon name="check" />
                Verified in slot {intent.slot}
              </p>
            ) : (
              <>
                <p>
                  {signature
                    ? "Check finality after the wallet submits your transaction."
                    : active
                      ? "Review in your wallet within " +
                        Math.ceil((intent.expires - now) / 1000) +
                        " seconds."
                      : "Signing window expired. You can still verify an earlier transfer."}
                </p>
                {active &&
                  !signature &&
                  wallets.map((w, i) => (
                    <button
                      key={i}
                      className="cta"
                      onClick={() => run(() => connect(w, true))}
                    >
                      Review in {w.name}
                    </button>
                  ))}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(() => command("proof", { id: intent.id, signature }));
                  }}
                >
                  <label>
                    Transaction signature
                    <input
                      value={signature}
                      onChange={(e) => setSignature(e.target.value.trim())}
                      required
                      maxLength={88}
                    />
                  </label>
                  <button className="cta" disabled={!signature}>
                    <ActionIcon name="check" />
                    Verify on Devnet
                  </button>
                </form>
              </>
            )}
          </>
        )}
        {(intent?.signature || signature) && (
          <a
            className="action-link"
            target="_blank"
            rel="noreferrer"
            href={
              "https://explorer.solana.com/tx/" +
              encodeURIComponent(intent?.signature || signature) +
              "?cluster=devnet"
            }
          >
            View on Solana Explorer <ActionIcon name="external" />
          </a>
        )}
      </div>
      {(prior.length > 0 || failed) && (
        <div className="panel receipt-history">
          <h3>Previous Devnet receipts</h3>
          {failed && (
            <p role="alert">
              Couldn’t load receipt history. Refresh to try again.
            </p>
          )}
          {prior.map((item) => (
            <a
              className="row"
              key={item.id}
              href={
                "https://explorer.solana.com/tx/" +
                encodeURIComponent(item.signature) +
                "?cluster=devnet"
              }
              target="_blank"
              rel="noreferrer"
            >
              <span>
                {(Number(item.atomic) / 1000000).toFixed(2)} USDC
                <small>{new Date(item.verifiedAt).toLocaleDateString()}</small>
              </span>
              <b>Slot {item.slot}</b>
              <ActionIcon name="external" />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
