# Feex • sandbox integration build

The release target is a hosted application using Vibed sandbox and Solana Devnet only. Local simulation is for development. Local mode binds to loopback. Separate Vercel and Render builds are available for testing. See the [free-tier deployment guide](docs/FREE-TIER.md) before configuring hosting.

See [sandbox setup](docs/SANDBOX.md) for the credentialed integration test.

## Local sandbox development

Use Node.js 24.12.0 or newer in the 24.x series. From the Feex folder containing package.json, run `npm ci` once to install dependencies. With Firebase and Vibed sandbox configured in .env, run `npm run dev`. Open http://127.0.0.1:3000/workspace and keep the terminal open. Stop with Ctrl+C. This uses the same saved sandbox data as `npm run start:sandbox`. Run only one at a time. Web changes reload automatically. Restart after changing server code or .env.

## Local simulation

For a separate demo without credentials, Docker or PostgreSQL, use a clean copy without a configured .env and run the following from the directory containing package.json.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm start
```

Open http://127.0.0.1:3000/demo.html for simulated examples. The workspace uses Firebase for email signup, sign-in and Google. The browser test harness starts its own isolated customer, reviewer and approver sessions.

## Database option

Set FEEX_POSTGRES_URL to use a dedicated, empty test PostgreSQL database for workspace state and activity. This replaces the embedded store for that run. It does not migrate data. The account needs schema creation rights for initial setup. Remote connections require a trusted TLS certificate. Only 127.0.0.1 permits plaintext. Keep one server instance while locks and event streams are process-local. Firebase sessions use expiring database records. DATABASE_URL remains a separate optional legacy webhook setting.

## Automated browser run

With Python 3 installed, run from the project root after npm run build.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/e2e.py
```

This starts its own server on 3097 with a disposable database, excludes provider secrets and closes it. No need to run npm start first. Set CHROME to an installed Chromium executable if needed. For the optional Redis test, start a private local test Redis and set TEST_REDIS_PORT to its port before running the same test. Do not use a shared Redis instance. tests/browser.py is a separate homepage smoke test requiring npm start on port 3000.

## Optional integrations

Copy .env.example to .env locally and uncomment only the settings needed. Restart the server. Use isolated test accounts. Never upload the populated file. No live mode.

- Firebase Auth. Configure FIREBASE_PROJECT_ID and FIREBASE_WEB_API_KEY together and enable Email/Password and Google. Follow the [sign-in setup](docs/DEPLOY.md#enable-google-sign-in-on-firebase-spark).
- Vibed. Provide a vbd_test_ key under VIBED_API_KEY and a stable VIBED_SANDBOX_ACCOUNT identifier. Use a different data directory for each provider account. This changes the workspace to online sandbox cards and the supported sandbox payment action. It disables fixture underpayments. Use Refresh provider status for processing transactions. The provider may lack an explicit card/ledger link. An uncorrelated completed payment is flagged for review. No live USDC is sent. Set VIBED_WEBHOOK_SECRET for local signed event ingestion. The loopback server is private, so external callbacks need separately authorized staging. Never expose the local server to receive callbacks.
- Devnet. Configure DEVNET_TEST_RECIPIENT as the test USDC destination token account and DEVNET_RECIPIENT_OWNER as its owner. Link the sending wallet, prepare a new request in Wallet and review it in a compatible Wallet Standard wallet. Verify its signature after finalization. Old or unrelated transactions cannot satisfy a new request. The sender needs Devnet USDC and test SOL. The first transfer can initialize the receiving wallet’s canonical USDC account with the sender’s wallet approval. Transfer evidence is independent of Vibed. On networks requiring a trusted HTTPS proxy, set HTTPS_PROXY and FEEX_TRUST_PROXY=true explicitly. This delegates DNS resolution to that proxy while preserving HTTPS validation. Direct mode uses vetted public IPv4 addresses.
- Notifications. Default delivery polls the embedded database. Optional FEEX_REDIS_PORT enables BullMQ on loopback for the same delivery rows. Configure all four SMTP settings only with an authorized test inbox for generic alerts over implicit TLS on 465. Keep them unset to avoid sending email. Delivery retries may duplicate mail.
- DATABASE_URL is for the optional separate webhook inbox only. Leave unset for embedded storage. Production database migration is outstanding.

## Boundaries

Read SECURITY.md and docs/STATUS.md before extending the system. docs/Feex-PRD.md contains goals, not an assertion of shipped functionality. This repository contains a local build. No deployment or production readiness claim.
