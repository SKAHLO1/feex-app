"use client";
import { Brand } from "../Brand";
import { ActionIcon } from "../workspace/ActionIcon";
import { useState } from "react";
export default function Check() {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  return (
    <main className="detail gate">
      <Brand />
      <h1>Check a transfer</h1>
      <p>
        Check transaction status on Solana Devnet. Card funding and token
        amounts require separate verification.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const signature = String(
            new FormData(e.currentTarget).get("signature"),
          ).trim();
          setBusy(true);
          setMessage("");
          try {
            const response = await fetch("/api/v1/devnet/lookup", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ signature }),
            });
            const data = await response.json();
            setMessage(data.message || "Lookup unavailable. Try again later.");
          } catch {
            setMessage("Lookup unavailable. Try again later.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label htmlFor="sig">Public transaction signature</label>
        <input
          id="sig"
          name="signature"
          required
          autoComplete="off"
          maxLength={88}
          disabled={busy}
          onChange={() => setMessage("")}
        />
        <button disabled={busy} className="cta">
          {busy ? "Checking…" : "Check transfer"} <ActionIcon name="next" />
        </button>
        <output className="result" aria-live="polite">
          {message}
        </output>
      </form>
    </main>
  );
}
