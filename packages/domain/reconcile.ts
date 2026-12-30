// Inputs must be normalized by trusted adapters before reconciliation.
type Evidence =
  | { mode: "DEVNET_CHAIN"; verified: boolean }
  | {
      mode: "VIBED_SANDBOX";
      expectedAtomic: bigint;
      receivedAtomic: bigint | null;
      state: "WAITING" | "COMPLETED" | "FAILED" | "PROCESSING" | "UNDERPAID";
      requestedCents: bigint;
      creditedCents: bigint | null;
      matchedCard: boolean;
      stale: boolean;
      activationPending: boolean;
    };
export function reconcile(e: Evidence) {
  if (e.mode === "DEVNET_CHAIN")
    return e.verified ? "TRANSFER_VERIFIED" : "UNVERIFIED";
  if (
    e.mode !== "VIBED_SANDBOX" ||
    e.expectedAtomic <= 0n ||
    e.requestedCents <= 0n
  )
    throw Error("Invalid evidence");
  if (e.state === "FAILED") return "REVIEW_FAILURE";
  if (e.receivedAtomic === null) return "PENDING";
  if (e.receivedAtomic < 0n) throw Error("Invalid amount");
  if (e.receivedAtomic === 0n)
    return e.state === "WAITING" ? "PENDING" : "REVIEW_MISMATCH";
  if (e.receivedAtomic < e.expectedAtomic) return "REVIEW_SHORT";
  if (e.receivedAtomic > e.expectedAtomic || e.state === "UNDERPAID")
    return "REVIEW_MISMATCH";
  if (e.stale) return "STALE";
  if (e.state !== "COMPLETED" || e.creditedCents === null) return "PENDING";
  if (!e.matchedCard || e.requestedCents !== e.creditedCents)
    return "REVIEW_MISMATCH";
  return e.activationPending ? "ACTIVATING" : "SANDBOX_FUNDED";
}
