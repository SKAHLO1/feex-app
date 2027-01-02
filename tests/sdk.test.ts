import assert from "node:assert/strict";
import test from "node:test";
import { Feex } from "../packages/sdk";

test("hosted read requests use the supplied Vercel origin and reject redirects", async (t) => {
  const key = "fx_" + "a".repeat(64);
  const origin = "https://feex-example.vercel.app";
  for (const invalid of [origin + "/path", origin + ".invalid", "http://example.vercel.app"])
    assert.throws(() => new Feex(key, invalid));

  const payment = { id: "sample", status: "Waiting" };
  const sdk = new Feex(key, origin);
  let sleeping = false;
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    assert.equal(url, origin + "/api/v1/workspace/payments");
    assert.equal(options.redirect, "error");
    assert.equal(new Headers(options.headers).get("Authorization"), "Bearer " + key);
    return sleeping ? new Response("Starting") : Response.json([payment]);
  });
  assert.deepEqual(await sdk.payments.get(payment.id), payment);
  assert.equal(await sdk.payments.get("other"), undefined);
  sleeping = true;
  await assert.rejects(sdk.payments.list(), /starting/);
});
