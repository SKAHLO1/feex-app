import test from "node:test";
import assert from "node:assert/strict";
import { deployment } from "../apps/api/config";
import { createApi } from "../apps/api/api";
import { once } from "node:events";

test("hosted startup requires a sandbox-only config without test passwords", () => {
  const env = {
    FEEX_HOSTED: "true",
    RENDER_EXTERNAL_URL: "https://api.example",
    FEEX_PUBLIC_ORIGIN: "https://feex.example",
    VIBED_API_KEY: "vbd_test_fake",
    VIBED_SANDBOX_ACCOUNT: "test",
    VIBED_WEBHOOK_SECRET: "test",
    FIREBASE_PROJECT_ID: "test",
    FIREBASE_WEB_API_KEY: "test",
    FEEX_POSTGRES_URL: "postgresql://user:pass@db.example/feex",
    DEVNET_TEST_RECIPIENT: "11111111111111111111111111111111",
    DEVNET_RECIPIENT_OWNER: "So11111111111111111111111111111111111111112",
  };
  assert.equal(deployment({}, 3000).host, "127.0.0.1");
  assert.equal(deployment(env, 8080).host, "0.0.0.0");
  for (const patch of [
    { VIBED_API_KEY: "vbd_live_fake" },
    { FEEX_PUBLIC_ORIGIN: "http://feex.example" },
    { FEEX_TEST_PASSWORD: "secret" },
    { FEEX_POSTGRES_URL: "" },
    { DEVNET_RECIPIENT_OWNER: "" },
    { VIBED_WEBHOOK_SECRET: "" },
    { FEEX_LIVE_ENABLED: "true" },
  ])
    assert.throws(() => deployment({ ...env, ...patch }, 8080));
});
test("hosted readiness rejects plain HTTP and reflects worker health", async (t) => {
  let ready = true;
  const root = (await import("express")).default();
  const server = root.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const host = "127.0.0.1:" + addr.port;
  root.use(
    createApi({ origin: "https://" + host, readiness: async () => ready }),
  );
  const url = "http://" + host + "/api/v1/health/ready";
  assert.equal((await fetch(url)).status, 403);
  const check = () =>
    fetch(url, {
      headers: { "x-forwarded-proto": "https", "x-forwarded-for": "192.0.2.5" },
    });
  assert.equal((await check()).status, 200);
  ready = false;
  assert.equal((await check()).status, 503);
});
