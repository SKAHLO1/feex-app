# Milestone status

## Sandbox workspace

* **Overview** shows the saved card balance, activation and freeze status, spending from successful negative card entries, upcoming renewals and unresolved cases. Refresh the card separately from its history. Switch history sources to search and export requested Feex payments separately from actual card entries. CSV includes all matching rows returned by the selected source. Cached history carries a warning.
* **Profile** supports a display name, a locally resized 96 px photo, fallback initials, reminder banners, linked Firebase sign-in methods, email verification, session review, remote sign-out and deletion after reauthentication. Password reset starts at sign-in. **Notifications** keeps the 20 latest workspace events and a read position.
* **Wallet** lets a customer link multiple signed Devnet addresses, switch the active sender and unlink addresses. Wait for finality or blockhash expiry before switching. Past verified receipts stay available.
* **Cases** lets scoped reviewers claim and escalate investigations. A reviewer can claim an escalated case. Private notes stay separate from the public resolution for failed and short payments. Resolution moves no funds. Pending completed payments require matching provider records. The signed payment worker rechecks missing credit evidence up to five attempts when awake. Overview offers a manual recheck.
* **Developer** includes a read-only request tester, recent successful key reads and scoped payment webhook status. **Admin** lists scoped accounts after sign-in, account and session counts, payment totals and up to 50 payment events, prioritizing unprocessed events. Suspension revokes Feex sessions and read keys. See [deployment instructions](DEPLOY.md#administrator-access).

These features use the existing database and providers. Hosted verification remains pending. Card numbers stay masked. Spending controls cover freezing and unfreezing. A processed webhook is a delivery state and does not establish funding.

| Area | Implemented | Remaining |
|---|---|---|
| Web and API | Next.js homepage, React workspace, Express, TypeScript, shared responsive controls for the workspace, demo, transfer checker and homepage | Full demo parity and accessibility review |
| Identity | Local test roles, email and optional Google sign-in through Firebase, expiring sessions in PostgreSQL, scoped reviewer claim, wallet ownership challenge | Hosted two-account Google smoke test, production tenant memberships, MFA, production approval roles |
| Database | PGlite or optional PostgreSQL pool with transactions, bound SQL, atomic workspace revisions, activity and alert rows | Prisma schema sketch only. Full Prisma client, migrations, managed DB, row policies and immutable double-entry accounting remain pending |
| Cards | Fixture issuance, freezing, top-ups, underpayment, sandbox request adapter with pending issuance and status refresh, hosted signed test ping | Hosted payment callback and retry verification, delayed activation and account-specific credit references |
| Payments | Passport summaries, evidence timelines, private reviewer notes, filters by case status and credit verdict, demo proposals and simulated closure by a separate role, JSON case summaries, CSV journal, saved Devnet receipts | Hosted independent approval, provider evidence for sandbox credit |
| Renewals | One-time, monthly and yearly schedules, upcoming and past views, forecast, in-app reminders, recurring calendar export | Reminders outside the workspace |
| Notifications | SSE, local DB polling, optional Redis/BullMQ, SMTP adapter | Hosted worker, retry monitoring, verified email, recurring reminders and multitenant recipient settings |
| Developer | Scoped one-hour read key, revocation, SDK list/get, payments reference and copyable PowerShell and cURL examples | SDK write/reconcile methods, full OpenAPI and external pilot |
| QA | Local browser tests and mocked Firebase/Vibed integration, optional account-backed test in tests/sandbox.ts, dependency lock | Hosted end-to-end tests, backup and recovery drills, independent security testing, authorized deployment |

The initial Prisma 6 tree produced advisories. Prisma 8 CLI is development tooling only. The tar dependency is overridden to a patched release. This version uses direct PostgreSQL parameters at runtime. No Prisma client has been generated. The alert job queue is separate from the sandbox inbox. Signed sandbox payment events with a payment ID and Feex client reference trigger an independent provider lookup. Retries use the shared PostgreSQL inbox. Events never authorize transfers. The legacy separate DATABASE_URL inbox is archival only.

The Devnet wallet now creates bounded transfer requests and checks the exact finalized transaction, reference, amount, recipient and linked signer. The desktop and mobile fixture flow, Firebase/Vibed account login and saved case, historical Devnet lookup, standalone web build, API-only startup, and disposable PostgreSQL rollback, concurrency and webhook tests have run locally. A customer-signed 0.10 test USDC transfer finalized on Devnet and its receipt was retrieved after sign-in. A hosted Vibed test ping returned HTTP 200. Hosted payment reconciliation still needs a test with matching provider evidence. See [free-tier limits](FREE-TIER.md).

Provider fields used to correlate an explicit payment ID on both card and ledger rows must be confirmed before accepting any matching integration. There is no claim that those fields are available on every response.

Renewals follow UTC dates. Each recurring service contributes its next occurrence to the forecast. Dates that fall outside a shorter month use the last day of that month and resume the original day when possible. The workspace computes reminders on demand for today through seven days ahead. Removing a series stops future reminders in Feex. Imported calendar events are managed separately in the calendar app.

## Next sandbox milestones

1. **Hosted reliability.** Run the smoke checks against the canonical domains, verify signed sandbox callbacks and retries, and rehearse recovery on an isolated Neon branch within the Free plan limits.
2. **Developer pilot.** Check the read-only examples against the deployed domain. Defer write access until reconciliation, permissions and audit workflows are verified.

The [PRD roadmap](Feex-PRD.md) also lists mobile clients, a Telegram companion, card provisioning and cross-chain funding. These follow the hosted sandbox milestones. Live cards and funds require separate approval and provider readiness.
