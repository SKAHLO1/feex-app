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

Open http://127.0.0.1:3000/workspace using that exact hostname. Keep the terminal open. Use the local customer code printed on startup. Sessions and terminal codes change at restart. Persisted demo data remains in .feex-data. Use a new FEEX_DATA_DIR for a clean workspace. Run a single server per data directory. The homepage Open Feex button leads to the integrated workspace. Separate example links use simulated data. Use the workspace URL for all steps below.

## Acceptance walkthrough

1. Select Create virtual card. Freeze and unfreeze the card. Verify that funding is disabled while frozen.
2. Enter 100 and select Get quote. The fixture requires 103 USDC. Choose Simulate payment. Check that the card balance is $100.
3. Create another $100 quote. Choose Simulate short payment. The passport shows 102.50 USDC received, a 0.50 deficit and an open case. The balance remains $100. Download the demo journal. Its 10250 cents represent an illustrative customer payable.
4. Open the same URL in a private window using the reviewer code. Select Start review. Verify that the customer screen shows Investigating without refreshing. In the reviewer window, select Propose return of 102.50 USDC. Both screens should show Awaiting approval. Download the case summary from either window and check that the proposed amount matches the received amount (102500000 atomic units). In a third browser profile, enter the local approver code. Select Approve simulated return. Check Closed in demo in the customer Cases tab. The journal should contain one reversal and the card balance should remain $100. All three codes appear in one developer terminal. They test role boundaries only. No transfer occurs.
5. Add a $16 renewal in Renewals. The forecast should show $84. Remove the renewal. The forecast covers listed entries once, without automatic billing or recurrence inference.
6. Developer generates a read-only payments key valid for an hour. The example in tests/sdk.ts reads FEEX_READ_KEY from the process environment. Revoke the key and expect an HTTP 401. Never put secrets in URLs or Git.
7. Stop with Ctrl+C, start again and log in with the new terminal code. Check the saved case. The Wallet page requires a compatible injected Solana signer. Sign only the displayed ownership challenge. A payment is never required.
8. /check performs a public Devnet lookup. Run node --import tsx tests/devnet.ts for an optional read-only historical USDC parser test. The remote node must retain the sample transaction. This test derives reference addresses from the record and tests amounts. It does not establish that a user paid Feex.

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

- Firebase Auth. Enable email/password on a dedicated test project, create a test user, set FIREBASE_PROJECT_ID and FIREBASE_WEB_API_KEY together. Login switches to Firebase REST password authentication plus Admin SDK token validation. The reviewer code is only available in local code mode. The approver code appears only in local simulation. Do not reuse production passwords on this local HTTP server.
- Vibed. Provide a vbd_test_ key under VIBED_API_KEY and a stable VIBED_SANDBOX_ACCOUNT identifier. Use a different data directory for each provider account. This changes the workspace to online sandbox cards and the supported sandbox payment action. It disables fixture underpayments. Use Refresh provider status for processing transactions. The provider may lack an explicit card/ledger link. An uncorrelated completed payment is flagged for review. No live USDC is sent. Set VIBED_WEBHOOK_SECRET for local signed event ingestion. The loopback server is private, so external callbacks need separately authorized staging. Never expose the local server to receive callbacks.
- Devnet. Configure DEVNET_TEST_RECIPIENT as the test USDC destination token account and DEVNET_RECIPIENT_OWNER as its owner. Link the sending wallet, prepare a new request in Wallet and review it in a compatible Wallet Standard wallet. Verify its signature after finalization. Old or unrelated transactions cannot satisfy a new request. The sender needs Devnet USDC and test SOL. The first transfer can initialize the receiving wallet’s canonical USDC account with the sender’s wallet approval. Transfer evidence is independent of Vibed. On networks requiring a trusted HTTPS proxy, set HTTPS_PROXY and FEEX_TRUST_PROXY=true explicitly. This delegates DNS resolution to that proxy while preserving HTTPS validation. Direct mode uses vetted public IPv4 addresses.
- Notifications. Default delivery polls the embedded database. Optional FEEX_REDIS_PORT enables BullMQ on loopback for the same delivery rows. Configure all four SMTP settings only with an authorized test inbox for generic alerts over implicit TLS on 465. Keep them unset to avoid sending email. Delivery retries may duplicate mail.
- DATABASE_URL is for the optional separate webhook inbox only. Leave unset for embedded storage. Production database migration is outstanding.

## Boundaries

Read SECURITY.md and docs/STATUS.md before extending the system. docs/Feex-PRD.md contains goals, not an assertion of shipped functionality. This repository contains a local build. No deployment or production readiness claim.
