# BuzzQR

> Temporary name. Repo codename: Pey QR Wallet.

Web app for businesses in Mexico to collect payments with CoDi QR codes, powered by the [Pey API](https://docs.pey.mx/).

## What it does

- **Two QR types**
  - **Generic:** no amount or description; the payer enters the amount.
  - **Custom:** fixed amount and description, for a specific product or service.
- **Wallet access:** save the QR to Apple Wallet and Google Wallet so the owner can show it quickly. _(Mocked in the MVP.)_
- **Payment notifications:** real-time alert when a payment is completed (Pey webhook → Server-Sent Events).
- **Payment records:** history of payments received, with filters and totals.

## Status

Hackathon MVP, runs locally. Wallet integrations are mocked behind a `WalletProvider` interface; real passes come after the MVP.

## Getting started

Requires Node 22 or later.

```bash
npm install
cp .env.example .env   # fill in PEY_API_KEY, PEY_WEBHOOK_SECRET and SESSION_SECRET
npm run dev            # API on http://localhost:3001, web on http://localhost:5173
```

Check the API with `curl http://localhost:3001/health`. The three secrets are required in every environment; the API refuses to start if one is empty. Generate a local `SESSION_SECRET` with `openssl rand -hex 32`. Until you have real Pey credentials, any non-empty placeholder works for `PEY_API_KEY` and `PEY_WEBHOOK_SECRET`. `.env` is gitignored and stays on your machine.

| Script              | What it does                                    |
| ------------------- | ----------------------------------------------- |
| `npm run dev`       | Starts the API and the web app together         |
| `npm run lint`      | ESLint                                          |
| `npm run format`    | Prettier (writes); `format:check` only verifies |
| `npm run typecheck` | `tsc` in strict mode in every workspace         |
| `npm test`          | Vitest                                          |

## Planned stack

Node + TypeScript, Fastify API, SQLite (Drizzle), React + Vite, npm workspaces.

```
apps/api        # Fastify API, Pey client, webhooks, SSE
apps/web        # React dashboard
packages/shared # shared types
_docs           # product docs
```

## Docs

- [Product Requirements (PRD)](_docs/PRD.md)
- [Brand book](_docs/BRAND.md) (colors, typography, accessibility) · [color options](_docs/color-palettes.html) · [brand preview](_docs/brand-preview.html)
- [Pey API reference](https://docs.pey.mx/) · [OpenAPI spec](https://docs.pey.mx/openapi.json)

## Local testing notes

- Pey has no test environment yet. Test in production with small amounts (e.g. $0.01 MXN).
- Webhooks need a public URL, so use a tunnel (cloudflared or ngrok) when running locally.

## Run the integrated local MVP

Use `http://localhost:5173/` (the origin must match `APP_ORIGIN`). The home page now
opens the landing; sign up and complete your business profile, then register a mock
bank account. In mock mode use fictitious data and CLABE `032180000118359719`.
Choose **Actualizar estado** to activate the mock account, then **Mis QR** to create
a generic or custom QR. **Simular pago** exercises signed webhooks, persistence,
live notification and payment history. Wallet buttons create labeled mock previews.

```bash
npm run db:migrate   # optional: startup also applies migrations
npm run db:seed      # optional local demo account
npm run dev
```

The public demo login created by the seed is `demo@example.com` / `demo-buzzqr-2026`.
The seed only runs in local mock mode. You may instead register your own local account.
Data persists at `apps/api/data/buzzqr.db` with the default DATABASE_URL, and is ignored
by Git along with SQLite sidecars and `.env`.

Environment additions: `PEY_MODE=mock` (default), `ENABLE_DEV_TOOLS=true` for local
simulation, and `APP_ORIGIN=http://localhost:5173` for CSRF origin validation. Keep
secrets in `.env`; mock mode accepts the local placeholder Pey values. Do not set
NODE_ENV in `.env` unless deliberately overriding it; Vite sets the appropriate mode.

For live Pey, use a **separate** DATABASE_URL and `PEY_MODE=live`, real API and webhook
credentials, and `ENABLE_DEV_TOOLS=false`. Register an active receiving account.
Expose only the API through your tunnel and register `/webhooks/pey` in Pey. Subscribe
to `codi.qr.payment_received` and `bank.account.updated`. No live transaction was
performed during automated verification. The optional `/qr-preview.html` remains a
development fixture; normal usage starts at `/`.

See [integration decisions and validation](_docs/Project/MVP_INTEGRATION.md) and
the [E7-7 integration story](_docs/Project/stories/E7-7-local-mvp-integration.md).
