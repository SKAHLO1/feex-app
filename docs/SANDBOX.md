# Feex sandbox setup

Use a dedicated test project and test account. Keep .env beside package.json. It is ignored by Git, but may still be included in a ZIP, so exclude it and .feex-data* when sharing the project. Remove the leading # and space from the settings you fill in. Quote values containing spaces or a # character.

## Firebase

1. Open the [Firebase console](https://console.firebase.google.com/). Create a project named Feex Sandbox. Analytics is optional.
2. From Project overview, select the Web icon (</>) or Add app → Web. Enter Feex Web and register it. Skip Hosting and the SDK installation snippet.
3. In the Firebase configuration object, copy projectId to FIREBASE_PROJECT_ID and apiKey to FIREBASE_WEB_API_KEY. To find the object again, use Project settings → General → Your apps → Feex Web → SDK setup and configuration → Config.
4. In Authentication, choose Get started if shown. Open Sign-in method, enable Email/Password and save. Leave email links off.
5. Under Users, choose Add user. Use a dedicated email and a unique password. Save them locally in FEEX_TEST_EMAIL and FEEX_TEST_PASSWORD for the automated test. Remove both after testing. Never use your Google account password or a service account key.

See [Firebase web setup](https://firebase.google.com/docs/web/setup) and [password sign-in](https://firebase.google.com/docs/auth/web/password-auth).

## Vibed

1. Sign in at the [Vibed developer dashboard](https://vibed.cards/developers).
2. Open API keys and choose Create test key. If asked for a name, enter Feex Sandbox.
3. Confirm the key starts with vbd_test_ and put it in VIBED_API_KEY. Never use a live key or deposit funds.
4. Set VIBED_SANDBOX_ACCOUNT to feex-sandbox-01. This is a stable Feex label you choose for one provider account. Keep it unchanged across key rotations for the same account.
5. Leave VIBED_WEBHOOK_SECRET unset for local testing. A later hosted test needs a public HTTPS callback on an authorized deployment. Do not expose the local development server.

If the Partner panel shows a form instead of API keys, complete partner registration with the project name first. The website field is optional. See the [Vibed sandbox reference](https://vibed.cards/developers/docs).

## Account-backed check

Run npm run test:sandbox from the Feex folder with the six settings above. It uses an isolated persistent database in .feex-data-sandbox-test, attempts one sandbox online card and a simulated $10 top-up, and checks for correlated credit. It reuses the saved payment on repeat runs. Keep that directory separate from any running server. The regular app uses a different database. If provider records lack the required identifiers, funding remains unconfirmed. Do not submit another payment to clear that state.

After the check exits, use npm run start:sandbox and open http://127.0.0.1:3000/workspace to inspect the same test records. Stop that server before rerunning the check. If a payment is complete but lacks linked credit evidence, the check reports a pending result with a nonzero exit status. Use Refresh provider status to recheck without paying again. The test login fields are unnecessary for interactive use.

The Solana Devnet evidence check is independent of Vibed. Never send tokens to a Vibed sandbox checkout address. The public parser check (node --import tsx tests/devnet.ts) requires no private keys. A customer transfer test requires a dedicated Devnet wallet and configured recipient token account and owner.

## Devnet wallet test

Set DEVNET_RECIPIENT_OWNER to a separate public Devnet wallet address you control. Set DEVNET_TEST_RECIPIENT to that owner's Devnet USDC token account. For a new receiver, use the canonical associated token account derived from the owner, Devnet USDC mint and Token Program. Feex includes idempotent account creation in the first transfer if needed. The sending wallet covers the test SOL deposit and network fee when it approves the transaction. Restart the application. Open Wallet with a compatible Wallet Standard extension on Devnet, link a wallet by signing the ownership message, then prepare a request for 0.01 to 10 test USDC. The sender needs test SOL and USDC. Confirm the recipient, amount and network in the wallet before signing. A payment has exactly one reference and one recent blockhash. After finalization, verify the signature in the same request. If a check fails, inspect the existing transfer before preparing another one.

See [Vercel and Render setup](FREE-TIER.md) for hosting.

In Phantom, open Settings → Developer Settings → Testnet Mode → Solana Devnet. Use the [Circle test faucet](https://faucet.circle.com/) with the sending wallet address and USDC on Solana Devnet. Use the [Solana faucet](https://faucet.solana.com/) for test SOL. Keep the receiving address separate. No real tokens are needed.

## Release checks still required

- Confirm Firebase and Vibed account-backed behavior, including pending and failed responses.
- Verify hosted reviewer and approver identities with scoped permissions. Terminal codes are local only.
- Validate managed PostgreSQL migrations, isolation, restore, shared sessions, and worker recovery.
- Verify sandbox callback processing over HTTPS and reconcile each payment against provider records.
- Verify an independently bound Devnet payment intent and wallet flow. Historical lookup alone is insufficient.
- Review monitoring, secrets, rate limits, accessibility and deployment rollback before opening access.
