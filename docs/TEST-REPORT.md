# Sandbox integration verification

Current local checks passed on Node 22.17.0 and Chrome. Deployment targets Node 24. The tests below did not run on hosted Vercel or Render infrastructure.

- TypeScript, 12 automated tests, a production build and an isolated frontend build with a placeholder Render origin passed.
- Local desktop and mobile walkthroughs passed, including case approval separation, persisted journal reversal, wallet ownership challenge and rejection of an unbound transfer.
- The upgraded sandbox app signed in with Firebase, displayed the saved Vibed test case, and signed out. Prior account test produced one $10 online card top-up for 10.48 test USDC. Its ledger did not supply the link needed for automatic credit verification. The exception remains open.
- Disposable PostgreSQL 17 tests covered schema reapplication, rollback, concurrent updates, signed callback processing with mocked provider data, reviewer permissions, API-only startup, origin rejection and readiness. To repeat, set PG_BIN to an installed PostgreSQL bin directory containing initdb and pg_ctl. Run python tests/postgres_local.py from the project root.
- Public Devnet historical parser check passed. Synthetic tests decoded the unsigned transaction and checked the reference, sender, destination, token amount, blockhash and expiry. A separate customer-signed transfer of 0.10 test USDC finalized in Devnet slot 538752562. Feex verified it and displayed the saved receipt after Firebase sign-in.
- The production dependency audit reported zero known vulnerabilities at test time. This is not an independent audit.

- Browser checks covered 320, 390, 768 and 1280 pixel widths, all workspace tabs, demo sections, sign-in, homepage, transfer checker and renewal calendar download.

Still pending are live delivery of sandbox callbacks to an authorized HTTPS host, managed database recovery, and testing the two providers together after deployment.

---

# Feex 0.2.0 test report

Environment: Linux, Node 24.24.0, npm 11, Chromium headless, Python Playwright, embedded PostgreSQL (PGlite). The additional queue run used an isolated Redis 6.2.14 test instance. No live card or wallet action was performed. This earlier run predates the Windows checks above.

## Passed checks

- npm run typecheck and npm run build.
- npm audit reported zero known vulnerabilities in the resolved dependency tree. This is a point-in-time result, not a penetration test or a guarantee.
- npm test passed five test groups. The provider contract test substitutes a controlled response at the HTTP boundary and rejects live-mode responses. Other tests check restricted DNS address classes, database parameter binding and isolation, signed webhooks and duplicate/conflict handling, validation and request headers, reconciliation rules and explicit provider credit attribution.
- Browser end-to-end with default PostgreSQL-backed alert polling and separately with Redis/BullMQ. Fresh database, two separate browser sessions, customer and reviewer roles. 1280px desktop and 390px mobile. Create fixture card, freeze, unfreeze, fund, short-pay, download CSV, see alert, review case, receive customer SSE, forecast and remove renewal, issue key, list through SDK, revoke key, deny unauthorized mutation, deduplicate command, reject different command using same key, link an ephemeral test wallet with a signed challenge, reject replay, log out, restart server and verify saved case.
- Public Solana Devnet read via explicitly configured environment HTTPS proxy. One historic finalized transfer of 1 test USDC was parsed. A mismatched 999999 atomic-unit expectation was rejected. This was a third-party public transaction, not a Feex-originated transfer or proof of a funded card.
- Initial failures corrected during development included an authenticated session masking a revoked API key, missing Redis driver, and API rate limits that counted screen refreshes against mutation limits.

## Excluded from pass claims

Firebase project login, actual Vibed sandbox checkout/issuance and external callbacks, customer-wallet transfer signing, live SMTP, production hosting, Cloud Run/Vercel, production wallet refunds, malicious DNS/TLS staging simulation, full accessibility testing, load testing, regulated financial operations and independent security review. See STATUS.md for open implementation work.

## Captured results

### Node tests
~~~text
npm warn Unknown env config "http-proxy". This will stop working in the next major version of npm. See `npm help npmrc` for supported config options.

> feex@0.2.0 test
> node --import tsx --test tests/*.test.ts

✔ Vibed adapter uses sandbox host, idempotent checkout and rejects live responses (222.442001ms)
✔ address policy rejects local, private, reserved, non IPv4 and metadata (3.538446ms)
✔ tenant isolation, SQL parameters and durable webhook ingress (4349.795034ms)
✔ evidence boundaries, amount checks and activation (0.797477ms)
✔ credit correlation requires unique provider and card references (5.404054ms)
ℹ tests 5
ℹ suites 0
ℹ pass 5
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 5437.365518
~~~
~~~text
PASS issue freeze unfreeze quote pay
PASS alert worker
PASS underpayment and journal
PASS reviewer and SSE
[
  { status: 'Short payment', requested: 10000 },
  { status: 'Demo funded', requested: 10000 }
]
PASS renewal forecast and API key revocation
PASS reviewer permissions, operation replay, challenge signature and replay rejection
PASS persisted across restart, desktop and mobile
~~~
~~~text
PASS issue freeze unfreeze quote pay
PASS alert worker
PASS underpayment and journal
PASS reviewer and SSE
[
  { status: 'Short payment', requested: 10000 },
  { status: 'Demo funded', requested: 10000 }
]
PASS renewal forecast and API key revocation
PASS reviewer permissions, operation replay, challenge signature and replay rejection
PASS persisted across restart, desktop and mobile
~~~
~~~text
PASS historical Devnet transfer, wrong amount rejected
~~~
~~~text
npm warn Unknown env config "http-proxy". This will stop working in the next major version of npm. See `npm help npmrc` for supported config options.
found 0 vulnerabilities
~~~
