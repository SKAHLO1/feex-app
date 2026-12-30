import { deployment } from "./config";
import { createServer } from "node:net";
import { Pool } from "pg";
import { createApi } from "./api";
const env = process.env;
const dev = process.argv.includes("--dev");
if (dev && !process.argv.includes("--sandbox-workspace"))
  throw Error("Development mode requires the local sandbox workspace");
if (process.argv.includes("--sandbox-workspace")) {
  if (env.FEEX_PUBLIC_ORIGIN || env.FEEX_HOSTED === "true")
    throw Error("Local test workspace only");
  if (
    !env.FIREBASE_PROJECT_ID ||
    !env.FIREBASE_WEB_API_KEY ||
    !env.VIBED_API_KEY?.startsWith("vbd_test_") ||
    !env.VIBED_SANDBOX_ACCOUNT
  )
    throw Error(
      "Configure Firebase and Vibed sandbox before opening the test workspace",
    );
  env.FEEX_DATA_DIR = "./.feex-data-sandbox-test";
  for (const name of [
    "FEEX_POSTGRES_URL",
    "DATABASE_URL",
    "FEEX_REDIS_PORT",
    "SMTP_HOST",
    "VIBED_WEBHOOK_SECRET",
    "FEEX_TEST_EMAIL",
    "FEEX_TEST_PASSWORD",
  ])
    delete env[name];
}
const port = Number(env.PORT || 3000);
const { host, origin, browserOrigin } = deployment(env, port);
if (dev) {
  // Check before opening the embedded database in a second process.
  const probe = createServer();
  await new Promise<void>((resolve, reject) => {
    probe.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code !== "EADDRINUSE") return reject(error);
      console.error(
        `Port ${port} is busy. If Feex is already running, open ${origin}/workspace or stop it with Ctrl+C before restarting.`,
      );
      process.exit(1);
    });
    probe.listen(port, host, () => probe.close(() => resolve()));
  });
}
import { workspace, runPaymentWorker } from "./workspace";
import {
  postgresPool,
  postgresWorkspace,
} from "../../packages/database/postgres";
const db = env.FEEX_POSTGRES_URL
  ? postgresWorkspace(postgresPool(env.FEEX_POSTGRES_URL))
  : new (await import("@electric-sql/pglite")).PGlite(
      env.FEEX_DATA_DIR || "./.feex-data",
    );
const routes = await workspace(db);
let webhook;
if (
  env.VIBED_WEBHOOK_SECRET &&
  !env.DATABASE_URL &&
  env.VIBED_SANDBOX_ACCOUNT
) {
  webhook = {
    secret: env.VIBED_WEBHOOK_SECRET,
    account: env.VIBED_SANDBOX_ACCOUNT,
    db,
  };
} else if (env.VIBED_WEBHOOK_SECRET || env.DATABASE_URL) {
  if (
    !env.VIBED_WEBHOOK_SECRET ||
    !env.DATABASE_URL ||
    !env.VIBED_SANDBOX_ACCOUNT
  )
    throw Error("Incomplete webhook configuration");
  const url = new URL(env.DATABASE_URL);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    url.search ||
    url.hostname !== "127.0.0.1"
  )
    throw Error("Local PostgreSQL only");
  webhook = {
    secret: env.VIBED_WEBHOOK_SECRET,
    account: env.VIBED_SANDBOX_ACCOUNT,
    db: new Pool({
      connectionString: url.href,
      max: 5,
      connectionTimeoutMillis: 3000,
    }),
  };
}
if (webhook && webhook.db === db && env.VIBED_API_KEY)
  runPaymentWorker(db, webhook.account);
const app = createApi({
  localWebpackDev: dev,
  origin,
  browserOrigin,
  webhook,
  workspace: routes,
  readiness: async () => {
    const { rows } = await db.query(
      "SELECT COUNT(*) AS count FROM sandbox_inbox WHERE processed_at IS NULL AND provider_payment IS NOT NULL AND attempts>=8",
      [],
    );
    return Number(rows[0].count) === 0;
  },
});
if (!browserOrigin) {
  const next = (await import("next")).default;
  const web = next({ dir: "apps/web", dev, webpack: dev, hostname: host, port });
  await web.prepare();
  const handle = web.getRequestHandler();
  app.use((req, res) => handle(req, res));
}
app.listen(port, host, () => console.log(dev ? origin + "/workspace" : origin));
