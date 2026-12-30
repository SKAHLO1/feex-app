export interface DB {
  query(sql: string, args: string[]): Promise<{ rows: any[] }>;
}
export async function ownedPayment(
  db: DB,
  tenant: string,
  owner: string,
  id: string,
) {
  return (
    await db.query(
      "SELECT id, mode, summary FROM payments WHERE tenant_id=$1 AND owner_id=$2 AND id=$3",
      [tenant, owner, id],
    )
  ).rows[0];
}
export async function record(
  db: DB,
  account: string,
  id: string,
  type: string,
  digest: string,
  payment?: { id: string; client_ref: string },
) {
  const added = await db.query(
    "INSERT INTO sandbox_inbox(provider_account,event_id,event_type,digest,provider_payment,workspace_id) VALUES($1,$2,$3,$4,NULLIF($5,''),NULLIF($6,'')) ON CONFLICT DO NOTHING RETURNING event_id",
    [account, id, type, digest,payment?.id??"",payment?.client_ref??""],
  );
  if (added.rows.length) return "accepted";
  const previous = await db.query(
    "SELECT digest FROM sandbox_inbox WHERE provider_account=$1 AND event_id=$2",
    [account, id],
  );
  return previous.rows[0]?.digest === digest ? "duplicate" : "conflict";
}
