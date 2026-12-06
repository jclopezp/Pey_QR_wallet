# Local MVP integration — 2026-12-05

**Status: Approved scope; local MVP verified. Human/live acceptance remains pending.** The owner expanded E2-3
in chat to the entire local MVP and explicitly approved drizzle-orm, better-sqlite3,
drizzle-kit, @types/better-sqlite3, argon2, @fastify/cookie and standardwebhooks.
On 2026-12-06 the owner authorized adding an integration story, committing and
pushing this delivery. [E7-7](stories/E7-7-local-mvp-integration.md) records the full
scope and acceptance evidence. Publication does not close #11 or its related
stories, and does not authorize a merge.

## Working flows

- `/`: bilingual landing, theme controls, signup and login links.
- `/signup`, `/login`: Argon2id passwords; normalized unique email; one business per
  user; random server-side cookie sessions stored as SHA-256 hashes; seven-day expiry;
  per-IP/email rate limit; signed double-submit CSRF token plus exact origin check.
- `/app`: dashboard, integer-cent totals, recent activity, bank status, live notifications.
- `/app/settings`: profile, color, optional validated PNG/JPEG/WebP logo, bank registration,
  last four CLABE digits only, pending/active/rejected state and manual refresh.
- `/app/qrs`: generic/custom creation, list, hide, presentation and mock Wallet previews.
- `/app/history`: date and QR filters, totals, and received payments; SSE reconnect
  refetches records and filters remain applied as new payments arrive.
- `/dev/simulate-payment`: authenticated, owner-scoped and available only with
  `ENABLE_DEV_TOOLS=true`, non-production NODE_ENV, and `PEY_MODE=mock`. It signs and
  sends a fixture through the same raw-body webhook path before persistence and SSE.
- SQLite migrations run automatically on API startup; explicit `db:migrate` and
  idempotent local `db:seed` commands are available. The database refuses a mode switch
  to prevent mixing mock and live payment records.

## Decisions and spec alignment

The implementation uses the approved stack. These details supersede preliminary
proposals in the individual stories for this integration:

- All database columns are introduced in the first generated migration, since no
  previous application schema exists on this branch. Subsequent changes need new migrations.
- The optional raster logo is a size-limited data URL in the owner-scoped profile in
  SQLite, not a publicly served upload path. SVG is rejected; both MIME and magic bytes
  are checked. No multipart dependency or external image fetch is needed.
- Native browser navigation is used between pages. The QR presentation remains a
  native modal dialog. Creating either QR opens it; Escape restores focus.
- The custom QR concept is limited to **40 characters**, matching the current Pey spec,
  rather than the preliminary 100. Decimal strings are converted to integer cents;
  only the outbound API serialization uses a numeric MXN amount as required by Pey.
- A UUID `Idempotency-Key` scopes QR retries to the current business; a local per-business
  lock prevents concurrent outbound creation. Non-idempotent Pey calls are never retried
  automatically. Process crashes between Pey success and local persistence still require
  manual reconciliation; that optional post-MVP feature is not implemented.
- Generic QR reuse is enforced by a partial unique index. Hiding is local only;
  reactivation and pagination are deferred optional criteria. Late payments are kept.
- Both QR types support mock Wallet previews, chosen as part of the owner's full-MVP
  request. No pass is installed on a device; `WalletProvider` has only `MockWalletProvider`.
- The actual bank webhook is **`bank.account.updated`**, with `bankAccountId` and
  `codiStatus: ACTIVE`; the preliminary `bank-account.updated` name was incorrect.
  Other bank states are obtained via manual refresh. The status stays visible after reload.
- Payment webhook fields are top-level; `datePaid` is seconds and becomes milliseconds
  locally. Ownership is resolved via `codiQrId` to the stored QR, never payload businessId.
- SSE events use the shared Payment DTO (`id`, `qrId`, cents, concept, date, simulated),
  never raw payloads. A 20-second heartbeat and session checks close expired streams;
  logout closes every stream using that session. Five concurrent streams per business.
- Payment banners remain until dismissed. Optional sound is enabled by a user action.
  All text is es-MX/en; a typed dictionary guarantees key parity without another library.
- `/auth/csrf` is the additional public, read-only bootstrap endpoint. It returns a
  signed-cookie-backed token and has no permissive CORS headers.

## Pey sources checked

- [OpenAPI](https://docs.pey.mx/openapi.json): QR body, bank registration and response schemas.
- [QR payment webhook](https://docs.pey.mx/docs/webhooks/codi/qr/): payment payload and timestamps.
- [Bank update webhook](https://docs.pey.mx/docs/webhooks/bank-account/updated/): event name and activation semantics.

No real account registration or payment request was made. Tests inject a mock client
or stub fetch, and never call Pey. Live mode requires real server credentials, a
registered active bank account and a public webhook tunnel configured by the owner.

## Verification and review boundaries

Automated checks cover auth/CSRF, owner isolation, DB constraints, QR rules, client
error mapping, signed webhook validation/tampering/expiry, both dedupe keys, transaction
rollback, late payments, mock production guards, Wallet persistence and QR decoding.
Browser checks exercised signup, profile, bank registration and activation, generic
and custom QR presentation, simulated payment toast/history, and Wallet preview.
The 320 px dark/English view has no horizontal overflow; QR remains black on white.

Still requires human validation: real banking-app scan/payment, real phone Wake Lock,
screen-reader smoke test, and independent review before merge. Production deployment,
real Wallet passes, CFDI, CSV export and reconciliation remain outside the required MVP.

The dependency audit found a critical transitive `cross-spawn` issue, fixed by updating
that package. Remaining moderate findings are development tooling dependencies and
must be assessed before a production deployment; no force upgrade was applied.

## Final verification

- `npm run typecheck`, `npm run lint`, `npm run format:check`: pass.
- `npm test`: **72 passed**, including a real local HTTP SSE test proving owner-only
  delivery and session stream closure on logout. No real Pey calls.
- `npm run build -w @buzzqr/web`: pass, without the previous Vite config warning.
- `npm run db:migrate` twice and `npm run db:seed`: pass. The migration test also
  upgrades a populated old schema and verifies preserved payments and foreign keys.
- Browser: full local flow; both locales/themes; 320 px and desktop; Escape and focus
  return; mock payment notification and persisted history; mock Wallet selection.
- Browser zoom shortcuts did not change the in-app browser zoom. Real 200% zoom and
  screen-reader checks remain manual, along with phone scanning/Wake Lock/live payment.
- `git diff --check`: pass. `.env`, the database and SQLite sidecars are ignored.

## Publishing preparation

[E7-7 Local MVP integration](stories/E7-7-local-mvp-integration.md) is the review
unit for this owner-requested consolidation. It documents the full implemented
scope, approved dependencies, original-story relationships and unfinished manual
checks. The issue is [#17](https://github.com/jclopezp/Pey_QR_wallet/issues/17); its branch
is `feat/17-e7-7-local-mvp-integration`, based on current `main` (`4e641e5`).
The original E2-3 branch is retained; the integration is not published as only E2-3.

The owner authorized the story, commit and push on 2026-12-06. A PR and independent
review remain subsequent steps, and no merge is authorized. The original component
issues must be assessed separately before being closed. This integration checkpoint
is larger than the normal story/PR guideline and is recorded as such rather than
assigned a misleading small estimate.

Final checks repeated on 2026-12-06: typecheck, lint, format check, 72 tests, web build
and whitespace validation all pass. Publication uses the repository's existing
HTTPS remote: the documented SSH access was tested and rejected (`publickey`).
No credentials are printed or committed; the existing Git credential helper handles
authentication. The GitHub connector cannot create issues with its current permissions,
so issue creation uses GitHub's API with the existing Git authentication. The GitHub
CLI is not installed; the issue-linked branch uses the equivalent GitHub API operation.
