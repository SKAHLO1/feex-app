import type { Router } from "express";
import { getAuth } from "firebase-admin/auth";
import { getApps, initializeApp } from "firebase-admin/app";
import { z } from "zod";
import type { WorkspaceDB } from "../../packages/database/postgres";
import { sandbox, vibed } from "./provider";

export function firebaseRequest(operation: string, body: object) {
  return fetch(
    "https://identitytoolkit.googleapis.com/v1/accounts:" +
      operation +
      "?key=" +
      encodeURIComponent(process.env.FIREBASE_WEB_API_KEY!),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    },
  );
}

export function accountRoutes(
  router: Router,
  db: WorkspaceDB,
  scope: string,
  hash: (value: string) => string,
  ownerFor: (uid: string) => string,
) {
  const account = process.env.VIBED_SANDBOX_ACCOUNT ?? "";
  router.use(
    ["/account", "/admin", "/developer", "/transactions"],
    (_, res, next) => {
      if (res.locals.operator || !res.locals.sid) return res.sendStatus(403);
      next();
    },
  );
  router.get("/account/sessions", async (_, res) => {
    const { rows } = await db.query(
      "SELECT started,expires,digest=$3 AS current FROM feex_sessions WHERE actor=$1 AND scope=$2 AND expires>now() ORDER BY started DESC",
      [res.locals.owner, scope, hash(res.locals.sid)],
    );
    res.json(rows);
  });
  router.post("/account/logout-others", async (_, res) => {
    await db.query(
      "DELETE FROM feex_sessions WHERE actor=$1 AND scope=$2 AND digest<>$3",
      [res.locals.owner, scope, hash(res.locals.sid)],
    );
    res.sendStatus(204);
  });
  router.post("/account/confirm", async (req, res) => {
    const input = z
      .strictObject({
        action: z.enum(["verify", "delete"]),
        password: z.string().min(1).max(256).optional(),
        googleIdToken: z.string().min(1).max(3900).optional(),
      })
      .safeParse(req.body);
    const { identity, owner } = res.locals;
    if (!input.success || !identity?.email) return res.sendStatus(400);
    let idToken = input.data.googleIdToken;
    if (!idToken && input.data.password) {
      const response = await firebaseRequest("signInWithPassword", {
        email: identity.email,
        password: input.data.password,
        returnSecureToken: true,
      });
      if (!response.ok) return res.sendStatus(401);
      idToken = (await response.json()).idToken;
    }
    if (!idToken) return res.sendStatus(400);
    const user = await getAuth(
      getApps()[0] ??
        initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID }),
    )
      .verifyIdToken(idToken)
      .catch(() => null);
    if (
      !user ||
      ownerFor(user.uid) !== owner ||
      !user.auth_time ||
      Math.abs(Date.now() / 1000 - user.auth_time) > 300
    )
      return res.sendStatus(401);
    if (input.data.action === "verify") {
      const sent = await firebaseRequest("sendOobCode", {
        requestType: "VERIFY_EMAIL",
        idToken,
      });
      return res.sendStatus(sent.ok ? 204 : 503);
    }
    // Lock access before crossing the Firebase boundary, including on an ambiguous timeout.
    const locked = await db.transaction(async (tx) => {
      const lock = await tx.query(
        "UPDATE workspace SET suspended=true,deleting=true WHERE id=$1 AND NOT suspended RETURNING id",
        [owner],
      );
      if (!lock.rows.length) return false;
      await tx.query("DELETE FROM feex_sessions WHERE owner=$1 OR actor=$1", [
        owner,
      ]);
      await tx.query("DELETE FROM grants_feex WHERE owner=$1", [owner]);
      return true;
    });
    if (!locked) return res.sendStatus(409);
    const result = await firebaseRequest("delete", { idToken });
    if (!result.ok) {
      await db.query(
        "UPDATE workspace SET suspended=false,deleting=false WHERE id=$1 AND deleting",
        [owner],
      );
      return res
        .status(409)
        .json({
          message: "Firebase declined deletion. Sign in again to retry.",
        });
    }
    await db.transaction(async (tx) => {
      await tx.query("DELETE FROM delivery WHERE owner=$1", [owner]);
      await tx.query("DELETE FROM api_reads WHERE owner=$1", [owner]);
      await tx.query("DELETE FROM activity WHERE owner=$1", [owner]);
      await tx.query(
        "UPDATE sandbox_inbox SET workspace_id=NULL,provider_payment=NULL WHERE workspace_id=$1",
        [owner],
      );
      // A deleted Firebase user's previously signed token can still be locally valid.
      await tx.query(
        "UPDATE workspace SET state='{}',account_scope=NULL,version=version+1,deleting=false,deleted_at=now() WHERE id=$1",
        [owner],
      );
    });
    res.clearCookie("feex", { path: "/api/v1/workspace" }).sendStatus(204);
  });
  router.get("/transactions", async (_, res) => {
    const { rows } = await db.query(
      "SELECT state->>'card' AS card FROM workspace WHERE id=$1",
      [res.locals.owner],
    );
    const card = rows[0]?.card;
    if (!sandbox || !card) return res.json({ data: [] });
    const history = await vibed("/cards/" + card + "/transactions");
    if (!Array.isArray(history.data)) return res.sendStatus(503);
    const data = history.data
      .filter((row: any) => row && (!row.card_id || row.card_id === card))
      .map((row: any) => ({
        description: String(
          row.description ?? row.type ?? "Card transaction",
        ).slice(0, 120),
        date: String(row.date ?? row.created_at ?? "").slice(0, 40),
        status: String(row.status ?? "Unknown").slice(0, 30),
        amount:
          row.amount_usd != null && Number.isFinite(Number(row.amount_usd))
            ? Math.round(Number(row.amount_usd) * 100)
            : null,
      }));
    res.json({ data, stale: !!history.stale, asOf: history.as_of });
  });
  router.get("/developer", async (_, res) => {
    const { owner } = res.locals;
    const events = await db.query(
      "SELECT event_type,received_at,attempts,processed_at FROM sandbox_inbox WHERE provider_account=$1 AND workspace_id=$2 ORDER BY received_at DESC LIMIT 20",
      [account, owner],
    );
    const reads = await db.query(
      "SELECT accessed FROM api_reads WHERE owner=$1 AND accessed>now()-interval '30 days' ORDER BY accessed DESC LIMIT 20",
      [owner],
    );
    res.json({ events: events.rows, reads: reads.rows });
  });
  router.use("/admin", (_, res, next) => {
    if (res.locals.identity?.admin !== true) return res.sendStatus(403);
    next();
  });
  router.get("/admin", async (_, res) => {
    const users = await db.query(
      `SELECT id,suspended,state->'profile'->>'name' AS name,
       jsonb_array_length(state->'payments') AS payments,
       (SELECT count(*) FROM feex_sessions WHERE actor=workspace.id AND expires>now()) AS sessions
       FROM workspace WHERE account_scope=$1 ORDER BY id`,
      [scope],
    );
    const events = await db.query(
      `SELECT event_type,attempts,received_at,processed_at FROM sandbox_inbox
       WHERE provider_account=$1 AND provider_payment IS NOT NULL
       ORDER BY (processed_at IS NULL) DESC, attempts DESC, received_at DESC LIMIT 50`,
      [account],
    );
    res.json({
      users: users.rows.map((row) => ({
        ...row,
        self: row.id === res.locals.owner,
      })),
      events: events.rows,
    });
  });
  router.post("/admin/access", async (req, res) => {
    const input = z
      .strictObject({
        id: z.string().regex(/^[a-f0-9]{64}$/),
        suspended: z.boolean(),
      })
      .safeParse(req.body);
    if (!input.success || input.data.id === res.locals.owner)
      return res.sendStatus(400);
    const { id, suspended } = input.data;
    const found = await db.transaction(async (tx) => {
      const changed = await tx.query(
        "UPDATE workspace SET suspended=$1 WHERE id=$2 AND account_scope=$3 AND NOT deleting RETURNING id",
        [String(suspended), id, scope],
      );
      if (!changed.rows.length) return false;
      if (suspended) {
        await tx.query("DELETE FROM feex_sessions WHERE actor=$1 OR owner=$1", [
          id,
        ]);
        await tx.query("DELETE FROM grants_feex WHERE owner=$1", [id]);
      }
      await tx.query(
        "INSERT INTO activity(id,owner,kind,payload) VALUES(gen_random_uuid()::text,$1,'access',$2)",
        [id, JSON.stringify({ actor: res.locals.owner, suspended })],
      );
      return true;
    });
    res.sendStatus(found ? 204 : 404);
  });
}
