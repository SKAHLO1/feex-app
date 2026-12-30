import { address } from "@solana/kit";

export function deployment(env: Record<string,string|undefined>, port: number) {
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error("Invalid PORT");
  if (
    (env.FEEX_LIVE_ENABLED && env.FEEX_LIVE_ENABLED !== "false") ||
    env.NODE_TLS_REJECT_UNAUTHORIZED === "0" ||
    (env.VIBED_API_KEY && !env.VIBED_API_KEY.startsWith("vbd_test_"))
  )
    throw Error("Only sandbox configuration is permitted");
  if (!env.FEEX_PUBLIC_ORIGIN) {
    if (env.FEEX_HOSTED === "true") throw Error("Missing FEEX_PUBLIC_ORIGIN");
    return { origin: "http://127.0.0.1:" + port, host: "127.0.0.1" };
  }
  const url = new URL(env.FEEX_PUBLIC_ORIGIN);
  if (
    url.protocol !== "https:" ||
    url.origin !== env.FEEX_PUBLIC_ORIGIN ||
    env.FEEX_HOSTED !== "true"
  )
    throw Error("Set an exact HTTPS origin for hosted mode");
  const required = [
    "VIBED_API_KEY",
    "VIBED_SANDBOX_ACCOUNT",
    "VIBED_WEBHOOK_SECRET",
    "FIREBASE_PROJECT_ID",
    "FIREBASE_WEB_API_KEY",
    "FEEX_POSTGRES_URL",
    "DEVNET_TEST_RECIPIENT",
    "DEVNET_RECIPIENT_OWNER",
  ];
  const missing = required.filter((k) => !env[k]?.trim());
  if (missing.length) throw Error("Missing settings: " + missing.join(", "));
  if (
    env.DATABASE_URL ||
    env.FEEX_TEST_EMAIL ||
    env.FEEX_TEST_PASSWORD ||
    env.FIREBASE_AUTH_EMULATOR_HOST ||
    env.FEEX_TRUST_PROXY === "true"
  )
    throw Error("Remove local-only settings before deployment");
  if (
    address(env.DEVNET_TEST_RECIPIENT!) === address(env.DEVNET_RECIPIENT_OWNER!)
  )
    throw Error(
      "Configure the recipient token account separately from its owner",
    );
  const api = new URL(env.RENDER_EXTERNAL_URL || env.FEEX_API_ORIGIN || "");
  if (api.protocol !== "https:" || api.href !== api.origin + "/")
    throw Error("Expected an HTTPS API origin");
  return { origin: api.origin, browserOrigin: url.origin, host: "0.0.0.0" };
}
