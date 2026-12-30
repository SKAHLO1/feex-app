import { Decimal } from "decimal.js";
import { z } from "zod";
const key = process.env.VIBED_API_KEY;
if (key && !key.startsWith("vbd_test_"))
  throw Error("Sandbox credentials only");
export const sandbox = !!key;
export function units(n: unknown, scale = 2) {
  const x = new Decimal(z.union([z.number(), z.string()]).parse(n)).mul(
    10 ** scale,
  );
  if (!x.isInteger() || x.isNegative() || x.gt(Number.MAX_SAFE_INTEGER))
    throw Error("Invalid amount");
  return x.toNumber();
}
export async function vibed(path: string, id?: string, data?: object) {
  if (!key || !/^\/[a-zA-Z0-9_/-]+$/.test(path)) throw Error();
  const r = await fetch("https://vibed.cards/api/v1" + path, {
    method: id ? "POST" : "GET",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
      ...(id ? { "Idempotency-Key": id } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  if (!r.ok) throw Error("Provider unavailable");
  const x = await r.json();
  if (x.livemode !== false) throw Error("Unexpected mode");
  return x;
}

// Attribution requires explicit identifiers. Do not infer a credit from a balance delta.
export function attributedCredit(
  paymentId: string,
  cardId: string,
  history: any,
  ledger: any,
) {
  if (
    history.stale ||
    ledger.stale ||
    !Array.isArray(history.data) ||
    !Array.isArray(ledger.data)
  )
    return null;
  const rows = history.data.filter(
    (x: any) =>
      x.payment_id === paymentId &&
      x.status === "success" &&
      x.type === "topup",
  );
  const entries = ledger.data.filter(
    (x: any) =>
      x.payment_id === paymentId &&
      x.card_id === cardId &&
      x.status === "done" &&
      x.type === "card_topup",
  );
  if (
    rows.length !== 1 ||
    entries.length !== 1 ||
    (rows[0].card_id != null && rows[0].card_id !== cardId)
  )
    return null;
  return units(rows[0].amount_usd);
}
