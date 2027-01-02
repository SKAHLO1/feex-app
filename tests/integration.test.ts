import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { postgresPool, postgresWorkspace } from "../packages/database/postgres";
import { randomUUID, createHmac } from "node:crypto";
import { createApi } from "../apps/api/api";
import express from "express";
import { once } from "node:events";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

test("Firebase session and Vibed sandbox lifecycle with mocked provider responses", async (t) => {
  Object.assign(process.env, {
    FIREBASE_PROJECT_ID: "feex-test",
    FIREBASE_WEB_API_KEY: "mock",
    VIBED_API_KEY: "vbd_test_mock",
    VIBED_SANDBOX_ACCOUNT: "mock",
  });
  for (const name of [
    "FIREBASE_AUTH_EMULATOR_HOST",
    "FEEX_REDIS_PORT",
    "SMTP_HOST",
  ])
    delete process.env[name];
  const app = initializeApp({ projectId: "feex-test" });
  t.after(() => deleteApp(app));
  const pg = process.env.TEST_PG_URL
    ? postgresPool(process.env.TEST_PG_URL)
    : null;
  const db = pg ? postgresWorkspace(pg) : new PGlite();
  t.after(async () => {
    if (pg) await pg.end();
    else if (db instanceof PGlite) await db.close();
  });
  const { workspace, processPaymentEvent } =
    await import("../apps/api/workspace");
  const root = express();
  const server = root.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = "http://127.0.0.1:" + address.port;
  const secret = randomUUID();
  root.use(
    createApi({
      origin,
      workspace: await workspace(db),
      webhook: { account: "mock", secret, db },
    }),
  );
  const url = origin + "/api/v1/workspace";
  const local = global.fetch;
  let clientRef = "";
  let issued = 0,
    mismatch = true,
    stale = true,
    linked = false;
  const card = "card_test_123";
  t.mock.method(global, "fetch", async (input: string, init: RequestInit) => {
    if (input==="https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=mock") {
      const body=JSON.parse(String(init.body));
      if (body.requestType==="PASSWORD_RESET") assert.equal(body.email,"a@example.com");
      else assert.deepEqual(body,{requestType:"VERIFY_EMAIL",idToken:"a@example.com"});
      return Response.json({});
    }
    if (input==="https://identitytoolkit.googleapis.com/v1/accounts:delete?key=mock") {
      assert.deepEqual(JSON.parse(String(init.body)),{idToken:"google-tester"});
      return Response.json({});
    }
    if (input === "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=mock") {
      assert.deepEqual(JSON.parse(String(init.body)), {
        email: "a@example.com", password: "fixture123", returnSecureToken: true,
      });
      return Response.json({ idToken: "a@example.com" });
    }
    if (
      input.startsWith(
        "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=mock",
      )
    ) {
      const { email, password } = JSON.parse(String(init.body));
      if (password === "wrong") return new Response(null, { status: 400 });
      return Response.json({ idToken: email });
    }
    assert.equal(init.redirect, "error");
    assert.equal(
      new Headers(init.headers).get("Authorization"),
      "Bearer vbd_test_mock",
    );
    assert.ok(input.startsWith("https://vibed.cards/api/v1/"));
    const reply = (body: object) => Response.json({ ...body, livemode: false });
    switch (new URL(input).pathname.slice(7)) {
      case "/cards":
        clientRef = JSON.parse(String(init.body)).client_ref;
        issued++;
        assert.equal(JSON.parse(String(init.body)).type, "online");
        return reply({ card: { id: card }, processing: true });
      case "/cards/" + card:
        return reply({
          id: card,
          last4: "4242",
          balance_usd: 0,
          status: "active",
        });
      case "/payments":
        return reply({
          id: "payment",
          card_id: card,
          amount_usd: 100,
          pay_currency: "USDC",
          pay_network: "solana",
          pay_amount: 103,
        });
      case "/sandbox/payments/payment/pay":
        return reply({});
      case "/payments/payment":
        return reply({
          id: "payment",
          card_id: mismatch ? "other" : card,
          received_usdc: 103,
          status: "completed",
        });
      case "/cards/" + card + "/transactions":
        return reply({
          stale,
          data: [
            {
              type: "topup",
              status: "success",
              amount_usd: 100,
              payment_id: linked ? "payment" : undefined,
            },
          ],
        });
      case "/ledger":
        return reply({
          data: [
            {
              type: "card_topup",
              status: "done",
              payment_id: "payment",
              card_id: card,
            },
          ],
        });
      default:
        throw Error("Unexpected endpoint");
    }
  });
  let cookie = "";
  const request = (path: string, body?: object, version = 0) =>
    local(url + "/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "content-type": "application/json",
        cookie,
        "If-Match": String(version),
        "Idempotency-Key": randomUUID(),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  const login = async (email: string, password = "fixture") => {
    const r = await request("login", { email, password });
    cookie = r.headers.get("set-cookie")?.split(";")[0] ?? "";
    return r.status;
  };
  assert.equal(await login("a@example.com", "wrong"), 401);
  assert.equal((await request("login/reset",{email:"a@example.com"})).status,204);
  assert.equal(await login("a@example.com"), 401);
  assert.equal((await request("state")).status, 401);
  t.mock.method(getAuth(app), "verifyIdToken", async (token: string) => ({
    uid: token,
    email:token,
    auth_time: Math.floor(Date.now()/1000),
    feexAdmin: token==="google-tester",
    ...(token.startsWith("google-")
      ? {
          firebase: { sign_in_provider: "google.com" },
          email_verified: token !== "google-unverified",
          auth_time: Math.floor(Date.now() / 1000),
        }
      : {}),
    ...(token.startsWith("review")
      ? {
          feexReviewFor: "a@example.com",
          email_verified: token === "review@example.com",
        }
      : {}),
  }));
  assert.equal((await (await request("config")).json()).google.authDomain, "feex-test.firebaseapp.com");
  const signup = await request("login", {
    email: "a@example.com", password: "fixture123", createAccount: true,
  });
  assert.equal(signup.status, 200);
  cookie = signup.headers.get("set-cookie")?.split(";")[0] ?? "";
  const state = async () => (await request("state")).json();
  const act = async (action: string, fields: object = {}, status = 200) => {
    const r = await request(
      "command",
      { action, ...fields },
      (await state()).version,
    );
    assert.equal(r.status, status, action + " " + (await r.text()));
  };
  await act("issue");
  assert.equal((await request("account/confirm",{action:"verify",password:"fixture123"})).status,204);
  const duplicate=randomUUID();
  await db.query("INSERT INTO feex_sessions(digest,owner,actor,scope,is_reviewer,expires) SELECT $1,owner,actor,scope,is_reviewer,expires FROM feex_sessions LIMIT 1",[duplicate]);
  assert.equal((await (await request("account/sessions")).json()).length,2);
  assert.equal((await request("account/logout-others",{})).status,204);
  assert.equal((await request("admin")).status,403);
  assert.equal((await request("admin/access",{})).status,403);
  assert.equal((await (await request("account/sessions")).json())[0].current,true);
  assert.equal((await request("account/logout-others",{})).status,204);
  await act("profile",{name:"Ada",avatar:"blue",reminders:false});
  assert.equal((await state()).profile.name,"Ada");
  await act("markRead");
  const inbox = await state();
  assert.equal(inbox.readThrough,inbox.notifications[0]);
  await act("switchWallet",{address:"unverified"},409);
  assert.equal((await state()).issuing, true);
  await act("issue", {}, 409);
  await act("checkout", { amount: 10000 }, 409);
  assert.equal(issued, 1);
  await act("refreshCard");
  assert.equal((await state()).card, "4242");
  const history = await (await request("transactions")).json();
  assert.equal(history.stale,true);
  assert.deepEqual(history.data,[{description:"topup",status:"success",date:"",amount:10000}]);
  await act("checkout", { amount: 10000 });
  const id = (await state()).payments[0].id;
  await act("pay", { id }, 409);
  mismatch = false;
  await act("pay", { id });
  assert.equal((await state()).payments[0].status, "Processing");
  const hook = async (id: string) => {
    const body = JSON.stringify({
      id,
      type: "payment.completed",
      livemode: false,
      data: {
        payment: { id: "payment", client_ref: clientRef, amount_usd: 999999 },
      },
    });
    const response = await local(origin + "/api/v1/webhooks/vibed/sandbox", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Vibed-Signature": createHmac("sha256", secret)
          .update(body)
          .digest("hex"),
      },
      body,
    });
    return (await response.json()).status;
  };
  assert.equal(await hook("one"), "accepted");
  assert.equal(await hook("one"), "duplicate");
  assert.equal(await processPaymentEvent(db, "mock"), false);
  assert.equal((await state()).payments[0].status, "Processing");
  await db.query("UPDATE sandbox_inbox SET due=now()", []);
  stale = false;
  assert.equal(await processPaymentEvent(db, "mock"), true);
  assert.equal((await state()).payments[0].requested, 10000);
  assert.equal((await state()).payments[0].caseState, "Open");
  assert.equal((await state()).payments[0].creditCheck.verdict, "PENDING");
  const evidencePath = "payments/" + id + "/evidence";
  const paymentEvidence = async () => (await request(evidencePath)).json();
  const firstCheck = (await paymentEvidence()).entries[0];
  assert.equal(firstCheck.kind, "webhookRefresh");
  assert.equal(firstCheck.verdict, "PENDING");
  assert.equal(firstCheck.evidence.history, "missing");
  assert.equal(firstCheck.evidence.ledger, "matched");
  assert.equal(firstCheck.evidence.creditedCents, null);
  await act("reconcile");
  assert.equal((await state()).payments[0].creditCheck.verdict,"PENDING");
  assert.equal((await (await request("developer")).json()).events.length,1);
  const note = { id, note: "Check the card transaction reference." };
  await act("reviewNote", note, 403);
  await act("pay", { id }, 409);
  const customerCookie = cookie;
  const receipts = async () => (await request("receipts")).json();
  assert.deepEqual(await receipts(), []);
  const evidence = { id: randomUUID(), atomic: "100000", slot: 42 };
  await db.query(
    "INSERT INTO activity(id,owner,kind,payload) SELECT $1,owner,'proof',$2::jsonb FROM activity WHERE kind='issue' LIMIT 1",
    [randomUUID(), JSON.stringify({ evidence })],
  );
  assert.deepEqual(await receipts(), [evidence]);
  assert.equal(await login("review-unverified@example.com"), 403);
  assert.equal(await login("review@example.com"), 200);
  assert.equal((await state()).operator, true);
  assert.equal((await request("receipts")).status, 403);
  for(const path of ["transactions","admin","developer","account/sessions"])
    assert.equal((await request(path)).status,403);
  assert.equal((await state()).card, undefined);
  await act("freeze", {}, 403);
  await act("review", { id });
  assert.ok((await state()).payments[0].assignee);
  await act("escalate",{id});
  assert.equal((await state()).payments[0].caseState,"Escalated");
  await act("review",{id});
  await act("resolve",note,409);
  const failedId=randomUUID();
  await db.query("UPDATE workspace SET state=jsonb_set(state,'{payments}',(state->'payments') || $1::jsonb) WHERE id=$2",
    [JSON.stringify([{id:failedId,status:"Failed",caseState:"Open",received:0,requested:500,created:new Date().toISOString()}]),clientRef]);
  await act("review",{id:failedId});
  await act("resolve",{id:failedId,note:"Provider confirmed no payment was received."});
  assert.equal((await state()).payments[1].caseState,"Resolved");
  await act("reviewNote", { ...note, note: " " }, 400);
  await act("reviewNote", { ...note, amount: 100 }, 400);
  await act("reviewNote", note);
  assert.deepEqual((await paymentEvidence()).notes.map((item: any) => item.text), [note.note]);
  await request("logout", {});
  cookie = customerCookie;
  assert.equal((await state()).payments[1].resolution,"Provider confirmed no payment was received.");
  assert.equal((await state()).payments[0].caseState, "Investigating");
  assert.deepEqual((await paymentEvidence()).notes, []);
  assert.equal((await paymentEvidence()).canWriteNote, false);
  linked = true;
  assert.equal(await hook("two"), "accepted");
  assert.equal(await processPaymentEvent(db, "mock"), true);
  assert.equal(await processPaymentEvent(db, "mock"), false);
  assert.equal((await state()).payments[0].caseState, "Credit verified");
  assert.equal((await state()).payments[0].status, "Sandbox funded");
  const matchedEvidence = (await paymentEvidence()).entries[0];
  assert.equal(matchedEvidence.verdict, "SANDBOX_FUNDED");
  assert.equal(matchedEvidence.evidence.creditedCents, 10000);
  await act("closeDemo", { id }, 403);
  await request("logout", {});
  assert.equal((await request("state")).status, 401);
  const googleLogin = (googleIdToken: string) =>
    request("login", { googleIdToken });
  for (const invalid of ["a@example.com", "google-unverified"])
    assert.equal((await googleLogin(invalid)).status, 401);
  const googleSession = await googleLogin("google-tester");
  assert.equal(googleSession.status, 200);
  cookie = googleSession.headers.get("set-cookie")?.split(";")[0] ?? "";
  assert.deepEqual((await state()).payments, []);
  assert.deepEqual(await receipts(), []);
  assert.equal((await request(evidencePath)).status, 404);
  const admin=await (await request("admin")).json();
  assert.equal(admin.users.length,2);
  const other=admin.users.find((user:any)=>!user.self);
  assert.equal(other.name,"Ada");
  assert.equal((await request("admin/access",{id:admin.users.find((user:any)=>user.self).id,suspended:true})).status,400);
  for(const suspended of [true,false]){
    assert.equal((await request("admin/access",{id:other.id,suspended})).status,204);
    assert.equal((await (await request("admin")).json()).users.find((user:any)=>!user.self).suspended,suspended);
  }
  assert.equal((await request("account/confirm",{action:"delete",googleIdToken:"google-other"})).status,401);
  await act("refresh", { id }, 409);
  assert.equal((await request("account/confirm",{action:"delete",googleIdToken:"google-tester"})).status,204);
  const removed=await db.query("SELECT state,suspended FROM workspace WHERE deleted_at IS NOT NULL",[]);
  assert.deepEqual(removed.rows,[{state:{},suspended:true}]);
  assert.equal((await request("state")).status, 401);
});
