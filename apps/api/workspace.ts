import { delivery } from "./delivery";
import { accountRoutes, firebaseRequest } from "./accounts";
import { renewalCalendar } from "./calendar";
import { renewalSchedule, type Renewal } from "./renewals";
import { canPoll, noteActivity } from "./activity";
import { Router, json } from "express";
import {
  randomBytes,
  randomUUID,
  createHash,
  verify,
  createPublicKey,
} from "node:crypto";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import bs58 from "bs58";
import { z } from "zod";
import { vibed, sandbox, units, creditEvidence } from "./provider";
import { transaction, devnetRpc } from "./rpc";
import { prepare, checkIntent, type Intent } from "./devnet";
import { reconcile } from "../../packages/domain/reconcile";
import type { DB } from "../../packages/database/store";
import type { WorkspaceDB } from "../../packages/database/postgres";
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const token = () => randomBytes(32).toString("hex");
const env = process.env;
const sandboxCardId = /^(?:pp|card)_test_[\w-]+$/;
const sessions = new Map<
  string,
  { owner: string; until: number; operator: boolean; approver: boolean }
>();
const bus = new EventEmitter();
const fixture = sandbox ? "VIBED_SANDBOX" : "DEMO_FIXTURE";
const loginCode = token().slice(0, 16),
  approvalCode = token().slice(0, 16),
  opsCode = token().slice(0, 16);
const firebase = !!env.FIREBASE_PROJECT_ID;
if (firebase !== !!env.FIREBASE_WEB_API_KEY || env.FIREBASE_AUTH_EMULATOR_HOST)
  throw Error("Check Firebase configuration");
const googleSignIn = firebase && env.FEEX_GOOGLE_SIGN_IN !== "false";
const fixtureLogin = !firebase && !sandbox && !env.FEEX_PUBLIC_ORIGIN &&
  env.NODE_ENV === "test" && env.FEEX_TEST_ROLES === "true";
type Payment = {
  id: string;
  requested: number;
  total: number;
  received: number;
  status: string;
  provider?: string;
  caseState?: string;
  assignee?: string;
  resolution?: string;
  creditCheck?: { checkedAt: string; verdict: string };
  returnProposal?: { amountAtomic: number; proposedAt: string };
  demoClosure?: { closedAt: string; amountAtomic: number };
  created: string;
};
type State = {
  profile?: { name: string; reminders: boolean; avatar: string; picture?:string };
  readThrough?: string;
  wallets?: string[];
  activationPending?: boolean;
  card?: string;
  issuing?: boolean;
  last4?: string;
  balance: number;
  frozen: boolean;
  payments: Payment[];
  subscriptions: Renewal[];
  wallet?: string;
  nonce?: string;
  expiry?: number;
  intent?: Intent;
  proof?: string;
  notifications: string[];
};
const cmd = z.strictObject({
  action: z.enum([
    "issue",
    "profile", "markRead", "switchWallet", "unlinkWallet",
    "escalate", "resolve", "reconcile",
    "freeze",
    "unfreeze",
    "checkout",
    "pay",
    "short",
    "refresh",
    "review",
    "reviewNote",
    "proposeReturn",
    "closeDemo",
    "refreshCard",
    "subscribe",
    "remove",
    "key",
    "revoke",
    "challenge",
    "link",
    "prepare",
    "proof",
  ]),
  amount: z.number().int().min(1).max(1000000).optional(),
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(60).optional(),
  avatar: z.enum(["blue","green","purple","orange"]).optional(),
  reminders: z.boolean().optional(),
  picture: z.string().max(16000).regex(/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/).optional(),
  note: z.string().trim().min(1).max(800).optional(),
  date: z.iso.date().optional(),
  frequency: z.enum(["once", "monthly", "yearly"]).optional(),
  address: z.string().max(48).optional(),
  signature: z.string().max(88).optional(),
});
function fail(message: string): never {
  throw Object.assign(Error(message), { safe: true });
}

function applyCard(s: State, owner: string, card: any) {
  if (!sandboxCardId.test(card.id) || (s.card && s.card !== card.id))
    fail("Unexpected card");
  if (card.client_ref != null && card.client_ref !== owner)
    fail("Unexpected customer");
  s.card = card.id;
  s.issuing = card.processing === true || card.status === "processing";
  s.activationPending = !!card.activation_pending;
  if (s.issuing) return;
  if (!["active", "frozen"].includes(card.status)) fail("Card unavailable");
  s.last4 = /^\d{4}$/.test(card.last4) ? card.last4 : "••••";
  s.balance = units(card.balance_usd);
  s.frozen = card.frozen === true || card.status === "frozen";
}
async function refreshPayment(s: State, owner: string, p: Payment, audit: any) {
  if (!p.provider || !s.card) fail("Missing sandbox reference");
  const y = await vibed("/payments/" + p.provider);
  if (
    y.id !== p.provider ||
    y.card_id !== s.card ||
    (y.client_ref != null && y.client_ref !== owner) ||
    (y.amount_usd != null && units(y.amount_usd) !== p.requested) ||
    (y.pay_amount != null && units(y.pay_amount, 6) !== p.total) ||
    (y.pay_currency != null && y.pay_currency !== "USDC") ||
    (y.pay_network != null && y.pay_network !== "solana") ||
    (y.purpose != null && y.purpose !== "topup") ||
    (p.caseState && y.status !== "completed")
  )
    fail("Reference mismatch");
  const card = await vibed("/cards/" + s.card);
  applyCard(s, owner, card);
  p.received = units(y.received_usdc ?? 0, 6);
  p.status =
    (
      {
        completed: "Provider completed · confirm card credit",
        failed: "Failed",
        expired: "Expired",
        underpaid: "Short payment",
        waiting: p.status === "Processing" ? "Processing" : "Waiting",
      } as Record<string, string>
    )[y.status] || "Processing";
  audit.paymentEvidence = { status: p.status, received: p.received };
  if (y.status === "completed") {
    const [history, ledger] = await Promise.all([
      vibed("/cards/" + s.card + "/transactions"),
      vibed("/ledger"),
    ]);
    const evidence = creditEvidence(p.provider!, s.card, history, ledger);
    const verdict = reconcile({
      mode: "VIBED_SANDBOX",
      expectedAtomic: BigInt(p.total),
      receivedAtomic: BigInt(p.received),
      state: "COMPLETED",
      requestedCents: BigInt(p.requested),
      creditedCents: evidence.creditedCents === null ? null : BigInt(evidence.creditedCents),
      matchedCard: true,
      stale: !!history.stale || !!ledger.stale,
      activationPending: !!card.activation_pending || !!s.issuing,
    });
    audit.verdict = verdict;
    Object.assign(audit.paymentEvidence, evidence);
    p.creditCheck = { checkedAt: new Date().toISOString(), verdict };
    if (verdict === "SANDBOX_FUNDED") {
      p.status = "Sandbox funded";
      if (p.caseState) p.caseState = "Credit verified";
    } else if (verdict === "ACTIVATING" || verdict === "STALE") {
      if (!p.caseState) p.status = "Processing";
    } else p.caseState ??= "Open";
  }
  if (["underpaid", "failed"].includes(y.status)) p.caseState = "Open";
}

export async function processPaymentEvent(db: WorkspaceDB, account: string) {
  if (!sandbox || account !== env.VIBED_SANDBOX_ACCOUNT) return false;
  const job = (
    await db.query(
      `UPDATE sandbox_inbox SET attempts=attempts+1,
    due=now()+interval '90 seconds'
    WHERE provider_account=$1 AND event_id=(
      SELECT event_id FROM sandbox_inbox WHERE provider_account=$1 AND
        provider_payment IS NOT NULL AND processed_at IS NULL AND attempts<8 AND due<=now()
        ORDER BY due LIMIT 1 FOR UPDATE SKIP LOCKED
    ) RETURNING event_id,workspace_id,provider_payment,attempts`,
      [account],
    )
  ).rows[0];
  if (!job) return false;
  const owner = job.workspace_id;
  const keys = [account, job.event_id];
  try {
    const row = (
      await db.query("SELECT version,state FROM workspace WHERE id=$1", [owner])
    ).rows[0];
    const s: State = row?.state;
    const p = s?.payments.find((x) => x.provider === job.provider_payment);
    if (!p || !s.card) throw Error("Payment not yet linked");
    const audit: any = { payment: p.id, source: "signed sandbox event" };
    const pending = [
      "Waiting",
      "Processing",
      "Provider completed · confirm card credit",
    ].includes(p.status);
    if (pending) {
      await refreshPayment(s, owner, p, audit);
      if (["Waiting", "Processing"].includes(p.status))
        throw Error("Provider still pending");
      s.notifications = [
        new Date().toISOString() + " UTC — " + p.status,
        ...s.notifications,
      ].slice(0, 20);
    }
    await db.transaction(async (tx) => {
      if (pending) {
        const changed = await tx.query(
          "UPDATE workspace SET state=$1,version=version+1 WHERE id=$2 AND version=$3 AND NOT deleting AND deleted_at IS NULL RETURNING id",
          [JSON.stringify(s), owner, String(row.version)],
        );
        if (!changed.rows.length) throw Error("Concurrent change");
        if (p.caseState === "Open")
          await tx.query(
            "INSERT INTO delivery(id,owner,kind,due) VALUES ($1,$2,'case',now()) ON CONFLICT DO NOTHING",
            [p.id, owner],
          );
        if (p.caseState === "Credit verified")
          await tx.query(
            "DELETE FROM delivery WHERE id=$1 AND owner=$2 AND kind='case'",
            [p.id, owner],
          );
        await tx.query(
          "INSERT INTO activity(id,owner,kind,payload) VALUES($1,$2,'webhookRefresh',$3)",
          [
            hash(JSON.stringify(["event", ...keys, job.attempts])),
            owner,
            JSON.stringify(audit),
          ],
        );
      }
      if (pending && p.status === "Provider completed · confirm card credit" && job.attempts < 5) {
        await tx.query(
          "UPDATE sandbox_inbox SET due=now()+interval '1 minute' * $3::integer WHERE provider_account=$1 AND event_id=$2",
          [...keys, String(2 ** job.attempts)],
        );
        return;
      }
      await tx.query(
        "UPDATE sandbox_inbox SET processed_at=now() WHERE provider_account=$1 AND event_id=$2",
        keys,
      );
    });
    if (pending) bus.emit(owner);
    return true;
  } catch {
    await db.query(
      "UPDATE sandbox_inbox SET due=now()+interval '1 second' * $3::integer WHERE provider_account=$1 AND event_id=$2",
      [...keys, String(2 ** job.attempts)],
    );
    if (job.attempts >= 8)
      console.warn("Sandbox payment reconciliation exhausted retries");
    return false;
  }
}
export function runPaymentWorker(db: WorkspaceDB, account: string) {
  let busy = false;
  const timer = setInterval(async () => {
    if (busy || !canPoll()) return;
    busy = true;
    try {
      for (let i = 0; i < 10; i++)
        if (!(await processPaymentEvent(db, account))) break;
    } catch {
      console.warn("Sandbox inbox temporarily unavailable");
    } finally {
      busy = false;
    }
  }, 3000);
  timer.unref();
  return () => clearInterval(timer);
}

export async function workspace(db: WorkspaceDB) {
  await db.exec(readFileSync("packages/database/init.sql", "utf8"));
  const ownerFor = (id: string) =>
    hash(
      [
        fixture,
        sandbox ? env.VIBED_SANDBOX_ACCOUNT : "",
        env.FIREBASE_PROJECT_ID || "local",
        id,
      ].join("/"),
    );
  if (sandbox && !env.VIBED_SANDBOX_ACCOUNT?.trim())
    throw Error("Set VIBED_SANDBOX_ACCOUNT");
  const local = ownerFor("customer");
  const scope = hash(
    JSON.stringify([
      fixture,
      env.FIREBASE_PROJECT_ID,
      env.VIBED_SANDBOX_ACCOUNT,
      env.FEEX_PUBLIC_ORIGIN,
    ]),
  );
  const sessionFor = async (sid: string) => {
    if (!sid) return;
    if (!firebase) return sessions.get(sid);
    const row = (
      await db.query(
        "SELECT owner,actor,is_reviewer,expires,identity_data FROM feex_sessions JOIN workspace ON workspace.id=owner WHERE digest=$1 AND scope=$2 AND expires>now() AND NOT suspended",
        [hash(sid), scope],
      )
    ).rows[0];
    if (row)
      return {
        owner: row.owner,
        actor: row.actor,
        identity: row.identity_data,
        operator: row.is_reviewer,
        approver: false,
        until: new Date(row.expires).getTime(),
      };
  };
  if (fixtureLogin)
    console.log(
      "Local customer code:",
      loginCode,
      "\nLocal reviewer code:",
      opsCode,
      ...(sandbox ? [] : ["\nLocal approver code:", approvalCode]),
    );
  delivery(db, (owner) => bus.emit(owner));
  const r = Router();
  const load = async (owner: string) => {
    const row = (
      await db.query("SELECT state,version FROM workspace WHERE id=$1", [owner])
    ).rows[0];
    if (!row) fail("Unknown workspace");
    return { s: row.state as State, v: row.version as number };
  };
  const expose = (s: State) => ({
    ...s,
    nonce: undefined,
    devnetReady: !!(env.DEVNET_TEST_RECIPIENT && env.DEVNET_RECIPIENT_OWNER),
    expiry: undefined,
    mode: fixture,
    card: sandbox ? s.last4 : s.card?.slice(-4),
    payments: s.payments.map((p) => ({ ...p, provider: undefined })),
  });
  r.use(json({ limit: "18kb", inflate: false }));
  r.get("/config", (_, res) =>
    res.json({
      firebase,
      mode: fixture,
      hosted: !!env.FEEX_PUBLIC_ORIGIN,
      ...(googleSignIn
        ? {
            google: {
              apiKey: env.FIREBASE_WEB_API_KEY,
              projectId: env.FIREBASE_PROJECT_ID,
              authDomain: env.FIREBASE_PROJECT_ID + ".firebaseapp.com",
            },
          }
        : {}),
    }),
  );
  r.post("/login/reset", async (req, res) => {
    const email = z.email().safeParse(req.body?.email);
    if (!firebase || !email.success) return res.sendStatus(400);
    const result = await firebaseRequest("sendOobCode", {requestType:"PASSWORD_RESET",email:email.data});
    if (!result.ok && (await result.json()).error?.message !== "EMAIL_NOT_FOUND")
      return res.sendStatus(503);
    res.sendStatus(204);
  });
  r.post("/login", async (req, res) => {
    let identity = {};
    let owner = local,
      actor = local,
      operator = false,
      approver = false;
    if (firebase) {
      const input = z.union([
        z.strictObject({
          email: z.email(),
          password: z.string().min(1).max(256),
          createAccount: z.literal(true).optional(),
        }),
        z.strictObject({ googleIdToken: z.string().min(1).max(3900) }),
      ]).safeParse(req.body);
      if (!input.success) return res.sendStatus(400);
      const credentials = input.data;
      const usingGoogle = "googleIdToken" in credentials;
      let idToken: string;
      if ("googleIdToken" in credentials) {
        if (!googleSignIn) return res.sendStatus(403);
        idToken = credentials.googleIdToken;
      } else {
        const { email, password, createAccount } = credentials;
        if (createAccount && password.length < 8)
          return res.status(400).json({ message: "Use at least 8 characters for your password." });
        const operation = createAccount ? "signUp" : "signInWithPassword";
        const resp = await fetch(
          "https://identitytoolkit.googleapis.com/v1/accounts:" + operation + "?key=" +
            encodeURIComponent(env.FIREBASE_WEB_API_KEY!),
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ email, password, returnSecureToken: true }),
            redirect: "error",
            signal: AbortSignal.timeout(10000),
          },
        );
        if (!resp.ok) {
          const reason = (await resp.json().catch(() => null))?.error?.message;
          if (reason === "TOO_MANY_ATTEMPTS_TRY_LATER") return res.sendStatus(429);
          if (createAccount)
            return res.status(400).json({
              message: reason?.startsWith("WEAK_PASSWORD") || reason === "PASSWORD_DOES_NOT_MEET_REQUIREMENTS"
                ? "Choose a stronger password and try again."
                : "Couldn’t create your account. Check your details or sign in if you already have an account.",
            });
          return res.status(401).json({ message: "Check your email and password and try again." });
        }
        idToken = (await resp.json()).idToken;
      }
      const { getAuth } = await import("firebase-admin/auth"),
        { getApps, initializeApp } = await import("firebase-admin/app");
      const user = await getAuth(
        getApps()[0] || initializeApp({ projectId: env.FIREBASE_PROJECT_ID }),
      )
        .verifyIdToken(idToken)
        .catch(() => null);
      if (!user?.uid) return res.sendStatus(401);
      if (
        usingGoogle &&
        (user.firebase?.sign_in_provider !== "google.com" ||
          user.email_verified !== true ||
          typeof user.auth_time !== "number" ||
          Date.now() / 1000 - user.auth_time > 300)
      )
        return res.sendStatus(401);
      actor = ownerFor(user.uid);
      identity = {
        email: user.email, name: user.name, verified: user.email_verified === true,
        provider: user.firebase?.sign_in_provider,
        linked: Object.keys(user.firebase?.identities ?? {}),
        admin: user.feexAdmin === true && user.email_verified === true && !user.feexReviewFor,
      };
      const target = user.feexReviewFor;
      if (target !== undefined) {
        if (
          !user.email_verified ||
          typeof target !== "string" ||
          !target ||
          target.length > 128 ||
          target === user.uid
        )
          return res.sendStatus(403);
        owner = ownerFor(target);
        operator = true;
        if (
          !(await db.query("SELECT id FROM workspace WHERE id=$1", [owner]))
            .rows.length
        )
          return res.sendStatus(403);
      } else owner = actor;
    } else {
      if (!fixtureLogin) return res.sendStatus(403);
      approver = req.body?.code === approvalCode;
      operator = approver || req.body?.code === opsCode;
      if (!operator && req.body?.code !== loginCode) return res.sendStatus(401);
    }
    const sid = token();
    await db.query(
      "INSERT INTO workspace(id,state,account_scope) VALUES ($1,$2,$3) ON CONFLICT(id) DO UPDATE SET account_scope=EXCLUDED.account_scope WHERE NOT workspace.suspended RETURNING id",
      [
        owner,
        JSON.stringify({
          balance: 0,
          frozen: false,
          payments: [],
          subscriptions: [],
          notifications: [],
        }),
        scope,
      ],
    );
    if (firebase) {
      if (!(await db.query("SELECT id FROM workspace WHERE id=$1 AND NOT suspended", [owner])).rows.length)
        return res.sendStatus(403);
      await db.query("DELETE FROM feex_sessions WHERE expires<=now()", []);
      await db.query("DELETE FROM workspace WHERE deleted_at < now()-interval '1 day'", []);
      await db.query(
        "INSERT INTO feex_sessions(digest,owner,actor,scope,is_reviewer,expires,identity_data) VALUES($1,$2,$3,$4,$5,now()+interval '1 hour',$6)",
        [hash(sid), owner, actor, scope, String(operator), JSON.stringify(identity)],
      );
    } else
      sessions.set(sid, {
        owner,
        operator,
        approver,
        until: Date.now() + 3600000,
      });
    res
      .cookie("feex", sid, {
        sameSite: "strict",
        httpOnly: true,
        secure: !!env.FEEX_PUBLIC_ORIGIN,
        path: "/api/v1/workspace",
        maxAge: 3600000,
      })
      .json({ operator });
  });
  r.use(async (req, res, next) => {
    const sid =
      req.headers.cookie?.match(/(?:^|; *)feex=([a-f0-9]{64})/)?.[1] || "";
    const session = await sessionFor(sid);
    if (!req.headers.authorization && session && session.until > Date.now()) {
      res.locals = { ...session, sid };
      noteActivity();
      return next();
    }
    if (
      req.method === "GET" &&
      req.path === "/payments" &&
      req.headers.authorization?.startsWith("Bearer ")
    ) {
      const grant = (
        await db.query(
          "SELECT owner FROM grants_feex JOIN workspace ON workspace.id=owner WHERE digest=$1 AND expires>now() AND NOT suspended AND account_scope=$2",
          [hash(req.headers.authorization.slice(7)), scope],
        )
      ).rows[0];
      if (grant) {
        await db.query("INSERT INTO api_reads(owner) VALUES($1)",[grant.owner]);
        await db.query("DELETE FROM api_reads WHERE owner=$1 AND accessed < now()-interval '30 days'",[grant.owner]);
        res.locals.owner = grant.owner;
        return next();
      }
    }
    res.sendStatus(401);
  });
  r.post("/logout", async (_, res) => {
    if (firebase)
      await db.query("DELETE FROM feex_sessions WHERE digest=$1", [
        hash(res.locals.sid),
      ]);
    else sessions.delete(res.locals.sid);
    res.clearCookie("feex", { path: "/api/v1/workspace" }).sendStatus(204);
  });
  accountRoutes(r, db, scope, hash, ownerFor);
  r.get("/payments", async (_, res) =>
    res.json(
      expose((await load(res.locals.owner)).s).payments.filter(
        (p) => !res.locals.operator || p.caseState,
      ),
    ),
  );
  r.get("/renewals.ics", async (_, res) => {
    if (res.locals.operator) return res.sendStatus(403);
    const { s } = await load(res.locals.owner);
    res
      .attachment("Feex-renewals.ics")
      .type("text/calendar")
      .send(renewalCalendar(s.subscriptions));
  });
  r.get("/receipts", async (_, res) => {
    if (res.locals.operator) return res.sendStatus(403);
    const { rows } = await db.query(
      "SELECT payload->'evidence' AS receipt FROM activity WHERE owner=$1 AND kind='proof' AND payload ? 'evidence' ORDER BY created DESC LIMIT 50",
      [res.locals.owner],
    );
    res.json(rows.map((row) => row.receipt));
  });
  r.get("/payments/:id/evidence", async (req, res) => {
    const { owner, operator, approver } = res.locals;
    const { s } = await load(owner);
    const payment = s.payments.find((item) => item.id === req.params.id);
    if (!payment || (operator && !payment.caseState)) return res.sendStatus(404);
    const { rows } = await db.query(
      `SELECT id, kind, created, payload->'paymentEvidence' AS evidence,
              payload->>'verdict' AS verdict
       FROM activity WHERE owner=$1 AND payload->>'payment'=$2
         AND kind IN ('pay','short','refresh','webhookRefresh','review','proposeReturn','closeDemo','escalate','resolve','reconcile')
       ORDER BY created DESC, id DESC LIMIT 50`,
      [owner, payment.id],
    );
    const canWriteNote = operator && !approver && !!payment.caseState;
    const notes = canWriteNote
      ? (await db.query(
          `SELECT id, created, payload->>'note' AS text FROM activity
           WHERE owner=$1 AND payload->>'payment'=$2 AND kind='reviewNote'
           ORDER BY created DESC, id DESC LIMIT 50`,
          [owner, payment.id],
        )).rows
      : [];
    res.json({ quotedAt: payment.created, entries: rows, notes, canWriteNote });
  });
  r.get("/state", async (_, res) => {
    const { s, v } = await load(res.locals.owner);
    const alerts = (
      await db.query(
        "SELECT kind FROM delivery WHERE owner=$1 AND kind='case' AND sent IS NOT NULL ORDER BY sent DESC LIMIT 5",
        [res.locals.owner],
      )
    ).rows.map(() => "A payment needs review.");
    res.json({
      ...(res.locals.operator
        ? {
            mode: fixture,
            payments: expose(s).payments.filter((p) => p.caseState),
            reviewerId: res.locals.actor?.slice(0,10) ?? "Demo reviewer",
            subscriptions: [],
            notifications: [],
          }
        : { ...expose(s), renewals: renewalSchedule(s.subscriptions), identity: res.locals.identity,
            wallets: s.wallets ?? (s.wallet ? [s.wallet] : []) }),
      alerts,
      keyExpires: res.locals.operator
        ? null
        : ((
            await db.query(
              "SELECT expires FROM grants_feex WHERE owner=$1 AND expires>now() ORDER BY expires DESC LIMIT 1",
              [res.locals.owner],
            )
          ).rows[0]?.expires ?? null),
      version: v,
      sessionTag: hash("workspace-session:" + res.locals.sid).slice(0,24),
      operator: res.locals.operator,
      approver: res.locals.approver,
    });
  });
  r.get("/events", (req, res) => {
    const { owner, until } = res.locals;
    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
    });
    const send = () => res.write("data: refresh\n\n");
    bus.on(owner, send);
    send();
    const timer = setInterval(async () => {
      try {
        if (until < Date.now() || !(await sessionFor(res.locals.sid)))
          res.end();
        else if (firebase) send();
        else res.write(": ping\n\n");
      } catch {
        res.end();
      }
    }, 15000);
    res.on("close", () => {
      clearInterval(timer);
      bus.off(owner, send);
    });
  });
  r.get("/ledger", async (_, res) => {
    if (res.locals.operator && firebase) return res.sendStatus(403);
    const rows = (
      await db.query(
        "SELECT payload FROM activity WHERE owner=$1 AND payload ? 'journal' ORDER BY created DESC",
        [res.locals.owner],
      )
    ).rows;
    res
      .type("text/csv")
      .attachment("Feex-journal.csv")
      .send(
        "Mode,Payment,Debit,Credit,USD cents\n" +
          rows.map((x) => [fixture, ...x.payload.journal].join(",")).join("\n"),
      );
  });
  const locks = new Set<string>();
  r.post("/command", async (req, res) => {
    const { owner, operator } = res.locals;
    const key = z.uuid().safeParse(req.get("Idempotency-Key")),
      parsed = cmd.safeParse(req.body);
    if (!key.success || !parsed.success) return res.sendStatus(400);
    if (
      ["proposeReturn", "closeDemo", "review","escalate"].includes(parsed.data.action) &&
      (!parsed.data.id || Object.keys(parsed.data).length !== 2)
    )
      return res.sendStatus(400);
    const c = parsed.data,
      a = c.action;
    if (["reconcile","markRead"].includes(a) && Object.keys(c).length!==1)
      return res.sendStatus(400);
    if(a!=="profile" && (c.picture!==undefined || c.avatar!==undefined || c.reminders!==undefined))
      return res.sendStatus(400);
    if (a !== "subscribe" && c.frequency !== undefined) return res.sendStatus(400);
    if (
      a === "reviewNote" || a === "resolve"
        ? !c.id || !c.note || Object.keys(c).length !== 3
        : c.note !== undefined
    )
      return res.sendStatus(400);
    if (
      res.locals.approver
        ? a !== "closeDemo"
        : a === "closeDemo" ||
          operator !== ["review","proposeReturn","reviewNote","resolve","escalate"].includes(a)
    )
      return res.sendStatus(403);
    if (locks.has(owner)) return res.sendStatus(409);
    locks.add(owner);
    try {
      const eid = hash(owner + key.data),
        fingerprint = hash(JSON.stringify(c));
      const old = (
        await db.query("SELECT payload FROM activity WHERE id=$1", [eid])
      ).rows[0];
      if (old)
        return res
          .status(old.payload.fingerprint === fingerprint ? 200 : 409)
          .json({ repeat: true });
      const { s, v } = await load(owner);
      if (String(v) !== req.get("If-Match")) return res.sendStatus(409);
      let p = s.payments.find((x) => x.id === c.id);
      const amount = c.amount || 0;
      const extra: any = {},
        audit: any = {
          fingerprint,
          operator,
          actor: res.locals.actor,
          approver: res.locals.approver,
        };
      const updateCard = (card: any) => applyCard(s, owner, card);
      const clearIntent = async () => {
        if (s.intent && !s.intent.slot && (Date.now()<s.intent.expires ||
          (await devnetRpc("getBlockHeight",[{commitment:"finalized"}]))<=s.intent.lastValidBlockHeight))
          fail("Finish the current Devnet request before changing wallets.");
        delete s.intent;
        delete s.proof;
      };
      if (s.issuing && ["freeze", "unfreeze", "checkout"].includes(a))
        fail("Wait for card issuance");
      if (a === "profile") {
        if (!c.name || !c.avatar || c.reminders === undefined) fail("Complete your profile.");
        s.profile = { name:c.name, reminders:c.reminders, avatar:c.avatar, picture:c.picture };
      } else if (a === "markRead") {
        s.readThrough = s.notifications[0];
      } else if (a === "switchWallet" || a === "unlinkWallet") {
        const wallets = s.wallets ?? (s.wallet ? [s.wallet] : []);
        if (!c.address || !wallets.includes(c.address)) fail("Wallet unavailable.");
        if (a==="switchWallet" || s.wallet===c.address) await clearIntent();
        if (a === "switchWallet") s.wallet = c.address;
        else {
          s.wallets = wallets.filter((address) => address !== c.address);
          if (s.wallet === c.address) s.wallet = s.wallets[0];
        }
      } else if (a === "reconcile") {
        if (!sandbox) fail("Sandbox only.");
        const pending = s.payments.filter((item) =>
          ["Processing","Provider completed · confirm card credit"].includes(item.status));
        if (!pending.length) fail("No payments awaiting confirmation.");
        p = pending.sort((a,b) => (a.creditCheck?.checkedAt ?? a.created).localeCompare(b.creditCheck?.checkedAt ?? b.created))[0];
        audit.payment = p.id;
        await refreshPayment(s,owner,p,audit);
      } else if (a === "refreshCard") {
        if (!sandbox || !s.card) fail("Card unavailable");
        updateCard(await vibed("/cards/" + s.card));
      } else if (a === "issue") {
        if (s.card) fail("Card already exists");
        if (sandbox) {
          const x = await vibed("/cards", hash(owner + "issue"), {
            type: "online",
            client_ref: owner,
          });
          const issued = x.card ?? x;
          if (!sandboxCardId.test(issued.id)) fail("Unexpected card");
          s.card = issued.id;
          if (x.processing || issued.status === "processing") s.issuing = true;
          else updateCard(await vibed("/cards/" + issued.id));
        } else s.card = "fixture_4826";
      } else if (a === "freeze" || a === "unfreeze") {
        if (!s.card) fail("Create a card first");
        if (sandbox) {
          await vibed("/cards/" + s.card + "/" + a, eid, {});
          updateCard(await vibed("/cards/" + s.card));
        } else s.frozen = a === "freeze";
      } else if (a === "checkout") {
        if (
          !s.card ||
          s.frozen ||
          amount < 1000 ||
          s.payments.some((x) => ["Waiting", "Processing"].includes(x.status))
        )
          fail("Check card, minimum $10 and pending payments.");
        const x = sandbox
          ? await vibed("/payments", eid, {
              type: "topup",
              card_id: s.card,
              client_ref: owner,
              amount_usd: amount / 100,
            })
          : null;
        if (
          x &&
          (!/^[\w-]+$/.test(x.id) ||
            x.card_id !== s.card ||
            units(x.amount_usd) !== amount ||
            x.pay_currency !== "USDC" ||
            x.pay_network !== "solana" ||
            units(x.pay_amount, 6) <= 0)
        )
          fail("Invalid provider quote");
        s.payments.unshift({
          id: randomUUID(),
          created: new Date().toISOString(),
          requested: amount,
          total: x
            ? units(x.pay_amount, 6)
            : (amount + Math.round((amount * 3) / 100)) * 10000,
          received: 0,
          status: "Waiting",
          provider: x?.id,
        });
      } else if (a === "pay" || a === "short" || a === "refresh") {
        if (
          !p ||
          !s.card ||
          (!["Waiting", "Processing"].includes(p.status) &&
            !(
              sandbox &&
              a === "refresh" &&
              p.caseState &&
              p.status === "Provider completed · confirm card credit"
            )) ||
          (a !== "refresh" && (p.status !== "Waiting" || s.frozen))
        )
          fail("Payment unavailable");
        if (sandbox) {
          if (a === "short") fail("Short payment is a local fixture only");
          if (a === "pay")
            await vibed(
              "/sandbox/payments/" + p.provider + "/pay",
              hash(owner + p.id),
              {},
            );
          if (a === "pay") p.status = "Processing";
          await refreshPayment(s, owner, p, audit);
        } else {
          if (a === "refresh") fail("Select a payment scenario");
          p.received = p.total - (a === "short" ? 500000 : 0);
          if (a === "short") {
            p.status = "Short payment";
            p.caseState = "Open";
          } else {
            p.status = "Demo funded";
            s.balance += p.requested;
          }
          audit.journal = [
            p.id,
            "Demo clearing",
            a === "short" ? "Customer payable" : "Funding and fees",
            p.received / 10000,
          ];
          audit.paymentEvidence = { status: p.status, received: p.received };
        }
        audit.payment = p.id;
      } else if (a === "review") {
        if (!p?.caseState || !["Open","Escalated"].includes(p.caseState)) fail("Case unavailable");
        p.caseState = "Investigating";
        p.assignee = res.locals.actor?.slice(0,10) ?? "Demo reviewer";
        audit.payment = p.id;
      } else if (a === "escalate" || a === "resolve") {
        if (!p || !["Investigating","Escalated"].includes(p.caseState ?? "")) fail("Start a review first.");
        if (a === "escalate" && p.caseState === "Escalated") fail("Already escalated.");
        if (p.assignee && p.assignee !== (res.locals.actor?.slice(0,10) ?? "Demo reviewer"))
          fail("Only the assigned reviewer can update this case.");
        if (a === "resolve" && !["Failed","Short payment"].includes(p.status))
          fail("Credit evidence is still pending.");
        p.caseState = a === "escalate" ? "Escalated" : "Resolved";
        if (a === "resolve") p.resolution = c.note;
        audit.payment = p.id;
      } else if (a === "reviewNote") {
        if (!p?.caseState) fail("Case unavailable");
        audit.payment = p.id;
        audit.note = c.note;
      } else if (a === "proposeReturn") {
        if (
          sandbox ||
          !p ||
          p.caseState !== "Investigating" ||
          p.status !== "Short payment" ||
          p.received <= 0 ||
          p.received >= p.total ||
          p.returnProposal
        )
          fail("Return proposal unavailable");
        p.returnProposal = {
          amountAtomic: p.received,
          proposedAt: new Date().toISOString(),
        };
        p.caseState = "Awaiting approval";
        audit.payment = p.id;
        audit.returnProposal = p.returnProposal;
      } else if (a === "closeDemo") {
        if (
          sandbox ||
          !p ||
          p.caseState !== "Awaiting approval" ||
          p.status !== "Short payment" ||
          !p.returnProposal ||
          p.demoClosure ||
          p.returnProposal.amountAtomic !== p.received ||
          p.received <= 0 ||
          p.received >= p.total ||
          p.received % 10000 !== 0
        )
          fail("Demo closure unavailable");
        p.demoClosure = {
          closedAt: new Date().toISOString(),
          amountAtomic: p.received,
        };
        p.caseState = "Closed in demo";
        audit.payment = p.id;
        audit.demoClosure = p.demoClosure;
        audit.journal = [
          p.id,
          "Customer payable",
          "Demo clearing",
          p.received / 10000,
        ];
      } else if (a === "subscribe") {
        if (!c.date || !c.name || !amount) fail("Complete all renewal fields");
        s.subscriptions.push({
          id: randomUUID(),
          name: c.name,
          date: c.date,
          frequency: c.frequency ?? "once",
          amount,
        });
      } else if (a === "remove") {
        s.subscriptions = s.subscriptions.filter((x) => x.id !== c.id);
      } else if (a === "challenge") {
        s.nonce =
          "Feex Devnet wallet ownership for " +
          (env.FEEX_PUBLIC_ORIGIN || "localhost") +
          "\nNo transaction or transfer. Expires in two minutes.\n" +
          owner +
          " " +
          token();
        s.expiry = Date.now() + 120000;
        extra.challenge = s.nonce;
      } else if (a === "link") {
        if (
          !s.nonce ||
          !s.expiry ||
          Date.now() > s.expiry ||
          !c.address ||
          !c.signature
        )
          fail("Challenge expired");
        const pk = createPublicKey({
          key: Buffer.concat([
            Buffer.from("302a300506032b6570032100", "hex"),
            bs58.decode(c.address),
          ]),
          format: "der",
          type: "spki",
        });
        if (!verify(null, Buffer.from(s.nonce), pk, bs58.decode(c.signature)))
          fail("Invalid signature");
        if (s.wallet !== c.address) await clearIntent();
        s.wallets = Array.from(new Set([...(s.wallets ?? (s.wallet ? [s.wallet] : [])), c.address]));
        s.wallet = c.address;
        delete s.nonce;
        delete s.expiry;
      } else if (a === "prepare") {
        if (!s.wallet || !amount) fail("Link a wallet and enter an amount.");
        if (
          s.intent &&
          !s.intent.slot &&
          (Date.now() < s.intent.expires ||
            (await devnetRpc("getBlockHeight", [
              { commitment: "finalized" },
            ])) <= s.intent.lastValidBlockHeight)
        )
          fail(
            "An existing request is still active. Check your wallet before retrying.",
          );
        s.intent = await prepare(s.wallet, amount);
        const { wire, ...terms } = s.intent;
        audit.terms = terms;
      } else if (a === "proof") {
        const intent = s.intent;
        if (
          !intent ||
          intent.slot ||
          c.id !== intent.id ||
          s.wallet !== intent.wallet ||
          !c.signature ||
          !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(c.signature)
        )
          fail(
            "Select the active Devnet request and its transaction signature.",
          );
        let slot = 0;
        const result = await transaction(c.signature, (tx) => {
          slot = tx.slot;
          return checkIntent(tx, intent);
        });
        if (result !== "Verified Devnet USDC transfer") fail(result);
        intent.slot = slot;
        intent.signature = c.signature;
        s.proof = c.signature;
        audit.evidence = {
          id: intent.id,
          slot,
          signature: c.signature,
          atomic: intent.atomic,
          wallet: intent.wallet,
          destination: intent.destination,
          verifiedAt: new Date().toISOString(),
        };
      } else if (a === "key") {
        extra.key = "fx_" + token();
      }
      if (!["reviewNote","markRead","challenge"].includes(a))
        s.notifications = [
          new Date().toISOString() +
            " UTC — " +
            (p ? p.status + " " + (p.caseState ?? "") : a),
          ...s.notifications,
        ].slice(0, 20);
      await db.transaction(async (tx: DB) => {
        if (a === "subscribe" && (!c.frequency || c.frequency === "once")) {
          const sub = s.subscriptions.at(-1)!;
          await tx.query(
            "INSERT INTO delivery(id,owner,kind,due) VALUES ($1,$2,'renewal',$3::date-interval '1 day')",
            [sub.id, owner, sub.date],
          );
        }
        if (a === "remove" && c.id)
          await tx.query(
            "DELETE FROM delivery WHERE owner=$1 AND id=$2 AND kind='renewal'",
            [owner, c.id],
          );
        if (p?.caseState === "Open" && a !== "review" && a !== "reviewNote")
          await tx.query(
            "INSERT INTO delivery(id,owner,kind,due) VALUES ($1,$2,'case',now()) ON CONFLICT DO NOTHING",
            [p.id, owner],
          );
        if (
          p &&
          (a === "review" ||
            (["refresh","reconcile"].includes(a) && p.caseState === "Credit verified"))
        )
          await tx.query(
            "DELETE FROM delivery WHERE owner=$1 AND id=$2 AND kind='case'",
            [owner, p.id],
          );
        if (a === "proof") {
          const claim = await tx.query(
            "INSERT INTO transfer_claims VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING signature",
            [c.signature!, owner],
          );
          if (!claim.rows.length) fail("This transfer was already claimed.");
        }
        if (a === "key" || a === "revoke")
          await tx.query("DELETE FROM grants_feex WHERE owner=$1", [owner]);
        if (extra.key)
          await tx.query(
            "INSERT INTO grants_feex VALUES ($1,$2,now()+interval '1 hour')",
            [hash(extra.key), owner],
          );
        const changed = await tx.query(
          "UPDATE workspace SET state=$1,version=version+1 WHERE id=$2 AND version=$3 AND NOT suspended RETURNING version",
          [JSON.stringify(s), owner, String(v)],
        );
        if (!changed.rows.length) fail("Refresh before retrying");
        await tx.query(
          "INSERT INTO activity(id,owner,kind,payload) VALUES($1,$2,$3,$4)",
          [eid, owner, a, JSON.stringify(audit)],
        );
      });
      bus.emit(owner);
      res.json(extra);
    } catch (e: any) {
      res.status(e.safe ? 409 : 503).json({
        message: e.safe
          ? e.message
          : "Operation uncertain. Refresh and retry the same request.",
      });
    } finally {
      locks.delete(owner);
    }
  });
  return r;
}
