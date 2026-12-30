# Feex — Product Requirements Document

**Version 1.0 | 29 December 2026 | Technical implementation baseline**

**Product** Feex  
**Primary track** Vibed Hackathon — Cards  
**Target** Global crypto users, fintech developers and payment operations teams  
**Development network** Solana Devnet and Vibed Cards API sandbox  
**Design reference** Feex.html, approved white-and-blue revision (Library version 1)  
**Status** Approved concept and interactive frontend prototype. Backend implementation pending.

This document is the source of truth for the coding agent and subsequent product updates. Requirements marked P0 are hackathon deliverables. P1 covers improvements for a production pilot. P2 covers expansion after validation. Each change should preserve the payment and accounting invariants in this PRD.

## 1. Executive summary

Feex provides transparent tracking, verification and recovery workflows for crypto-funded virtual cards. Its signature feature, the Payment Passport, explains the journey from a customer's wallet to a funded usable card. If the amount transferred is incorrect, a provider fails, a card remains inactive or financial records disagree, Feex identifies the discrepancy, prevents accidental duplicate payment attempts and tracks a resolution case.

Feex also gives cardholders useful day-to-day functionality through a virtual card dashboard, upcoming subscription forecasts, payment history and a funding preflight check. A developer SDK makes the same tracking and reconciliation capabilities available to other Vibed-integrated products.

**Product promise:** Track every dollar from wallet to card.

### 1.1 Problem

Blockchain settlement and card issuing occur in separate systems. A finalized USDC transfer does not establish that a virtual card has been credited or activated. Provider processing, underpayment, failed issuance, delayed activation and stale records can complicate customer support. Funds credited back to a platform operator may still represent an outstanding customer obligation.

### 1.2 Differentiation

| Existing category | Feex's differentiated capability |
|---|---|
| Crypto card wallet | Payment lifecycle, independently verifiable evidence and recovery cases |
| Fraud monitoring | Funding integrity and reconciliation before and after a card operation |
| Cross-chain funding | Verified outcome after funds reach the destination |
| General payment processor | Reconciliation tailored to Solana USDC and Vibed virtual card issuance, top-ups and activation |
| Subscription manager | Balance coverage linked to actual payment and card availability |
| Developer integration | Reusable API and SDK for payment exceptions and recovery |

The opportunity is based on documented API behavior and competitive analysis from the earlier research. It is not a claim that Vibed has an exploitable security vulnerability or that reconciliation is unique worldwide.

### 1.3 Goals and non-goals

**Goals**

- G1. Make the current status and next action of a payment understandable within five seconds.
- G2. Independently verify Solana transfers and reconcile provider and card evidence.
- G3. Provide an auditable exception workflow without promising refunds Feex cannot execute.
- G4. Establish recurring use through cards and subscription monitoring.
- G5. Provide an integration SDK suitable for pilot developers.
- G6. Demonstrate real supported sandbox operations and a separately verified Devnet transfer.

**Non-goals for the MVP**

- Custodial wallet, private-key storage, automated signing, bridges, lending, copy trading or speculative token mechanics.
- Real-money settlement on mainnet, production card issuing, direct customer-wallet refunds or guaranteed merchant acceptance.
- Real-time authorization controls unless the issuer provides an authorized pre-authorization mechanism.
- Native mobile apps, multi-issuer support and production-grade automated subscription charging.

## 2. Personas and jobs to be done

| Persona | Job | Evidence of success |
|---|---|---|
| Cardholder | Fund a card, understand a delayed payment, see available balance | Clear passport, next action and transaction history |
| Freelancer/developer | Maintain SaaS renewals and avoid unnecessary top-ups | Forecast and actionable reminders |
| Support operator | Resolve funding exceptions, identify funds and document outcomes | Evidence, case timeline and audit trail |
| Business owner | Track customer obligations and provider balances | Reconciliation report and unresolved amounts |
| Integration developer | Embed payment tracking in another app | Scoped credentials, API and TypeScript SDK |

### 2.1 Roles

- CUSTOMER: access own cards, payments, subscriptions and cases. Start permitted funding requests and request support.
- REVIEWER: access assigned tenant cases, inspect redacted evidence and propose resolutions. Cannot approve own financial resolution.
- APPROVER: authorize an approved resolution path within assigned tenant and limits. Cannot execute arbitrary transfers. Separate actor required for production financial actions.
- TENANT_ADMIN: manage organization membership, policies and scoped API access. Customer data access requires appropriate purpose and role.
- INTEGRATION_CLIENT: scoped service identity tied to one tenant. No access to sensitive card details or OTP endpoints.
- SYSTEM: verified webhook ingestion and background workers; scoped service credentials. No interactive customer impersonation.

Enforce access on every backend resource, including nested IDs and streaming channels. Firebase authentication establishes identity; PostgreSQL membership establishes authorization.

## 3. Confirmed technology stack

| Layer | Framework / service | Responsibility |
|---|---|---|
| Web | Next.js App Router, React, TypeScript | Marketing homepage, customer dashboard, operator dashboard, developer portal |
| Styling | Tailwind CSS and Feex CSS variables | Responsive custom components; retain approved visual identity |
| API | Node.js, Express.js, TypeScript | REST API, provider adapters, webhook ingress, authentication, CORS |
| Identity | Firebase Authentication + Admin SDK | Sign-in and server-side ID token verification |
| Financial data | PostgreSQL + Prisma | Transactional domain records, immutable journals, tenant permissions |
| Chain | @solana/web3.js or supported compatible SDK, SPL Token utilities | Devnet RPC, transaction verification, wallet sign-in/payment preparation |
| Wallet UX | Solana Wallet Adapter | User-owned wallet, explicit approval of signatures |
| Issuer | Vibed Cards API | Sandbox checkout, card operations, balances, events |
| Queue | Redis + BullMQ | Durable jobs, retries, polling, reconciliation, notification delivery |
| Updates | SSE | Server-to-client status updates, reconnect and replay |
| Alerts | Email provider and optional Telegram bot | Opt-in reminders, recovery updates |
| Hosting | Vercel (web), Cloud Run (API), dedicated worker runtime | Separate public API and continuously available queue processing |
| Managed data | Cloud SQL PostgreSQL or equivalent, managed Redis | Durable storage, private connectivity, backup |
| Monitoring | Sentry + structured logs + metrics | Redacted error and availability monitoring |
| Tooling | pnpm workspaces, TypeScript, ESLint, Vitest, Playwright | Shared types, deterministic test harness, CI |

Use a supported, pinned Node LTS release. Pin compatible framework versions in the lockfile at implementation time. Prefer existing packages and avoid adding competing component libraries. Firestore is unnecessary for the financial ledger; Firebase is used for identity. PostgreSQL is authoritative; Redis is disposable queue/cache infrastructure.

## 4. Proposed architecture

```mermaid
flowchart TD
    U[Web app] --> API[Express API]
    SDK[Developer SDK] --> API
    API --> Auth[Firebase Admin]
    API --> PG[(PostgreSQL)]
    API --> V[Vibed adapter]
    V --> VIB[Vibed sandbox]
    VIB --> WH[Signed webhook ingress]
    WH --> PG
    PG --> OUT[Durable outbox relay]
    OUT --> Q[(Redis / BullMQ)]
    Q --> W[Reconciliation worker]
    W --> RPC[Solana Devnet RPC]
    W --> V
    W --> PG
    W --> N[Notifications]
    API --> SSE[SSE status stream]
    SSE --> U
```

### 4.1 Boundaries and data flows

1. Browser authenticates using Firebase and obtains a short-lived ID token. Express verifies it and loads the tenant/user membership. Wallet ownership is verified via a one-time signed challenge.
2. Express validates funding intent and ownership, stores an idempotent operation, and requests an issuer checkout. It records exact returned amounts, destination, expiry and mode.
3. A separate Devnet verification flow prepares a transfer to a controlled test recipient, asks the user's wallet to sign, and verifies the finalized transaction. This produces test-chain evidence only.
4. Provider sandbox operations use test keys and provider-supported simulation endpoints. They produce genuine sandbox provider responses/events without moving USDC.
5. Webhook ingress verifies the signature, writes a minimal event record and durable outbox entry in one transaction. Acknowledge after persistence.
6. Worker consumes jobs, fetches authoritative provider/chain/card states, correlates evidence and updates projections, journals and recovery cases transactionally.
7. SSE delivers authorized status changes to the UI. A fresh GET snapshot restores state after reconnect or missing events.
8. Reviewer opens an exception, documents evidence and proposes an allowed action. The case cannot be marked resolved while a customer obligation remains unsettled.

### 4.2 Environment and evidence separation (mandatory)

| Mode | Chain evidence | Card evidence | Financial effect |
|---|---|---|---|
| DEMO_FIXTURE | Explicit scenario fixture | Fixture | None |
| DEVNET_CHAIN | Actual finalized Devnet RPC result | Not applicable | Test tokens only |
| VIBED_SANDBOX | Not applicable; payment simulated by issuer | Actual sandbox API/events | None |
| MAINNET_LIVE (disabled until production gate) | Actual finalized mainnet USDC proof | Live provider evidence | Real funds |

Devnet USDC mint: `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`. Mainnet USDC mint: `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` (reference only). Configure network, mint, RPC, provider credentials, database and Redis prefixes per environment. Never send Devnet USDC to a live checkout address. Do not combine a finalized Devnet transfer and a sandbox callback into proof of actual card settlement. A linked demo may display both experiments with independent labels. Confirm organizer acceptance of a Devnet mint and any token requirement separately; the application alone does not prove eligibility.

### 4.3 Repository structure

```text
feex/
  apps/
    web/                 # Next.js routes, UI, Firebase client
    api/                 # Express REST controllers, middleware, SSE
    worker/              # BullMQ workers, scheduler, outbox relay
  packages/
    domain/              # Money, states, events, reconciliation rules
    contracts/           # Zod schemas, DTOs, generated OpenAPI
    database/            # Prisma schema, migrations, repositories
    vibed/               # Provider client, error mapping, sandbox helpers
    solana/              # Wallet challenges, RPC, transfer verifier
    sdk/                 # Customer/tenant integration SDK
    ui/                  # Shared components and design tokens
    config/              # Typed env validation, feature flags
  infrastructure/        # Dockerfiles, compose, CI, deployment manifests
  docs/                  # PRD, API, ADRs, threat model, runbooks
  tests/                 # Fixture, contract, integration and E2E suites
```

Use modular service boundaries within this monorepo. No need for independent microservices beyond web/API/worker. Keep all external adapters behind interfaces. Business rules live in domain services, not React or provider controllers.

## 5. Feature requirements and acceptance criteria

| ID | Feature | Priority | Acceptance criteria |
|---|---|---|---|
| FR-01 | Homepage | P0 | Approved Feex design, first skyline image faded behind headline, second coin photo blended into white footer. Navigation to payments, cards, recovery, how-it-works and Devnet lookup. Demo and real evidence labeled. |
| FR-02 | Auth and workspace | P0 | Sign-in/out, verified Firebase token, user membership, isolated data, wallet ownership challenge with expiration and single-use nonce. |
| FR-03 | Virtual card | P0 | Issue real sandbox card, show masked last four digits, balance, activation, card transactions, freeze/unfreeze with confirmation. Display provider result and errors. |
| FR-04 | Pricing and preflight | P0 | Fetch current provider pricing, card type rules, exact checkout amount, mint/network, expiry, wallet balance and SOL fees when preparing chain transfer. Warn about unresolved payment attempts. |
| FR-05 | Funding checkout | P0 | Create user-specific issuer sandbox checkout, persist exact quote, return provider checkout reference, support safe retry with same idempotency key; simulate payment through documented endpoint. |
| FR-06 | Payment Passport | P0 | Timeline of transfer evidence, provider receipt, card funding and activation. Shows amount, fee, requested vs received, timestamps, source, freshness and next action. |
| FR-07 | Solana verifier | P0 | Independently check actual finalized Devnet USDC transaction signature, match configured mint, exact destination, amount and reference; distinguish failed, missing, mismatched and unverifiable transfers. |
| FR-08 | Three-way reconciliation | P0 | Match chain, provider payment/ledger and card data within a mode; report missing or conflicting evidence. Unmatched records produce review cases; no fabricated chain confirmations for sandbox. |
| FR-09 | Recovery case | P0 | Create once per logical incident, classify exception, record customer claim, provider evidence, operator notes and permitted resolution. Show unresolved amount and refund status separately. |
| FR-10 | Safe retry | P0 | Repeat API calls/job deliveries do not create duplicate operations, duplicate top-ups, refunds or journals. Ambiguous upstream outcome reconciled before further mutations. |
| FR-11 | Real-time status | P0 | SSE shows status changes without refreshing, handles reconnect, errors and stale data. Snapshot endpoint remains available. |
| FR-12 | Subscription Watch | P0 | Manual recurring payment schedule and balance coverage forecast, upcoming renewals, reminders, editable amount/date/cadence. Calendar export. |
| FR-13 | Operations dashboard | P0 | Filter open and unresolved cases, provider delays, evidence gaps and mismatches; search payment ID; inspect case detail and export redacted evidence. |
| FR-14 | Developer portal + SDK | P0 | Scoped sandbox credentials, sample integration, typed payment/create/status/reconcile/case methods, API reference and error examples. |
| FR-15 | Notifications | P0 | In-app status notification and one configured email channel; opt-in reminders, deduplication, retry, no secrets in messages. |
| FR-16 | Audit and reporting | P0 | Immutable journal, case audit, provider ledger snapshot, reconciliation CSV with stable IDs/currency/mode/amount/freshness. |
| FR-17 | Card reveal / OTP / wallet provisioning | P1 | Authorized cardholder-only, step-up auth, ephemeral provider-hosted links where supported, no raw sensitive values in logs, analytics or persisted application records. |
| FR-18 | Subscription discovery | P1 | Suggest recurrence from genuine transaction history; user confirms estimates. Price changes and duplicates are reviewable. No deterministic promise of renewal success. |
| FR-19 | Controlled recovery execution | P1 | Provider-approved retry/re-credit or separately authorized repayment, reconciliation against verified funds and dual approval. Disable by default until provider and legal/operational prerequisites are met. |
| FR-20 | Telegram companion | P1 | Opt-in notifications and deep links to authenticated Feex pages; never display full card data or codes. |
| FR-21 | Production token utility | P2 | Confirm organizer rules; optional fee/service credits subject to suitability, disclosure and legal review. No rewards needed for core payments. |
| FR-22 | Cross-chain funding | P2 | Compare actual quotes and independently verify final settlement; do not advertise a route without provider support. |
| FR-23 | Flutter app and multi-issuer | P2 | Reuse API contract, mature reconciliation paths and provider capability checks; mobile clients never hold server credentials. |

## 6. UI and interaction specification

Use the uploaded Feex.html as visual reference. It is a standalone prototype containing example data and local demo behavior, not a backend implementation. Port its layouts into shared React components. Never migrate the hardcoded balances, fabricated example states or simulated local storage payments into production views. A distinct, clearly marked demo route can retain deterministic fixtures.

| Route | Page / dominant task | Main interaction |
|---|---|---|
| / | Homepage | Open demo or check a transfer |
| /auth/sign-in | Sign-in | Firebase sign-in |
| /app/payments | Payments | Review action-required rows and recent activity |
| /app/payments/[id] | Payment Passport | Inspect evidence, open associated case |
| /app/cards | Virtual card | View actual balance and card readiness |
| /app/cards/[id]/fund | Funding | Preview fee/amount and create checkout |
| /app/cards/[id]/transactions/[id] | Transaction | Review provider status and timestamp |
| /app/subscriptions | Subscription Watch | Manage upcoming charges, export renewal dates |
| /app/recovery | My recovery cases | Track case status |
| /app/recovery/[id] | Recovery detail | Review funds and next action |
| /check | Devnet transfer lookup | Inspect a public signature; no tenant data exposure |
| /app/settings | Account / alerts | Change notification preferences, linked wallets |
| /ops/cases | Operator queue | Filter and prioritize |
| /ops/cases/[id] | Operator case | Inspect evidence and propose resolution |
| /ops/reconciliation | Reconciliation | Review mismatches and export reports |
| /developers | SDK overview and docs | Copy integration examples |
| /app/developers | Developer console | Manage scoped keys and sandbox status |
| /demo | Guided scenarios | Run isolated, explicitly labeled examples |

### 6.1 Design constraints

- White backgrounds throughout homepage, including footer. Deep navy text, cobalt #194FD1 primary color, blue headings and restrained warm warning accents. Use skyline photo as a faded hero background and coin image as the light footer illustration. Preserve their aspect ratios and readable text contrast. Keep dark card art limited to the virtual card itself.
- Preserve A payments list/detail structure, B focused recovery passport and C virtual card + subscription layout from the approved combined prototype.
- Use a consistent page shell, concise action-specific labels, row links, tables, evidence timelines and flat sections; avoid unnecessary panels, badges and charts.
- Bring the most urgent payment exception above recent activity. Desktop context detail becomes a dedicated linked screen on mobile. One filled primary action per view where possible.
- WCAG 2.2 AA target, visible keyboard focus, semantic labels, accessible dialogs, status announcements, non-color status cues and appropriate tap targets.
- Responsive checks at 1440, 1280, 1024, 768 and 390 px; no horizontal page overflow. Allow explicit table scrolling where necessary. Preserve filter/search/page state in URL.
- Loading: layout-shaped skeleton, no empty flash. Error: plain reason and safe retry. Empty: relevant next action. Stale: timestamp and refresh. Pending: actionable guidance, no misleading success indicators.
- Audit every page with identical sample data and capture before/after images when modifying existing screens. Test contrast, keyboard and responsive interactions before acceptance.

## 7. Payment lifecycle, verification and reconciliation

### 7.1 Separate state dimensions

Do not overload a single provider status as Feex's payment truth.

| Dimension | Values |
|---|---|
| Intent | CREATED, CHECKOUT_READY, EXPIRED, CANCELLED |
| Chain | NOT_APPLICABLE, UNOBSERVED, CONFIRMED, FINALIZED, FAILED, MISMATCH, UNVERIFIABLE |
| Provider payment | NOT_APPLICABLE, WAITING, PAID, PROCESSING, COMPLETED, UNDERPAID, FAILED, EXPIRED, UNKNOWN |
| Card fulfillment | NOT_APPLICABLE, NOT_STARTED, ISSUING, FUNDING, FUNDED, ACTIVATING, READY, FAILED, FROZEN, UNKNOWN |
| Reconciliation | PENDING, MATCHED, EXCEPTION, STALE |
| Recovery | NONE, OPEN, INVESTIGATING, ACTION_REQUIRED, APPROVAL_PENDING, RESOLUTION_PENDING, RESOLVED, CLOSED_NO_FUNDS |

The customer sees a derived summary such as Awaiting transfer, Payment received, Funding card, Card activating, Ready to spend, Needs review or Unavailable. Display evidence for each dimension. A normal successful top-up does not require a new card activation unless the issuer says so. FROZEN is a card status which does not erase previously settled funding.

```mermaid
flowchart TD
    A[Checkout ready] --> P[Provider received]
    P --> C{Amount matched?}
    C -->|No| X[Open recovery case]
    C -->|Yes| F[Card funding]
    F --> S{Provider confirms credit?}
    S -->|No or failure| X
    S -->|Yes| R{Activation required?}
    R -->|Yes| V[Poll readiness]
    R -->|No| M[Reconcile evidence]
    V -->|Ready| M
    V -->|Failure| X
    M -->|Disagreement| X
    M -->|Complete| D[Show funded or ready]
```

This chart models the provider flow; separate chain proof is required for any live on-chain settlement claim. Timeouts trigger investigation, not an inferred failure or refund. Late events may correct a projection with recorded evidence; closed cases are reopened for new discrepancies.

### 7.2 Devnet verification algorithm

1. Create a chain intent using configured devnet mint, expected exact USDC amount in base units, approved controlled recipient token account, expiry and unique reference. Validate wallets, network/cluster and account owner. Use a reference or unique destination and controlled correlation to bind the transfer to one intent.
2. Use the wallet adapter to prepare SPL TransferChecked (6 decimal USDC), request explicit signature and send only to Devnet. Check SOL fees and token balance. Never ask for seed phrases or private keys.
3. Fetch the signature from trusted Devnet RPC using finalized commitment, parsed encoding and supported transaction version. Verify successful execution and transaction details; handle nulls, unsupported versions, RPC errors and out-of-order indexing.
4. Parse supported token instructions, including relevant inner instructions and account keys when versioned transactions load additional addresses. Confirm correct token program, mint, recipient token account and intended recipient owner, and amount received. Use pre/post token balances with mint and ownership evidence to cross-check actual destination delta. Require unambiguous intent reference and source owner; unsupported/ambiguous multi-transfer patterns require manual review.
5. Persist verified signature, slot, program, instruction index, observed mint, raw amount, destination and evidence timestamp. Enforce unique attribution of a transfer instruction to at most one payment. A successful signature alone is insufficient.
6. Devnet lookup by arbitrary public signature only reports public transaction facts and limitations. It cannot claim credit to a card or identity of a customer. Apply validation, rate limits and caching; provide explorer link.
7. For production only, repeat checks on mainnet with mainnet mint and provider-generated checkout recipient. Confirm provider supports the intended correlation. If provider cannot expose precise ledger attribution, retain the exception for review.

### 7.3 Three-way reconciliation rules

A match requires exact documented facts and adequate freshness for the selected mode. Compare provider payment, relevant operator balance entries, and attributable card credit evidence. Match by explicit provider IDs, card IDs, client reference and supported transaction/reference IDs; amount/timestamp alone is insufficient for automatic matching. In sandbox, evaluate provider + card evidence and mark chain not applicable. In Devnet chain mode evaluate only chain proof. In future live mode require all three systems.

| Condition | Outcome | Next action |
|---|---|---|
| Expected evidence complete | MATCHED | Mark appropriate fulfillment state |
| Received less than required | UNDERPAYMENT | Explain deficit, open case, do not instruct blind second transfer |
| Received more than expected | AMOUNT_MISMATCH | Record discrepancy; confirm provider policy before resolution |
| Provider reports failed after receipt | FUNDING_FAILURE | Identify operator balance return; create customer obligation record |
| Card marked issued but not ready | ACTIVATION_PENDING | Poll within configured provider window and show guidance |
| Processing exceeds configured SLA | DELAYED_PROCESSING | Case/alert; keep checking, no duplicate mutation |
| Expired and no receipt | EXPIRED_UNPAID | Permit new quote only after confirming no funds arrived |
| Transfer after expiry / no matching payment | UNMATCHED_DEPOSIT | Verify arrival and escalate; do not assume reclaimability |
| Card transaction history stale | STALE_EVIDENCE | Label as-of time; refresh; avoid definitive settlement verdict |
| Provider record conflicts with card outcome | RECONCILIATION_MISMATCH | Review evidence and halt dependent financial actions |
| Duplicate transfer/event | DUPLICATE_EVIDENCE | Deduplicate; investigate genuinely distinct transfers |

### 7.4 Accounting invariants

- Store monetary values as integer minor/atomic units with currency and scale (USDC = 6; USD = 2). Use BigInt/decimal at API and persistence boundaries, encoded as strings; no JavaScript floating point for money.
- Use immutable balanced journal entries grouped by transaction; debit sum equals credit sum **within each currency and mode**. Never sum USD and USDC or treat Devnet/sandbox as assets. Multi-currency exchange uses separately balanced currency legs and explicit valuation metadata.
- Maintain subledger accounts for operator provider balance, customer payable, pending fulfillment, fee revenue/expense and settlement references with clear ownership. Provider balance is pooled; customer liability is separate. Card balances are issuer-provided observations, not Feex-controlled bank accounts.
- Illustration in a USD-normalized provider ledger (for 1:1 accounting only when provider actually records that conversion). Provider confirms an underpayment credit of $102.50: debit provider-balance asset $102.50; credit customer payable $102.50. Record actual USDC movement separately in USDC evidence; no automatic cross-currency assumptions. No fee revenue for this case. Reversal or customer payout requires a verified later event and matching journal transaction.
- For a $100 intended card credit plus $3 documented provider fee, the final quote is $103 only if the provider's current exact pricing confirms that amount. Account for the actual credit, provider fee and any Feex fee without double-counting. Don't book fees until earned under the approved policy.
- Each journal event has deterministic unique source key, tenant, mode and associated case/payment. Corrections create compensating entries; never edit posted journals. Use database transactions and constraints, periodic balance checks, and reconciliation exceptions for unknowns. Accounting mapping review is required before mainnet operations.

## 8. Provider integration specification

Base API: `https://vibed.cards/api/v1`. Verify the current OpenAPI spec, authentication header and request fields before coding. API key is server-only. Read keys from secret manager; provider sandbox keys begin with the documented test prefix. Keep a capability matrix and reject unsupported capabilities.

| Provider method | Feex purpose |
|---|---|
| GET /pricing | Current fees and card product constraints |
| POST /payments | Customer-funded checkout for card issue or top-up |
| GET /payments/{id}, GET /payments | Refresh payment evidence |
| POST /cards | Direct sandbox issuance for controlled test flow |
| GET /cards, GET /cards/{id} | Ownership mapping, status, balance and activation |
| POST /cards/{id}/topup | Explicit provider-balance-funded operation, only with appropriate authorization; controlled sandbox tests |
| GET /cards/{id}/transactions | Credit, purchase, decline, refund and freshness evidence |
| POST /cards/{id}/freeze, /unfreeze | User-authorized freeze/unfreeze |
| GET /balance, GET /ledger | Provider balance evidence and reconciliation |
| GET /cards/{id}/codes, POST /cards/{id}/wallet-code, GET /cards/{id}?reveal=true | P1 restricted reveal/provisioning capability |
| POST /sandbox/payments/{id}/pay | Supported simulated checkout |
| POST /sandbox/cards/{id}/activate | Supported activation test |
| POST /sandbox/cards/{id}/transactions | Supported purchase/decline test |
| POST /sandbox/reset | Isolated test workspace only, never reset shared production/demo data |

Prefer checkout-funded creation and loading to avoid a need for Feex prepayment by default. Select standard virtual card as initial flow; online card type support can follow based on pricing and constraints. Validate phone requirements for standard issuance and minimize storage. Do not hardcode 3% pricing or minimums outside test fixtures. Persist the actual quote. Activation can lag provider issuance; refresh card status at the provider-recommended interval. Handle provider 402, 409, 429, 5xx and retry-after with user-readable states. Get actual provider status before retrying if response was lost. Stable idempotency on every POST. Do not pass unknown provider responses through to clients.

### 8.1 Webhooks and durable job delivery

- Configure separate sandbox/live endpoints and secrets. Mount Express raw-body middleware on webhook route before JSON parsers. Cap payload size.
- Validate HMAC-SHA256 of raw bytes using timing-safe comparison after verifying decoded length and hex syntax. Reject invalid events. Validate schema, expected mode, known provider account and resource mapping; quarantine unknown event types. Never trust a client-supplied event.
- Store redacted event ID/hash and minimum evidence, uniquely by provider/account/mode/event ID. Sensitive OTP or card details are stripped before storage and logging; authorized reveal retrieval is separate. Duplicate event with same hash returns 2xx; altered body for existing ID raises an alert. Confirm provider retry policy.
- Persist normalized inbox/outbox transaction before acknowledging. Worker processes by payment ID with lock/optimistic version, fetches latest authoritative state, and writes evidence/projection/journal in one transaction. Do not assume webhooks arrive in sequence. Outbox relay enqueues durable idempotent jobs; periodic sweeper finds undelivered items.
- Supported events: card.issued/failed, card.transaction, card.otp (restricted handling), topup.completed/failed, balance.low, payment.completed/failed/expired/underpaid and test.ping. Handle unknown event safely.
- Poll for activation and reconcile processing payments even when no webhook arrives. Use bounded retry with exponential backoff/jitter, respect rate limits, dead-letter queue and alerts. Polling intervals and stale thresholds configurable against current provider behavior.
- Run an anti-entropy scheduled reconciliation: open payments frequently, recent records periodically, full accounting review daily. Provider ledger pagination/window is limited; checkpoint imports, detect gaps and do not assume missing historical entries mean no activity.

## 9. Data model (Prisma/PostgreSQL)

All business tables have appropriate mode, tenant scope and UTC timestamps. Use UUID/ULID internal identifiers, explicit provider identifiers and compound unique constraints; never expose provider account keys. Enable migration checks and backup. Consider Postgres RLS as a defense layer against tenant isolation errors, in addition to application checks.

| Entity | Core attributes / relationships |
|---|---|
| User | id, firebaseUid unique, email, status |
| Tenant / Membership | id, userId, role, tenantId, unique membership |
| Wallet / WalletChallenge | chain, address, verifiedAt, purpose, nonceHash, expiresAt, consumedAt |
| Card | tenantId, userId, mode, providerCardId, last4, type, status, activationPending, balanceMinor, asOf |
| PaymentIntent | tenantId, userId, mode, cardId nullable, purpose, requestedUsdMinor, expectedUsdcAtomic, providerFee, fee, quoteRef, destination, mint, expiresAt, status dimensions, version |
| ProviderPayment | intentId, providerAccount, providerPaymentId, rawStatus, receivedUsdcAtomic, confirmedAt, lastCheckedAt |
| TransferEvidence | intentId, chain, signature, slot, instructionIndex, tokenProgram, mint, source, destination, amountAtomic, verifiedAt, evidenceHash |
| CardTransaction | scoped providerTransactionId, cardId, type, amountMinor, currency, providerStatus, occurredAt, asOf |
| ProviderLedgerEntry | provider account/mode, providerEntryId, clientRef, cardId, amountMinor, balanceAfter, importedAt |
| Evidence | paymentId, source, sourceId, observedState, timestamp, safePayload, digest |
| ReconciliationRun / Finding | paymentId, observed dimensions, mismatchType, amount, evidenceRefs, outcome |
| RecoveryCase | paymentId, incidentType, assignee, status, unresolved amount/currency, dueAt, version |
| ResolutionAction | caseId, proposerId, approverId, kind, evidenceId, authorizedAmount, status, providerOperationId |
| Journal / Posting | sourceKey unique per tenant/mode, account, currency, scale, debit/credit, amount, evidence ref |
| Subscription | userId, cardId, merchant, amountMinor, currency, dueAt, cadence, source, confidence, status |
| Notification / Preference | recipient, channel, template, status, dedupKey, schedule |
| EventInbox / Outbox | provider event ID/hash, normalized payload, dispatch status, attempts, lastError |
| IdempotencyRecord | tenant/actor/endpoint/key unique, request hash, operation id, stored safe result, status |
| ApiCredential | tenantId, keyPrefix, keyHash, scopes, mode, expiresAt, revokedAt |
| AuditLog | actorId, action, resourceType/id, before/after redacted fields, correlationId, createdAt |

Important constraints: unique provider payment and card IDs per account/mode; unique transfer attribution per cluster/signature/instruction index; one active case per logical incident; immutable journal and audit records; indexed tenant/user/date, provider IDs, status and job due time; versioned updates for state transitions. Encrypt or tokenize necessary sensitive PII, use private network access and short retention. Avoid storing full PAN, CVV, verification codes, private keys and ephemeral provider links. Restrict evidence payloads to allowlisted fields.

## 10. Feex REST API and SDK

Use prefix `/api/v1`, JSON DTOs validated with shared Zod schemas and OpenAPI. Server-generated correlation ID returned on every response. Errors have stable code, user-readable message and requestId; no internal stack traces. Monetary values encoded as strings. Cursor pagination and bounded filters. API scopes: payments:read/write, cards:read/write, cases:read/write, subscriptions:read/write, reconciliation:read, ops:review/approve; all scoped to tenant and user as appropriate.

| Method and route | Function |
|---|---|
| GET /me | Authenticated identity, workspace and capabilities |
| POST /wallets/challenge, POST /wallets/verify | Wallet ownership |
| GET /pricing | Current issuer fee display |
| GET /cards, POST /cards | List / create authorized sandbox card |
| GET /cards/:id, GET /cards/:id/transactions | Card detail and freshness |
| POST /cards/:id/freeze, POST /cards/:id/unfreeze | Authorized card actions |
| POST /payments/preflight | Validate request; calculate indicative quote and warnings |
| POST /payments | Create provider checkout or separate explicit Devnet intent |
| GET /payments, GET /payments/:id | List / Payment Passport |
| POST /payments/:id/verify-transfer | Submit signature for scoped chain verification |
| POST /payments/:id/reconcile | Queue authorized idempotent reconcile |
| GET /payments/:id/evidence | Redacted authorized evidence |
| GET /payments/:id/events | Authenticated SSE |
| GET /cases, POST /cases, GET /cases/:id | My cases / support request |
| GET /ops/cases, GET /ops/cases/:id | Operator queue and evidence |
| POST /ops/cases/:id/actions | Propose resolution |
| POST /ops/actions/:id/approve | Independent approval where enabled |
| GET /ops/reconciliation, GET /ops/reconciliation/export | Report / sanitized CSV |
| GET /subscriptions, POST /subscriptions, PATCH /subscriptions/:id, DELETE /subscriptions/:id | CRUD manual renewal schedule |
| GET /subscriptions/forecast, GET /subscriptions/calendar | Coverage estimate and ICS export |
| GET /notifications, PATCH /preferences | Alerts |
| POST /webhooks/vibed/sandbox | Server-to-server raw signed ingress |
| POST /sandbox/payments/:id/simulate | Gated authenticated sandbox payment trigger |
| POST /devnet/lookup | Public tx lookup with validation and throttling |
| POST /developer/keys, GET /developer/keys, DELETE /developer/keys/:id | Issue once, list masked, revoke |
| GET /health/live, GET /health/ready | Runtime checks |

### Example API contract

```json
{
  "mode": "VIBED_SANDBOX",
  "purpose": "TOP_UP",
  "cardId": "internal-card-id",
  "amountUsdMinor": "10000"
}
```

POST /payments requires `Idempotency-Key` and authenticated identity. Example illustrative response shape:

```json
{
  "id": "internal-payment-id",
  "mode": "VIBED_SANDBOX",
  "amountUsdMinor": "10000",
  "quotedUsdcAtomic": "103000000",
  "providerStatus": "WAITING",
  "chainStatus": "NOT_APPLICABLE",
  "fulfillmentStatus": "NOT_STARTED",
  "reconciliationStatus": "PENDING",
  "nextAction": "SIMULATE_CHECKOUT",
  "version": 1
}
```

Quote is illustrative; use exact authoritative returned amount and expiry. Checkout link only if appropriate to mode and authenticated cardholder. API status is derived from actual mode and persistence, never optimistic success. Return 409 for idempotency-key body mismatch or blocked duplicate active intent. Errors: 400 validation, 401 authentication, 403 scope, 404 inaccessible resource, 409 state conflict, 422 unsupported mode/action, 429 rate limit, 503 upstream unavailable. Prevent cross-tenant object leakage.

### 10.1 SSE

Use fetch-based SSE client with Firebase bearer token and parser; avoid secrets in query strings. Use heartbeat comments, sequence IDs and last-event-id replay from durable event projection. On auth expiry reconnect with refreshed token and reauthorize. Keep stream bounded by Cloud Run request timeout, backoff and reconnect. Disable buffering where supported. Each client sees only its own/tenant-authorized resources. Fallback to polling current resource if stream is unavailable.

### 10.2 TypeScript SDK

```ts
import { Feex } from "@feex/sdk";

const feex = new Feex({
  apiKey: process.env.FEEX_SANDBOX_KEY!,
  baseUrl: process.env.FEEX_API_URL!,
  mode: "VIBED_SANDBOX",
});

const intent = await feex.payments.create({
  cardId: "internal-card-id",
  purpose: "TOP_UP",
  amountUsdMinor: "10000",
}, { idempotencyKey: "order-2026-001" });

const passport = await feex.payments.get(intent.id);
await feex.payments.reconcile(intent.id);
```

Proposed SDK methods: payments.create/get/list/reconcile, cards.list/get, cases.get/list and typed status subscription. Server-side only for API keys; browser key exposure forbidden. Provide README, recorded fixture examples, explicit sandbox examples, typed error classes, retry guidance, API version compatibility and sample Express integration. SDK uses Feex API, not direct secret-bearing Vibed calls from frontend. Publish locally or in repository during hackathon; only publish public package with authorization.

## 11. Security, privacy and reliability requirements

| Threat / failure | Mandatory countermeasure |
|---|---|
| Forged webhooks | Raw HMAC verification, separate secrets, allowlisted schema and persisted deduplication |
| Replay / double funding | Request hashes, unique operation keys, database locking and stable provider idempotency |
| BOLA / IDOR | Verified Firebase token + tenant and resource ownership checks on every endpoint |
| Wallet impersonation | Domain/purpose/cluster-bound nonce challenge, expiration, single use |
| Wrong token, destination or chain | Mint, token program, actual received amount, account/owner and reference verification |
| RPC manipulated/unavailable | Trusted RPC, finalized status, explicit uncertainty; independent endpoint check for production discrepancies |
| Secret exposure | Secret Manager, rotation, redaction, no client-side secrets, no PAN/CVV/OTP persistence |
| Cardholder PII | Minimize collection, encrypt necessary phone/identity fields, bounded retention, restricted access, privacy policy |
| Unauthorized repayment | Verified claim, explicit funding source, dual approval and execution only under approved provider policy |
| Insufficient issuer liquidity | Balance monitoring, documented escalation, no fictional credit |
| Abuse / resource exhaustion | Express rate limiting with Redis, payload limits, queue concurrency, RPC limits, per-tenant quotas |
| XSS / CSRF / CORS | CSP, output escaping, origin-specific CORS allowlist; bearer auth, CSRF controls if cookies used, no wildcard with credentials |
| Error leakage | Structured public error codes, safe logging, redacted Sentry events |
| Data loss | Automated DB backups, point-in-time recovery for production, restore drill, migration and rollback plans |

Do not treat provider marketing claims about KYC as permission to bypass identity, sanctions, issuer or jurisdictional restrictions. Mainnet requires independent compliance/PCI scope review, provider terms and supported territories, operational refund policy, business ownership of funds and incident processes. No custody or automated financial execution until authorized and documented.

### Target nonfunctional requirements

These are engineering targets to measure in a deployed test environment, not achieved SLA claims.

- API p95 500 ms for database reads under expected pilot load; provider and RPC calls asynchronous where appropriate.
- Webhook acknowledgement p95 < 1 second after signature and persistence under pilot load.
- Status visible within 5 seconds of ingestion for a healthy worker/SSE path; external provider confirmation times excluded. Recheck lag shown in UI.
- 100% of controlled duplicate tests create one business operation and one journal transaction per source event.
- 100% of cross-tenant authorization tests denied. All known sensitive data fields redacted.
- All journal transactions balanced by currency/mode. Stale/missing evidence is surfaced.
- Reachable desktop/mobile, WCAG AA contrast and keyboard workflows. Public homepage LCP target <= 2.5 seconds under representative mobile conditions; optimize images, fonts, hydration.
- Production pilot targets: 99.9% service availability, RPO <= 15 minutes and RTO <= 4 hours, subject to measured infrastructure capabilities and cost.

## 12. Implementation plan

The hackathon site lists applications closing December 31 and building/submission/voting ending January 7 (verify before submission). The schedule below is an aggressive nine-day sequence from 29 December; if access or calendar slips, preserve the order and acceptance gates. Timebox the MVP as a solo build. Prioritize a complete payment demonstration over optional functionality.

| Workstream / suggested date | Implement | Exit gate |
|---|---|---|
| Day 1 — Dec 29 | Initialize workspace, architecture records, env schemas, Docker Compose Postgres/Redis, Prisma migrations; confirm test key access, provider capability matrix, token rules | CI typecheck/lint/build; health endpoints, test-key smoke call |
| Day 2 — Dec 30 | Port approved homepage and shell into Next.js; Firebase/authz, wallet challenge, DB repositories, routing and shared UI | Auth + cross-tenant denial tests; desktop/mobile layouts |
| Day 3 — Dec 31 | Vibed adapter, pricing, sandbox checkout, issuance/top-up activation, freeze/unfreeze; stable operation IDs | Real sandbox successful card/checkout/activation captured |
| Day 4 — Jan 1 | Devnet verifier, chain intents and public lookup, separate mode displays; payment state projections | Actual Devnet transfer proof and wrong mint/address/amount tests |
| Day 5 — Jan 2 | Webhook HMAC/inbox/outbox, BullMQ worker, retries, poller, reconciliation/journal | Duplicate/out-of-order events safe; journal invariants |
| Day 6 — Jan 3 | Payment Passport, SSE, case classification, recovery and operator screens; evidence download | Happy path and underpayment/failed case demo; unsupported states labeled fixtures |
| Day 7 — Jan 4 | Manual Subscription Watch, reminders, forecast, SDK and developer docs | Calendar/forecast test; SDK calls sandbox from sample server |
| Day 8 — Jan 5 | Hosted staging deployment (if authorized), pilot onboarding, metrics and error screens | Public test-mode product, no live keys, logs sanitized |
| Day 9 — Jan 6–7 | Security and E2E regression, responsive review, video walkthrough, submission evidence and README | Acceptance checklist, known limitations and real usage evidence |

Critical path: access -> auth/DB -> issuer checkout -> inbox/worker -> reconciliation -> Payment Passport -> recovery -> end-to-end deployment. If time is short, rank cut order: advanced notifications, calendar export, SDK publishing (keep SDK sample), additional dashboard filters, optional freeze UI. Keep mode labels, proof, idempotency, recovery and authorization.

### 12.1 Engineering workflow

- Feature branches, short commits, pull request checks and review. No uncontrolled dependency installation.
- Shared contracts first; typed client and tests generated or maintained in sync.
- Seed reproducible fake examples under explicit DEMO_FIXTURE mode only. Record real sandbox responses with sensitive fields removed in isolated test fixtures.
- Run local environment with Docker Compose for DB/Redis, Firebase emulator or separate development Firebase project, sandbox key and Devnet RPC.
- Build web app incrementally against the actual API; do not substitute localStorage for the financial backend. Demo route clearly separate.
- Keep README with bootstrap commands, architecture decisions, required environment values and test scenario steps.

### 12.2 Environment template (names only)

```dotenv
NODE_ENV=development
FEEX_MODE=VIBED_SANDBOX
DATABASE_URL=
REDIS_URL=
FIREBASE_PROJECT_ID=
GOOGLE_APPLICATION_CREDENTIALS=
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_API_BASE_URL=
CORS_ALLOWED_ORIGINS=
VIBED_BASE_URL=https://vibed.cards/api/v1
VIBED_API_KEY=
VIBED_WEBHOOK_SECRET=
SOLANA_DEVNET_RPC_URL=https://api.devnet.solana.com
SOLANA_DEVNET_USDC_MINT=4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU
DEVNET_TEST_RECIPIENT=
EMAIL_PROVIDER_API_KEY=
SENTRY_DSN=
FEEX_LIVE_ENABLED=false
```

Use workload identity/service account credentials in hosted environments. Firebase public client settings are distinct from server secrets. Validate mode, test-key prefix and devnet RPC configuration at startup. Never place keys in NEXT_PUBLIC_ variables except intended Firebase public configuration. Deployment requires authorized accounts and credentials; no production infrastructure changes as part of design work.

## 13. Deployment plan

- Vercel web frontend: Next.js staging project, public API URL and Firebase client config. No Vibed or database credentials.
- Cloud Run Express service: TLS, environment-specific secrets, public ingress for web API/authenticated endpoints and signed webhook route, service account for private database/Redis access, explicit CORS. Configure request timeout/stream reconnect for SSE.
- Worker: use a dedicated continuously available managed worker runtime, such as Cloud Run worker pool where available, or Cloud Run instance-based CPU allocation with minimum instances and an appropriate health endpoint. BullMQ polling must continue outside requests. A zero-instance request-only API must not act as the sole worker.
- PostgreSQL with backup and migration job, Redis with suitable persistence/eviction settings and secure connection. Bounded pool connections across autoscaling instances. Queue is recoverable from database outbox.
- Separate staging from production and isolate sandbox test fixtures. Use CI to deploy staging only when authorized; environment protection for live. Run migrations in a controlled one-off step. Rollbacks preserve schema compatibility and inbox/journal data.
- Metrics: queue lag, worker throughput, reconciliation age, unresolved cases, stale provider status, webhook signature failures, RPC failures, issuer API latency, duplicate suppressions and outstanding balances. Sentry scrub and log correlation without sensitive payloads.
- Runbook: provider incident -> disable new issue/top-up if warranted, keep read-only history and tracking available, reconcile/identify customer exposure, notify affected users, resume only after confirmed recovery.

## 14. Test and acceptance plan

| Test layer | Required coverage |
|---|---|
| Unit | Money conversion/rounding, state transitions, exact matching, underpayment, subscription forecast, journal invariants, auth scopes |
| Contract | Adapter against documented schemas, signed webhook fixtures, provider error mapping, chain instruction parsing |
| Integration | Real Postgres/Redis, inbox/outbox delivery, deduplication, concurrent retries, rollback, case transitions, stale evidence |
| Sandbox | Actual issue/fund/activate/simulate purchase/decline, freeze/unfreeze, provider supported events; explicitly label failure fixtures |
| Devnet | Actual transfer to controlled test account, wrong mint/address/amount, missing/failure signature, replay and unavailable RPC |
| E2E | Sign in, card setup, checkout, passport, review case, SDK calls, calendar, filters and notifications |
| Security | Tenant isolation including guessed IDs, forged/duplicate webhook, signature length, malicious payload, rate limits, revoked key, privacy and CORS |
| UI | Loading/empty/error/stale/disabled, keyboard and focus, 5 responsive widths, screenshot diff and contrast |
| Operational | Restart worker with pending outbox, Redis loss recovery, database backup/restore, upstream outage and reconnection |

Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:integration, pnpm test:e2e, pnpm build in CI after implementing scripts. No test marked passed without result evidence. Keep a demo/test account that cannot touch live resources.

### Essential scenario assertions

- A. Full sandbox funding: actual provider checkout and simulation -> provider confirms -> card evidence -> matched sandbox passport; chain marked N/A.
- B. Devnet transfer: user signs actual test-token transfer -> finalized proof -> DEVNET_CHAIN verified; card evidence N/A.
- C. Underpayment: quote $103, received $102.50 example -> open case with deficit $0.50; amount awaiting resolution $102.50 only when confirmed provider credit supports it. No funding, no fee and no fictional customer refund.
- D. Failed activation: show delay; if official provider failure observed, record return and payable. Use local fixture only if sandbox cannot produce it.
- E. Lost response or redelivery -> same operation ID; zero duplicated journal postings.
- F. Stale card history -> show as-of date, refresh, keep reconciliation uncertain.
- G. Wrong cluster/mint/destination or already attributed transfer -> reject attribution.
- H. Cross-tenant user or integration key -> cannot read card, evidence, case or SSE.
- I. Resolution proposal -> approval separation; cannot claim returned funds without verified outcome. For MVP use case review and evidence export; real repayment disabled.
- J. Subscription Watch -> upcoming charges totaled within same currency, manually editable; available balance estimate based on issuer observation and date, pending funding excluded, calendar export reflects actual schedule.
- K. Restart/reconnect -> no missing event, duplicate payment or stale success. 
- L. Unmatched deposit / overpayment -> investigation, no automatic refund guess.

## 15. Hackathon demonstration and measurement

1. Present the approved white-and-blue homepage and interactive product.
2. Sign into the test workspace, create a virtual card via genuine Vibed sandbox, load through sandbox checkout, verify event and card status.
3. Show an actual finalized Devnet test USDC transfer separately with signature, amount and recipient proof.
4. Run an underpayment or delay scenario using documented sandbox capability if supported; otherwise a visibly labeled deterministic test fixture. Show why a customer should avoid repeated payment.
5. Inspect Payment Passport and recovery case, demonstrate traceable provider balance evidence or fixture, export case summary. Show that operator credit is not a wallet refund.
6. Demonstrate subscription reminder/forecast and SDK sample using authorized sandbox API.
7. Display real sandbox calls, logs and test results alongside any simulated scenarios. Do not depict a real purchase, a live refund or successful mainnet settlement.

Success metrics to instrument with privacy-conscious event collection: unique activated test users, number of actual sandbox checkouts, number of verified Devnet transfers, time to visible status, time to investigate exceptions, duplicate prevention, developer pilot integrations, successful task completion, return use from subscription reminders. Record date range, denominator and separate fixture/sandbox/devnet/live modes. No inflated usage, artificial votes or fabricated test reports.

Commercial hypothesis: offer free consumer access and developer SaaS tiers for reconciliation and support features. Earlier proposed consumer premium $4.99/mo, developer $29/mo and business $99/mo are hypotheses, not validated pricing or guarantees. Start with no extra funding markup; provider fees must be disclosed from the actual quote. Validate uptake and support costs before monetization.

## 16. Production readiness and roadmap

### Pilot gate (P1)

- Confirm contracted Vibed access, card product eligibility, issuing/funding limits, supported refund/credit capabilities and customer communications.
- Confirm jurisdiction-specific compliance and privacy obligations, PCI scope, responsibility for funds in pooled provider balances, accounting review and incident response.
- Document approved retry/re-credit/repayment workflows and ensure available liquidity. No direct refund can be promised based solely on API balance credits.
- Validate payment correlation on mainnet with sanctioned test procedures, actual card issuance and issuer behavior only after separate authorization for live operations.
- Complete operational drills, backups, secret rotation, security review, monitoring and customer support SLA.
- Add recurring transaction suggestions, Telegram companion, secure reveal/wallet provisioning and controlled resolution execution as appropriate.

### Expansion (P2)

- Developer multi-tenant onboarding and webhooks, scoped service billing and stronger audit tools.
- Cross-chain funding quotes after bridge verification, multi-issuer adapter integrations and provider-aware reliability metrics.
- Flutter Android/iOS app backed by the same service contract. Native targets based on user demand.
- Optional token-based utility after assessment and organizer confirmation; keep core value independent of speculative token performance.

## 17. Risks and unresolved decisions

| Risk | Mitigation / action |
|---|---|
| Sandbox has no real USDC movement | Strict evidence modes and truthful demonstrations |
| Unknown failure simulation availability | Contract tests for unsupported cases using labeled fixtures; no production exploitation |
| Provider refund mechanism unclear | Confirm with Vibed before issuing any real recovery action; MVP tracks obligations and cases |
| Actual mismatch frequency unknown | Conduct pilot interviews and measure real test/use data; don't assume demand |
| High card fees or issuance constraints | Live pricing, transparent quote and commercial validation |
| Aggressive hackathon schedule | Implement critical path, keep P1/P2 out of MVP |
| Account-dependent availability | Obtain credentials and check capabilities on Day 1; no assumption of accepted access |
| Provider or RPC outage | Queue, status freshness, retry, degraded mode, evidence gaps |
| Financial data and compliance | Minimum privileges, accounting controls, privacy and legal/provider review before live |
| Token eligibility | Confirm organizer acceptance of Devnet/USDC mint; don't present as confirmed |
| SDK/package availability | Local package/sample until publication permission and validation |

## 18. Definition of done and change control

- P0 requirements mapped to code, acceptance tests and evidence. Mark partial features and explicitly document limitations.
- Frontend conforms to approved Feex.html visual reference with white footer and blue accents; verified in rendered browser at five widths.
- No production secrets in source, fixtures or client code. No simulated money movement represented as actual. No unresolved critical tenant/security/accounting defects.
- Actual sandbox and actual Devnet evidence captured separately. Reconciliation test report includes source/mode.
- API reference, migrations, local setup, environment checklist, operator runbook, SDK sample and demo instructions included.
- Record every significant feature change in an ADR or PRD revision with rationale, affected requirement IDs, migration/API effects, evidence, owner and future work.
- Never remove audit trails or settled records during UX cleanup. Preserve backward compatibility or publish a versioned migration plan.
- Proposed changes that alter custody, compliance, refund authority, identity permissions or live financial activity require a dedicated scope review and appropriate authorization.

## 19. Technical references

Reviewed official documentation on 29 December 2026. Recheck dynamic API contracts and limits at implementation time. The PRD describes the intended Feex system; externally supported functionality is limited to documented provider/network capabilities.

- [Vibed Hackathon](https://vibed.cards/hackathon) — contest tracks, deadline, judging and tool access.
- [Vibed Cards API documentation](https://vibed.cards/developers/docs) and [OpenAPI spec](https://vibed.cards/openapi.json) — endpoints, quotes, sandbox modes, lifecycle, webhook verification and errors.
- [Circle USDC contract addresses](https://developers.circle.com/stablecoins/usdc-contract-addresses) — Devnet/mainnet mint identities.
- [Solana getTransaction RPC](https://solana.com/docs/rpc/http/gettransaction) — finalized transaction lookup and transaction metadata.
- [Firebase Admin ID token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens) — authorization middleware input.
- [Cloud Run worker pools](https://cloud.google.com/run/docs/configuring/workerpools) — verify availability and runtime configuration for background jobs.
- Approved frontend file: Feex.html, white-and-blue revision, supplied in conversation. Keep as a separate visual reference; migrate into Next.js.

## 20. Coding agent handoff

Implement this PRD in phases. Start with an inventory of the repository and the approved frontend. Preserve any existing working logic and shared components. If the repository is empty, initialize the proposed monorepo. Build P0 in dependency order and execute tests at each gate. Use genuine Vibed sandbox calls with test keys and separately authorized Devnet test operations. For any undocumented failure, test defensively using explicitly labeled fixtures. Never invent provider capabilities, pretend fake data is live, mix sandbox and blockchain evidence, expose card credentials, or claim an operational refund without verified settlement. Report actual implementation, exact test evidence, unresolved blockers and updated requirement statuses. Use the approved Feex visuals and simplify the interface consistently across the project.

**End of baseline v1.0**
