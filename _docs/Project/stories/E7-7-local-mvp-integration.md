# E7-7 Local MVP integration

| | |
|---|---|
| **Issue** | [#17](https://github.com/jclopezp/Pey_QR_wallet/issues/17) |
| **Branch** | `feat/17-e7-7-local-mvp-integration` |
| **Epic** | E7 Quality, accessibility and demo |
| **Sprint** | S4 integration checkpoint |
| **Labels** | `story`, `frontend`, `backend` |
| **Status** | Approved; implementation available for review, not merged |
| **PRD refs** | FR-0, FR-1, FR-1b, FR-1c, FR-2, FR-3, FR-4, FR-5; M1–M5 |
| **Estimate** | Not re-estimated: consolidation of already implemented work |

## Story

As a business owner, I can run the app locally, register my business, create and
present both QR types, simulate a payment, and see its notification and persistent
history, so that the MVP can be demonstrated from the public home page.

## Context and owner approval

The original E2-3 branch only covered rendering a QR. The owner subsequently asked
for the complete local MVP because `/` still displayed only the scaffold heading,
and approved the additional database, authentication and webhook dependencies.
On 2026-12-06 the owner explicitly requested an integration story, commit and push.
This story records that expanded scope as one integration delivery; it is larger
than a normal story and is not represented as a three-point E2-3 change.

Related work: E1-2–E1-10, E2-1–E2-5, E3-1–E3-6, E4-1–E4-3, E5-1–E5-4,
E6-1/E6-5 and E7-1/E7-4. The QR starting point is issue #11; its earlier dependency
approval request is #16. Publishing this checkpoint does not close those issues or
claim all original acceptance criteria are complete. Individual stories retain
their own review and acceptance requirements.

[Integration decisions and verification](../MVP_INTEGRATION.md) document the
resolved implementation choices and remaining checks. PRD non-goals still apply.
No production deployment, real payment or real Wallet pass is part of this delivery.

## Dependencies

| Type | Item | Why |
|---|---|---|
| Base | E1-1, current `main` | Existing npm workspace and strict TypeScript scaffold |
| Included | Auth, DB, profile, bank, QR, payment, dashboard and Wallet flows | Required to demonstrate one connected local flow |
| External, pending | Real Pey credentials, active bank account and public webhook URL | Needed only for a subsequent live acceptance test |
| Review gate | Independent review and human approval | Required before merge and `Implemented` status |

## DB schema

Drizzle/SQLite migrations `0000_true_gamma_corps.sql` and
`0001_daffy_black_widow.sql` create and validate `users`, `sessions`, `businesses`,
`qrs`, `payments`, `webhook_events` and `settings`. The second migration preserves
existing records while tightening integer-cent and required-concept constraints.
Foreign keys, one workspace per user, one active generic QR per business, unique
transaction/webhook identifiers and a database mock/live mode marker are enforced.

## Acceptance criteria

- **AC1** With the documented local `.env`, `npm run dev` MUST serve a bilingual
  landing at `/`, signup/login and the authenticated dashboard. Light/dark/system
  themes, keyboard focus and a 320 px layout MUST be available.
- **AC2** Signup, login and logout MUST use Argon2id password hashes, expiring
  httpOnly cookie sessions, CSRF validation and login rate limiting. Each user MUST
  have one isolated business; foreign QR, Wallet and payment access MUST return 404.
- **AC3** The owner MUST be able to save a business name, color and optional
  validated raster logo, register a checksum-valid CLABE and see bank status.
  Only the CLABE's last four digits are retained. QR creation MUST require an
  active receiving account; mock refresh MUST allow local activation.
- **AC4** Generic QRs MUST have zero amount, no concept and no expiration. Custom
  QRs MUST have positive integer cents, a 1–40 character concept and, if supplied,
  expiration of at least 360 seconds. Pey calls MUST be server-side, mockable and
  include `{ qrId, businessId }` metadata. Repeated generic creation MUST reuse the
  active QR; failed creation MUST leave no QR record.
- **AC5** Both QR types MUST render from `qrString` as SVG with black modules, a
  white background and at least four quiet-zone modules. Presentation MUST show
  business details and the custom amount/concept, support Escape and focus return,
  and handle missing data and unavailable Wake Lock gracefully.
- **AC6** The webhook MUST verify the raw Standard Webhooks signature and reject
  tampering/stale timestamps. It MUST deduplicate event and transaction IDs,
  atomically persist payments before notification, ignore unknown QRs and keep
  valid late payments on hidden QRs. Bank activation uses `bank.account.updated`.
- **AC7** SSE MUST notify only the owner, close streams on session logout/expiry
  and refetch records on reconnect. History MUST show persistent payments, date/QR
  filters and integer-cent totals. Payment banners MUST use a live region and
  remain until dismissed; sound is opt-in.
- **AC8** Apple/Google Wallet actions MUST use `MockWalletProvider`, show labeled
  previews and persist the selected mock status. Simulation MUST pass through a
  signed webhook and be unavailable in production or live Pey mode.
- **AC9** Migrations MUST run on a fresh database and be repeatable; upgrading a
  populated database MUST preserve payments and foreign keys. A documented local
  mock seed MUST be available. Secrets, databases and SQLite sidecars MUST remain
  untracked; tests MUST make no real Pey calls.
- **AC10** Typecheck, lint, format check, automated tests and the web build MUST
  pass before publication. Evidence and unfinished manual acceptance checks MUST
  be recorded; publication MUST NOT imply release readiness or automatic closure
  of the component stories.

## Business rules

```gherkin
Feature: Integrated local MVP

  Scenario: BR1 signs up, onboards, creates both QR types and records signed simulated payments
    Given a new owner using local mock mode
    When the owner signs up, saves a profile and activates a mock bank account
    And creates a generic and custom QR and simulates a payment
    Then the QR and payment belong to that owner and the total is stored in cents

  Scenario: BR2 isolates QR reads, writes, wallets, simulated payments and history by session
    Given two owners with separate workspaces
    When one owner requests the other owner's resources
    Then the request is rejected and the other owner's data is not returned

  Scenario: BR3 verifies raw signature, rejects tampering and stale timestamps, and dedupes both event and transaction
    Given a signed payment webhook for a stored QR
    When a tampered or expired request arrives
    Then it is rejected
    When the valid event or transaction is delivered twice
    Then exactly one payment is persisted

  Scenario: BR4 does not expose simulation tools in production
    Given the API is configured for production
    When an owner requests a simulated payment
    Then the simulation endpoint is unavailable

  Scenario: BR5 upgrades populated databases without losing payments and can run twice
    Given a database with an existing user, QR and payment
    When all migrations run twice
    Then the records and foreign-key integrity are preserved
```

## Tests and evidence

| Covers | Level | Test/evidence |
|---|---|---|
| AC1 | Browser + unit | Recorded local desktop/320 px, light/dark, es/en and navigation checks; `apps/web/src/i18n/i18n.test.ts` |
| AC2, BR2 | Integration | `apps/api/src/mvp.test.ts`: BR2 scenario name; CSRF, expired-session, logout and login rate-limit cases |
| AC3 | Integration + browser | `mvp.test.ts`: invalid logo/CLABE and documented bank-event tests; profile and mock activation browser flow |
| AC4, BR1 | Integration + unit | `mvp.test.ts`: BR1, creation preconditions and Pey failure cases; `contracts.test.ts`, `integrations/pey/pey.test.ts` |
| AC5 | Component + unit + browser | `features/qr/qr.test.ts` decodes the SVG; `wakeLock.test.ts`; observed Escape/focus return and theme checks |
| AC6, BR3 | Integration | `mvp.test.ts`: BR3 scenario name, transaction rollback, unknown-event and late-payment cases |
| AC7 | HTTP integration + browser | `apps/api/src/sse.test.ts`: owner-only delivery and logout; observed payment banner, history and filters |
| AC8, BR4 | Integration + browser | `mvp.test.ts`: BR4 and persisted mock Wallet selection; observed Wallet preview |
| AC9, BR5 | Integration + script | `db/migrations.test.ts`: BR5; database constraints in `mvp.test.ts`; `scripts/env-files.test.ts`; migrate twice and seed |
| AC10 | Commands + review | Typecheck, lint, format check, Vitest, web build and `git diff --check`; publication record in integration notes |

The automated baseline is 72 passing tests. Browser evidence is a local smoke test,
not a complete accessibility audit. Real 200% browser zoom, screen readers,
Lighthouse/axe, phone scanning/Wake Lock, a live payment and independent review are
still pending. They must be completed or explicitly scoped in follow-up acceptance
before the relevant original stories can be marked `Implemented`.

## Technical notes

- API: Fastify routes for auth, business/bank, QRs, payments, Wallet, SSE, webhooks
  and local simulation. Shared schemas/DTOs live in `packages/shared`.
- Web: React pages, shared theme/i18n, reusable QR presentation and mock Wallet UI.
- Approved additions: `qrcode`, `@types/qrcode`, `jsqr`, `drizzle-orm`,
  `better-sqlite3`, `drizzle-kit`, `@types/better-sqlite3`, `argon2`,
  `@fastify/cookie`, `standardwebhooks`.
- Optional raster logos are validated, size-limited data URLs in SQLite. UUIDs and
  epoch-millisecond timestamps are used. There is no real upload service.
- QR idempotency is owner-scoped and serialized in process. A process crash after
  Pey succeeds but before the local save still requires manual reconciliation.
- The related specs and integration notes record differences from preliminary
  proposals; existing GitHub issues are not silently rewritten or closed.

## Security and data usage

Email, password hashes, business details and payment records remain in the local
database. Sessions store token hashes. Live mode sends bank registration and QR
requests only from the API to Pey. Raw webhook payloads and server secrets are not
returned to the browser. Test and demo identities are fictitious. Mock and live
records cannot share the same database. Development dependency audit findings are
recorded in the integration notes for follow-up review.

## Out of scope

- Deployment, real Wallet passes, roles, password reset, push notifications or CFDI.
- CSV export, payment reconciliation and history pagination in this checkpoint.
- Claiming Lighthouse scores, full WCAG conformance or successful live payments.
- Automatic merge or closing the component-story issues without their acceptance.

## Delivery and review

Use an issue-linked `feat/<issue>-e7-7-local-mvp-integration` branch from current
`main`, a Conventional Commit and a normal push. Review must cover the complete
integration scope, not only E2-3. A subsequent PR remains draft until its manual
checks and independent review are complete; merging requires human approval.
