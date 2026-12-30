# Feex free-tier deployment checklist

Follow the [console walkthrough](DEPLOY.md) for the Neon, Render and Vercel setup screens and the hosted smoke test.

This configuration targets a personal, non-commercial sandbox. No service has been provisioned. It cannot promise continuous uptime or immediate callbacks. Do not use real funds, live keys or customer data.

## Costs and constraints

- Use [Vercel Hobby](https://vercel.com/legal/terms) only for eligible personal or non-commercial projects. Do not start a Pro trial or add paid integrations.
- Use a single [Render Free web service](https://render.com/docs/free) in a free workspace without a payment method. Render can charge a workspace with billing enabled for extra traffic and build minutes. Stop if the console requires payment or presents a paid plan. The free service sleeps after 15 idle minutes. Its filesystem is ephemeral. The allowance of 750 instance hours is shared across the workspace.
- Use [Neon Free](https://neon.com/pricing) for PostgreSQL. Render's free PostgreSQL expires after 30 days. Keep scale-to-zero enabled, set the smallest compute size available and monitor usage. No paid storage, Redis, cron, SMTP, custom domain, or separate worker is required.
- Keep Firebase on Spark with Email/Password. Use a dedicated Vibed sandbox account, test keys and Devnet tokens. Do not add funds to Vibed. Do not disable sleep with synthetic traffic. If any included quota is exhausted, pause testing.

## Prepare the project

Use a private personal repository containing the contents of the Feex directory. Keep .env, all data directories and build output out of Git. Never upload a local data folder to a host. The hosted database starts empty. Do not issue a duplicate card for an existing account by assuming local records have migrated. Use a dedicated hosted test customer.

1. Create a Neon Free project. Use a dedicated database and role. Copy its connection URI to Render only, as FEEX_POSTGRES_URL. Keep the percent-encoded user and password. Remove the query portion beginning with ? because the connection adapter sets verified TLS itself. The role must be able to create the schema on first startup.
2. Reserve a Vercel Hobby project with Root Directory set to apps/web, the Next.js preset, Node 24, npm ci and npm run build. Keep preview deployments away from the production test API. Record the exact canonical HTTPS .vercel.app origin.
3. In Render, inspect render.yaml before applying a Blueprint. Confirm that it creates exactly one free Node web service. No separate database or background worker should appear. Reserve the service URL. Render can append a suffix to the name. Use its actual HTTPS .onrender.com origin.
4. Set FEEX_RENDER_ORIGIN in Vercel to that Render origin without a trailing slash. This is the only Feex-specific frontend setting. Redeploy the frontend when the origin changes. Browser traffic uses same-origin rewrites, so no API keys are shipped to the browser.
5. In the Vibed partner dashboard, set the sandbox callback to the Render origin followed by /api/v1/webhooks/vibed/sandbox. Capture the webhook secret privately. If the console requires a running endpoint before it will save the URL, pause and resolve that prerequisite before enabling payments. Never use a live secret.
6. Set FEEX_PUBLIC_ORIGIN on Render to the exact Vercel origin without a trailing slash. Supply the Neon connection, FIREBASE_PROJECT_ID, FIREBASE_WEB_API_KEY, VIBED_API_KEY (vbd_test_ only), VIBED_SANDBOX_ACCOUNT, VIBED_WEBHOOK_SECRET, DEVNET_TEST_RECIPIENT and DEVNET_RECIPIENT_OWNER. Render supplies RENDER_EXTERNAL_URL. Keep FEEX_TEST_EMAIL, FEEX_TEST_PASSWORD, DATABASE_URL, private keys and local-only flags out of both deployments. Do not make the API public until these settings and the trusted ingress are reviewed.
7. Visit /api/v1/health/live and /api/v1/health/ready on Render. Check the latter manually when testing. Readiness checks PostgreSQL and exhausted inbox jobs. Use the canonical Vercel URL to verify login, logout, account separation, card creation, sandbox payment and wallet signing. Visit the Vibed dashboard to send a signed test event. Verify the HTTP result and the inbox row. A test ping does not establish payment reconciliation.

## Operation

The Render process serves the API only. Workers run briefly at startup and after signed callbacks or authenticated requests. Pending work persists across sleep. Without traffic, retries and renewal notices can be delayed until the next wake. Visible signed-in browser tabs check status every 30 seconds. Close the tab when finished. If Render is waking, retry the connection after about a minute. Check the Payment Passport before repeating a command.

A verified Firebase user with the admin-assigned feexReviewFor custom claim set to one customer UID can review that customer's cases. Never grant this claim from browser input. Revoke active sessions when changing permissions. Demo approvals stay disabled in the hosted sandbox. Missing references keep a credit under review. A completed provider payment or an observed card balance alone does not prove which payment funded the card.

## Release gates

Before broader access, verify the real HTTPS, cookie, rate-limit, proxy, callback retry and cold-start behavior. Test database recovery, tenant isolation, account revocation, wallet signing and the payment evidence path using dedicated accounts. Run a security and privacy review. For rollback, stop new requests, restore the previous tested release and verify pending payment IDs before allowing retries. The isolated database checks do not replace a restore drill on Neon.
