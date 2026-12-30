import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import { randomUUID, createHmac } from "node:crypto";
import { createApi } from "../apps/api/api";
import { publicAddress } from "../apps/api/rpc";
import { ownedPayment, record } from "../packages/database/store";
test("address policy rejects local, private, reserved, non IPv4 and metadata", () => {
  for (const ip of [
    "127.0.0.1",
    "10.0.0.1",
    "169.254.169.254",
    "192.168.1.1",
    "0.0.0.0",
    "::1",
    "::ffff:127.0.0.1",
    "100.64.0.1",
  ])
    assert.throws(() => publicAddress(ip));
  assert.equal(publicAddress("8.8.8.8"), "8.8.8.8");
});
test("tenant isolation, SQL parameters and durable webhook ingress", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(readFileSync("packages/database/init.sql", "utf8"));
  const tenant = randomUUID(),
    owner = randomUUID(),
    id = randomUUID();
  await db.query("insert into payments values ($1,$2,$3,$4,$5)", [
    tenant,
    owner,
    id,
    "VIBED_SANDBOX",
    "pending",
  ]);
  assert.ok(await ownedPayment(db, tenant, owner, id));
  assert.equal(await ownedPayment(db, randomUUID(), owner, id), undefined);
  assert.equal(await ownedPayment(db, tenant, randomUUID(), id), undefined);
  const odd = "customer's reference $1 ; --";
  await record(db, tenant, odd, "test.ping", "digest");
  assert.equal(
    (await db.query<any>("select event_id from sandbox_inbox")).rows[0]
      .event_id,
    odd,
  );
  const config = {
    origin: "http://127.0.0.1:32167",
    webhook: { secret: randomUUID(), account: tenant, db },
    rpc: async () => "verified test response",
  };
  const server = createApi(config).listen(32167, "127.0.0.1");
  t.after(() => {
    server.close();
  });
  await once(server, "listening");
  const post = (
    path: string,
    body: string,
    headers: Record<string, string> = {},
  ) =>
    fetch(config.origin + "/api/v1/" + path, {
      method: "POST",
      body,
      headers: { "Content-Type": "application/json", ...headers },
    });
  const hook = (
    event: { id: string; type: string; livemode?: boolean },
    valid = true,
  ) => {
    const body = JSON.stringify(event);
    return post("webhooks/vibed/sandbox", body, {
      "X-Vibed-Signature": valid
        ? createHmac("sha256", config.webhook.secret).update(body).digest("hex")
        : "invalid",
    });
  };
  const ping = { id: "x", type: "test.ping" };
  assert.equal((await hook(ping, false)).status, 401);
  assert.equal((await hook({ ...ping, livemode: true })).status, 422);
  assert.equal((await hook({ ...ping, type: "payment.completed" })).status, 422);
  assert.deepEqual(await (await hook(ping)).json(), { status: "accepted" });
  assert.deepEqual(await (await hook(ping)).json(), { status: "duplicate" });
  assert.equal((await hook({ ...ping, id: "sandbox-ping", livemode: false })).status, 200);
  assert.equal(
    await record(db, tenant, "x", "test.ping", "changed"),
    "conflict",
  );
  const route = "devnet/lookup",
    sig = "1".repeat(88);
  assert.equal(
    (await post(route, "{}", { Origin: "https://example.org" })).status,
    403,
  );
  assert.equal(
    (
      await post(
        route,
        JSON.stringify({ signature: sig, url: "http://localhost" }),
      )
    ).status,
    400,
  );
  assert.equal((await post(route, '{"signature":"invalid"}')).status, 400);
  assert.equal(
    (await post(route, JSON.stringify({ signature: sig }))).status,
    200,
  );
  assert.equal(
    (await post(route, JSON.stringify({ signature: "1".repeat(1500) }))).status,
    413,
  );
  const res = await fetch(config.origin + "/api/v1/health/live");
  assert.match(
    res.headers.get("content-security-policy")!,
    /frame-ancestors 'none'/,
  );
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(res.headers.get("x-powered-by"), null);
});
import { reconcile } from "../packages/domain/reconcile";
test("evidence boundaries, amount checks and activation", () => {
  const ok = {
    mode: "VIBED_SANDBOX",
    state: "COMPLETED",
    expectedAtomic: 103000000n,
    receivedAtomic: 103000000n,
    requestedCents: 10000n,
    creditedCents: 10000n,
    matchedCard: true,
    stale: false,
    activationPending: false,
  } as const;
  assert.equal(reconcile(ok), "SANDBOX_FUNDED");
  assert.equal(
    reconcile({ ...ok, receivedAtomic: 102500000n }),
    "REVIEW_SHORT",
  );
  assert.equal(reconcile({ ...ok, matchedCard: false }), "REVIEW_MISMATCH");
  assert.equal(reconcile({ ...ok, activationPending: true }), "ACTIVATING");
  assert.equal(reconcile({ ...ok, stale: true }), "STALE");
  assert.equal(
    reconcile({ mode: "DEVNET_CHAIN", verified: true }),
    "TRANSFER_VERIFIED",
  );
});
import {attributedCredit,units} from '../apps/api/provider'
test('credit correlation requires unique provider and card references',()=>{
 const card={data:[{payment_id:'a',status:'success',type:'topup',amount_usd:'100.00'}]}
 const ledger={data:[{payment_id:'a',card_id:'card',status:'done',type:'card_topup'}]}
 assert.equal(attributedCredit('a','card',card,ledger),10000)
 assert.equal(attributedCredit('a','other',card,ledger),null)
 assert.equal(attributedCredit('a','card',{...card,stale:true},ledger),null)
 assert.equal(attributedCredit('a','card',card,{...ledger,stale:true}),null)
 assert.equal(attributedCredit('a','card',{data:[{...card.data[0],card_id:'other'}]},ledger),null)
 assert.equal(attributedCredit('a','card',{data:card.data.concat(card.data)},ledger),null)
 assert.throws(()=>units('1.001',2))
})
