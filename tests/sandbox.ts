import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import express from "express";
import { createApi } from "../apps/api/api";
import { PGlite } from "@electric-sql/pglite";

async function main() {
  const e = process.env;
  const missing = [
    "FIREBASE_PROJECT_ID",
    "FIREBASE_WEB_API_KEY",
    "FEEX_TEST_EMAIL",
    "FEEX_TEST_PASSWORD",
    "VIBED_API_KEY",
    "VIBED_SANDBOX_ACCOUNT",
  ].filter((k) => !e[k]?.trim());
  if (missing.length) {
    console.error("Missing sandbox settings: " + missing.join(", "));
    process.exitCode = 1;
    return;
  }
  if (
    !e.VIBED_API_KEY?.startsWith("vbd_test_") ||
    e.FEEX_LIVE_ENABLED === "true" ||
    e.NODE_TLS_REJECT_UNAUTHORIZED === "0" ||
    e.FIREBASE_AUTH_EMULATOR_HOST
  )
    throw Error();
  delete e.FEEX_REDIS_PORT;
  delete e.SMTP_HOST;
  const { workspace } = await import("../apps/api/workspace");
  const db = new PGlite("./.feex-data-sandbox-test");
  const router = await workspace(db);
  const app = express();
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error();
    const origin = "http://127.0.0.1:" + address.port;
    app.use(createApi({ origin, workspace: router }));
    const url = origin + "/api/v1/workspace";
    let cookie = "";
    async function request(path: string, body?: object, version = 0) {
      const r = await fetch(url + "/" + path, {
        method: body ? "POST" : "GET",
        redirect: "error",
        headers: {
          "Content-Type": "application/json",
          cookie,
          "Idempotency-Key": randomUUID(),
          "If-Match": String(version),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(65000),
      });
      if (!r.ok) {
        console.error(path + " failed with HTTP " + r.status);
        throw Error();
      }
      if (path === "login")
        cookie = r.headers.get("set-cookie")?.split(";")[0] ?? "";
      return r.json();
    }
    const config = await request("config");
    if (!config.firebase || config.mode !== "VIBED_SANDBOX") throw Error();
    await request("login", {
      email: e.FEEX_TEST_EMAIL,
      password: e.FEEX_TEST_PASSWORD,
    });
    let state = await request("state");
    if (state.operator || state.mode !== "VIBED_SANDBOX") throw Error();
    console.log("PASS Firebase sign-in and customer session");
    if (process.argv.includes("--read-only")) {
      const sessions = await request("account/sessions");
      const history = await request("transactions");
      const logs = await request("developer");
      if (!sessions.some((s: any) => s.current) || !state.identity?.email ||
          !Array.isArray(history.data) || !Array.isArray(logs.events) ||
          !Array.isArray(logs.reads)) throw Error();
      console.log("PASS profile, sessions and developer activity");
      if (state.card) {
        console.log("PASS Vibed card history", {rows:history.data.length, stale:history.stale});
      } else console.log("No existing card. Skipped provider read.");
      console.log("Saved credit verdict", state.payments[0]?.creditCheck?.verdict ?? "none");
      await fetch(url + "/logout", {method:"POST",headers:{cookie}});
      return;
    }
    async function act(action: string, fields: object = {}) {
      console.log("Testing " + action);
      await request("command", { action, ...fields }, state.version);
      state = await request("state");
    }
    if (!state.card && !state.issuing) await act("issue");
    for (let i = 0; state.issuing && i < 6; i++) {
      await wait(5000);
      await act("refreshCard");
    }
    if (!state.card || state.issuing || state.frozen) throw Error();
    console.log("PASS sandbox card available");
    if (!state.payments.length) await act("checkout", { amount: 1000 });
    const p = state.payments[0];
    if (p.requested !== 1000) throw Error();
    if (p.status === "Waiting") await act("pay", { id: p.id });
    if (p.status === "Provider completed · confirm card credit")
      await act("refresh", { id: p.id });
    for (let i = 0; state.payments[0].status === "Processing" && i < 6; i++) {
      await wait(5000);
      await act("refresh", { id: p.id });
    }
    const result = state.payments[0];
    if (
      result.status === "Provider completed · confirm card credit" &&
      result.total === result.received &&
      result.creditCheck?.verdict === "PENDING" &&
      ["Open", "Investigating"].includes(result.caseState)
    ) {
      console.log(
        "PASS exact sandbox payment received; unlinked credit held for review",
      );
      console.warn(
        "Automatic credit verification pending. No payment retry needed.",
      );
      process.exitCode = 2;
      return;
    }
    if (
      result.status !== "Sandbox funded" ||
      result.received !== result.total
    ) {
      console.error(
        "Funding unconfirmed. Review provider evidence before retrying.",
      );
      throw Error();
    }
    console.log(
      "PASS sandbox funding confirmed by payment, card history and ledger",
    );
  } finally {
    server.close();
    server.closeAllConnections();
    await db.close();
  }
}
main().catch(() => {
  console.error("Sandbox verification incomplete. No secrets printed.");
  process.exitCode = 1;
});
