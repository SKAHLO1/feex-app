# Milestone status

| Area | Implemented | Remaining |
|---|---|---|
| Web and API | Next.js homepage, React workspace, Express, TypeScript, shared responsive controls for the workspace, demo, transfer checker and homepage | Full demo parity and accessibility review |
| Identity | Local test roles, email and optional Google sign-in through Firebase, expiring sessions in PostgreSQL, scoped reviewer claim, wallet ownership challenge | Hosted two-account Google smoke test, production tenant memberships, MFA, production approval roles |
| Database | PGlite or optional PostgreSQL pool with transactions, bound SQL, atomic workspace revisions, activity and alert rows | Prisma schema sketch only. Full Prisma client, migrations, managed DB, row policies and immutable double-entry accounting remain pending |
| Cards | Fixture issuance, freezing, top-ups, underpayment, sandbox request adapter with pending issuance and status refresh, hosted signed test ping | Hosted payment callback and retry verification, delayed activation and account-specific credit references |
| Payments | Passport summaries, payment evidence timelines, private reviewer notes, demo proposals and simulated closure by a separate role, JSON case summaries, CSV journal, saved Devnet receipts | Case filters, hosted independent approval, provider evidence for sandbox credit |
| Renewals | Upcoming and past views, balance forecast, due-soon reminders while signed in, calendar export with one all-day event per renewal | Recurring schedules and reminders outside the workspace |
| Notifications | SSE, local DB polling, optional Redis/BullMQ, SMTP adapter | Hosted worker, retry monitoring, verified email, recurring reminders and multitenant recipient settings |
| Developer | Scoped one-hour read key, revocation, SDK list/get | SDK write/reconcile methods, full OpenAPI and external pilot |
| QA | Local browser tests and mocked Firebase/Vibed integration, optional account-backed test in tests/sandbox.ts, dependency lock | Hosted end-to-end tests, backup and recovery drills, independent security testing, authorized deployment |

The initial Prisma 6 tree produced advisories. Prisma 8 CLI is development tooling only. The tar dependency is overridden to a patched release. This version uses direct PostgreSQL parameters at runtime. No Prisma client has been generated. The alert job queue is separate from the sandbox inbox. Signed sandbox payment events with a payment ID and Feex client reference trigger an independent provider lookup. Retries use the shared PostgreSQL inbox. Events never authorize transfers. The legacy separate DATABASE_URL inbox is archival only.

The Devnet wallet now creates bounded transfer requests and checks the exact finalized transaction, reference, amount, recipient and linked signer. The desktop and mobile fixture flow, Firebase/Vibed account login and saved case, historical Devnet lookup, standalone web build, API-only startup, and disposable PostgreSQL rollback, concurrency and webhook tests have run locally. A customer-signed 0.10 test USDC transfer finalized on Devnet and its receipt was retrieved after sign-in. A hosted Vibed test ping returned HTTP 200. Hosted payment reconciliation still needs a test with matching provider evidence. See [free-tier limits](FREE-TIER.md).

Provider fields used to correlate an explicit payment ID on both card and ledger rows must be confirmed before accepting any matching integration. There is no claim that those fields are available on every response.

## Next sandbox milestones

1. **Case filters.** Help reviewers find cases by status or evidence outcome. Payment evidence and private notes are available under each Payment Passport. The timeline shows the quote and up to 50 recent logged events. A provider check can show which card-history or ledger reference is missing. Earlier activity may only have the verdict. Reviewers assigned to the customer can read and append notes; customer exports exclude them.
2. **Recurring renewal schedules.** The existing view uses UTC dates and flags renewals due today or within the next seven days. Confirm how monthly dates should roll forward before introducing recurrence. Calendar export is available for reminders outside Feex.
3. **Hosted reliability.** Run the smoke checks against the canonical domains, verify signed sandbox callbacks and retries, and rehearse recovery on an isolated Neon branch within the Free plan limits.
4. **Developer onboarding.** Document the existing read-only API and offer a copyable test request. Defer write access until reconciliation, permissions and audit workflows are verified.

The [PRD roadmap](Feex-PRD.md) also lists mobile clients, a Telegram companion, card provisioning and cross-chain funding. These follow the hosted sandbox milestones. Live cards and funds require separate approval and provider readiness.
