"use client";

import { useEffect, useRef, useState } from "react";

type Entry = {
  id: string;
  kind: string;
  created: string;
  verdict: string | null;
  evidence: {
    status: string;
    received: number;
    history?: string;
    ledger?: string;
    creditedCents?: number | null;
  } | null;
};

export type PaymentEvidenceData = {
  quotedAt: string;
  entries: Entry[];
  notes: { id: string; created: string; text: string }[];
  canWriteNote: boolean;
};

const eventLabels: Record<string, string> = {
  escalate: "Case escalated",
  resolve: "Review resolved",
  reconcile: "Credit evidence checked",
  pay: "Payment checked after submission",
  short: "Simulated short payment",
  refresh: "Provider status checked",
  webhookRefresh: "Provider checked after a signed webhook",
  review: "Review started",
  proposeReturn: "Demo return proposed",
  closeDemo: "Demo return recorded",
};

const matchLabels: Record<string, string> = {
  missing: "No matching credit reference",
  matched: "Matching credit reference found",
  ambiguous: "Multiple matching records",
  stale: "Records marked stale",
  unavailable: "Records unavailable",
  wrongCard: "Credit references a different card",
};

const verdictLabels: Record<string, string> = {
  PENDING: "Credit evidence pending",
  SANDBOX_FUNDED: "Sandbox credit verified",
  ACTIVATING: "Card activation pending",
  STALE: "Waiting for current records",
  REVIEW_SHORT: "Payment amount is short",
  REVIEW_MISMATCH: "Payment or credit amount needs review",
  REVIEW_FAILURE: "Provider reported a failed payment",
};

const timestamp = (value: string) =>
  new Date(value).toISOString().slice(0, 16).replace("T", " ") + " UTC";

export function PaymentEvidence({
  id, version, busy, load, saveNote,
}: {
  id: string;
  version: number;
  busy: boolean;
  load: (id: string) => Promise<PaymentEvidenceData>;
  saveNote: (text: string, key: string) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<PaymentEvidenceData>();
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [retry, setRetry] = useState(0);
  const pending = useRef<{ text: string; key: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setError("");
    load(id).then(
      (value) => { if (active) setData(value); },
      (failure) => { if (active) setError(failure.message); },
    );
    return () => { active = false; };
  }, [id, version, open, load, retry]);

  return (
    <details className="payment-evidence" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Payment evidence</summary>
      {open && (
        <>
          {error && (
            <p role="alert">
              {error} <button type="button" onClick={() => setRetry(retry + 1)}>Retry evidence</button>
            </p>
          )}
          {!data && !error && <p role="status">Loading payment evidence…</p>}
          {data && (
            <>
              <ol className="evidence-entries">
                {data.entries.map((entry) => (
                  <li key={entry.id}>
                    <strong>{eventLabels[entry.kind]}</strong>
                    <time dateTime={entry.created}>{timestamp(entry.created)}</time>
                    {entry.evidence && (
                      <p>{entry.evidence.status} · {entry.evidence.received / 1_000_000} USDC received</p>
                    )}
                    {entry.evidence?.history && entry.evidence.ledger && (
                      <ul>
                        <li>Card history · {matchLabels[entry.evidence.history]}</li>
                        <li>Ledger · {matchLabels[entry.evidence.ledger]}</li>
                        {entry.evidence.creditedCents != null && (
                          <li>Attributed credit · ${(entry.evidence.creditedCents / 100).toFixed(2)}</li>
                        )}
                      </ul>
                    )}
                    {entry.verdict && <p>{verdictLabels[entry.verdict] || entry.verdict}</p>}
                  </li>
                ))}
                <li>
                  <strong>Payment quote created</strong>
                  <time dateTime={data.quotedAt}>{timestamp(data.quotedAt)}</time>
                </li>
              </ol>
              {data.canWriteNote && (
                <div className="review-notes">
                  <h4>Reviewer notes</h4>
                  <p>Visible to reviewers assigned to this customer.</p>
                  {data.notes.map((note) => (
                    <div className="review-note" key={note.id}>
                      <time dateTime={note.created}>{timestamp(note.created)}</time>
                      <p>{note.text}</p>
                    </div>
                  ))}
                  <form onSubmit={async (event) => {
                    event.preventDefault();
                    const text = draft.trim();
                    if (!text || busy) return;
                    if (pending.current?.text !== text)
                      pending.current = { text, key: crypto.randomUUID() };
                    if (await saveNote(text, pending.current.key)) {
                      pending.current = null;
                      setDraft("");
                    }
                  }}>
                    <label>
                      Add a reviewer note
                      <textarea
                        rows={3}
                        maxLength={800}
                        required
                        disabled={busy}
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                      />
                    </label>
                    <button className="cta" disabled={busy || !draft.trim()}>Save note</button>
                  </form>
                </div>
              )}
            </>
          )}
        </>
      )}
    </details>
  );
}
