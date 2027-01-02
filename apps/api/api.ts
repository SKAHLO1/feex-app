import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import {
  randomBytes,
  createHmac,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { z } from "zod";
import { transaction } from "./rpc";
import { noteActivity } from "./activity";
import { record, type DB } from "../../packages/database/store";
type Config = {
  browserOrigin?: string;
  readiness?: () => Promise<boolean>;
  localWebpackDev?: boolean;
  workspace?: express.Router;
  origin: string;
  rpc?: typeof transaction;
  webhook?: { secret: string; account: string; db: DB };
};
const signature = z.strictObject({
  signature: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{64,88}$/),
});
export function createApi(config: Config) {
  const app = express(),
    origin = new URL(config.origin);
  app.disable("x-powered-by");
  // Webpack's development source maps use eval. Never allow it on hosted origins.
  const devScripts =
    config.localWebpackDev && origin.protocol === "http:" && origin.hostname === "127.0.0.1"
      ? "'unsafe-eval' "
      : "";
  // Hosted containers accept traffic only through a single trusted TLS ingress.
  if (origin.protocol === "https:") app.set("trust proxy", 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      strictTransportSecurity:
        origin.protocol === "https:" ? { maxAge: 31536000 } : false,
    }),
  );
  app.use((req, res, next) => {
    const nonce = randomBytes(18).toString("base64");
    const google = req.path === "/workspace" && process.env.FIREBASE_PROJECT_ID &&
      process.env.FEEX_GOOGLE_SIGN_IN !== "false";
    const authDomain = google ? "https://" + process.env.FIREBASE_PROJECT_ID + ".firebaseapp.com" : "";
    const authScripts = google ? " https://apis.google.com" : "";
    const authSources = google
      ? ` https://identitytoolkit.googleapis.com https://securetoken.googleapis.com ${authDomain}; frame-src ${authDomain}`
      : "";
    if (google) res.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
    const csp =
      "default-src 'self'; script-src 'self' " + devScripts + "'nonce-" +
      nonce +
      "'" + authScripts +
      "; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; connect-src 'self'" + authSources;
    req.headers["content-security-policy"] = csp;
    res.set({
      "Content-Security-Policy": csp,
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "Referrer-Policy": "no-referrer",
    });
    if (
      (origin.protocol === "https:" && !req.secure) ||
      req.headers.host !== origin.host ||
      (req.headers.origin &&
        req.headers.origin !== (config.browserOrigin ?? origin.origin))
    )
      return res.sendStatus(403);
    next();
  });
  app.use(
    "/api",
    (_req, res, next) => {
      res.set("Cache-Control", "no-store");
      next();
    },
    rateLimit({
      limit: 60,
      skip: (req) => req.method === "GET",
      windowMs: 60000,
      standardHeaders: "draft-7",
      legacyHeaders: false,
    }),
  );
  app.use(
    "/api",
    rateLimit({
      windowMs: 60000,
      limit: 120,
      skip: (req) => req.method !== "GET",
    }),
  );
  app.use("/api/v1/workspace/login/reset", rateLimit({ windowMs: 60000, limit: 3 }));
  app.use("/api/v1/workspace/login", rateLimit({ windowMs: 60000, limit: 8, skip: req => req.path==="/reset" }));
  app.use("/api/v1/workspace/account/confirm", rateLimit({ windowMs: 60000, limit: 5 }));
  app.get("/api/v1/health/live", (_, res) => res.json({ status: "ok" }));
  app.get("/api/v1/health/ready", async (_, res) => {
    const ready = await config.readiness?.().catch(() => false);
    res
      .status(ready ? 200 : 503)
      .json({ status: ready ? "ready" : "unavailable" });
  });
  app.post(
    "/api/v1/devnet/lookup",
    express.json({ limit: "1kb", inflate: false }),
    async (req, res) => {
      const input = signature.safeParse(req.body);
      if (!input.success)
        return res
          .status(400)
          .json({ message: "Enter a valid public transaction signature." });
      try {
        res.json({
          message: await (config.rpc ?? transaction)(input.data.signature),
        });
      } catch {
        res
          .status(503)
          .json({ message: "Devnet lookup unavailable. Try again later." });
      }
    },
  );
  app.post(
    "/api/v1/webhooks/vibed/sandbox",
    express.raw({ type: "application/json", limit: "64kb", inflate: false }),
    async (req, res) => {
      const hook = config.webhook;
      if (!hook) return res.sendStatus(503);
      const sig = req.get("X-Vibed-Signature") ?? "";
      if (
        !Buffer.isBuffer(req.body) ||
        !/^([a-fA-F0-9]{64})$/.test(sig) ||
        !timingSafeEqual(
          Buffer.from(sig, "hex"),
          createHmac("sha256", hook.secret).update(req.body).digest(),
        )
      )
        return res.sendStatus(401);
      let json;
      try {
        json = JSON.parse(req.body.toString());
      } catch {
        return res.sendStatus(400);
      }
      const event = z
        .object({
          id: z.string().min(1).max(160),
          type: z.enum([
            "payment.completed",
            "payment.underpaid",
            "payment.failed",
            "payment.expired",
            "card.issued",
            "card.failed",
            "topup.completed",
            "topup.failed",
            "test.ping",
          ]),
          livemode: z.literal(false).optional(),
        })
        .safeParse(json);
      // The signed dashboard ping can omit livemode. Sandbox business events must declare it.
      if (
        !event.success ||
        (event.data.type !== "test.ping" && event.data.livemode !== false)
      )
        return res.sendStatus(422);
      const { id, type } = event.data;
      noteActivity();
      const payment = type.startsWith("payment.")
        ? z
            .object({
              id: z.string().regex(/^[\w-]{1,160}$/),
              client_ref: z.string().regex(/^[a-f0-9]{64}$/),
            })
            .safeParse(json.data?.payment)
        : null;
      const status = await record(
        hook.db,
        hook.account,
        id,
        type,
        createHash("sha256").update(req.body).digest("hex"),
        payment?.success ? payment.data : undefined,
      );
      res.status(status === "conflict" ? 409 : 200).json({ status });
    },
  );
  if (config.workspace) app.use("/api/v1/workspace", config.workspace);
  app.use("/api", (_, res) => res.sendStatus(404));
  app.use(((err, req, res, next) => {
    res.sendStatus([400, 413, 415].includes(err.status) ? err.status : 503);
  }) as express.ErrorRequestHandler);
  return app;
}
