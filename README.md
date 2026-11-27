# AI Front Desk

Always-on multilingual AI receptionist for local service businesses. A customer speaks or types; the agent checks real per-staff availability in the business's local timezone, books an appointment, captures leads, and escalates to a human. Built entirely on Cloudflare: Workers AI (STT/LLM/TTS), Agents SDK (`agents/voice`), AI Gateway, Durable Objects, D1, Queues, and Cron Triggers.

## Why this service

Missed calls are a measurable loss for small businesses, and "AI receptionist" demand is rising sharply. Cloudflare has a purpose-built stack for it, and the whole service runs in one Worker + Durable Object + D1 database, so per-client onboarding is a config/data change rather than a new codebase.

## Architecture

```
Browser mic ──WebSocket PCM 16kHz──▶ FrontDeskAgent (Durable Object, withVoice)
                                      ├─ WorkersAIFluxSTT  (@cf/deepgram/flux)
                                      ├─ onTurn(): streamText via AI Gateway
                                      │    ├─ check_availability / book_appointment
                                      │    ├─ list_services / get_business_info
                                      │    ├─ request_callback
                                      │    └─ D1: bookings, staff, services, turns
                                      └─ WorkersAITTS      (@cf/deepgram/aura-1)
Text fallback ──POST /api/chat──────▶ generateText + same tools + same Gateway
POST /api/checkout ─────────────────▶ atomic hold/confirm + Stripe Checkout
POST /webhooks/stripe ──────────────▶ signed event → confirm or release hold
POST /webhooks/twilio ──────────────▶ signed STOP/START + delivery receipts
Queue consumer ─────────────────────▶ Twilio SMS + one-way Google Calendar push
Cron (*/5) ─────────────────────────▶ expire unpaid holds
Admin UI ──────GET /api/*───────────▶ D1 (Bearer ADMIN_TOKEN)
```

- `src/timezone.ts` — IANA wall-clock ↔ UTC conversion, DST gap/fold handling.
- `src/availability.ts` — per-staff, per-service slots from local hours, durations, buffers, blockouts, and existing bookings.
- `src/booking.ts` — reservation state machine (`held` → `confirmed`, or direct `confirmed`) with atomic double-booking guard and idempotency key.
- `src/integrations.ts` — Twilio SMS, Google Calendar one-way push, Stripe Checkout, webhook signature verification.
- `src/tools.ts` — D1-backed tools reused by voice and text. The model cannot invent availability.
- `src/server.ts` — HTTP API, webhook routes, Queue consumer, cron, Agent WebSocket routing, static assets.
- `src/config.ts` — business info and spoken-output system prompt.
- `public/` — customer page and admin dashboard.
- `schema.sql` — fresh-install D1 schema.
- `migrations/0001_v02_capacity_integrations.sql` — v0.1 → v0.2 upgrade.

## Setup

Requires Node 22+, a Cloudflare account with Workers AI, D1, Durable Objects, Queues, and AI Gateway enabled.

1. Install dependencies and build the client:

   ```bash
   npm install
   npm run build:client
   ```

2. Copy the sanitized config, create the D1 database, and paste the returned `database_id` into `wrangler.jsonc`:

   ```bash
   cp wrangler.example.jsonc wrangler.jsonc
   npx wrangler d1 create front-desk
   ```

3. Create the notification queue and its dead-letter queue:

   ```bash
   npx wrangler queues create front-desk-notifications
   npx wrangler queues create front-desk-notifications-dlq
   ```

4. Initialize D1. For a fresh database apply the full schema:

   ```bash
   npm run db:local
   npm run db:remote
   ```

   For an existing v0.1 database, apply only the upgrade migration instead (do not run both against the same database):

   ```bash
   npm run db:migrate:local
   npm run db:migrate:remote
   ```

5. Set secrets you need. `ADMIN_TOKEN` is required for production; the rest enable the integrations described below:

   ```bash
   npx wrangler secret put ADMIN_TOKEN
   npx wrangler secret put SMS_ACCOUNT_SID
   npx wrangler secret put SMS_AUTH_TOKEN
   npx wrangler secret put SMS_FROM_NUMBER
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   npx wrangler secret put STRIPE_SECRET_KEY
   npx wrangler secret put STRIPE_WEBHOOK_SECRET
   ```

6. Run locally, then deploy:

   ```bash
   npm run dev
   npm run deploy
   ```

## Configuration

Business values are `vars` in `wrangler.jsonc`:

| Var | Purpose |
| --- | --- |
| `BUSINESS_NAME`, `BUSINESS_CITY` | spoken identity |
| `BUSINESS_TIMEZONE` | IANA zone, e.g. `America/Chicago`; all offered times are local wall-clock |
| `BUSINESS_HOURS` | `Mon-Fri 09:00-17:00; Sat 09:00-13:00`; parsed against `BUSINESS_TIMEZONE` |
| `BUSINESS_SERVICES`, `BUSINESS_FAQ` | spoken details |
| `SLOT_MINUTES` | minimum slot cadence; service duration + buffers takes precedence |
| `MODEL_ID`, `GATEWAY_ID` | Workers AI model and AI Gateway id (`default` is valid) |
| `PUBLIC_BASE_URL` | public Worker URL used for Stripe success/cancel redirect |
| `PAYMENT_CURRENCY`, `PAYMENT_AMOUNT_CENTS` | optional checkout defaults |

Capacity is data, not code. Seed or edit it through admin endpoints:

| Endpoint | Purpose |
| --- | --- |
| `POST /api/admin/staff` | upsert staff name, IANA timezone, active flag |
| `POST /api/admin/services` | upsert duration, before/after buffers, concurrency, price |
| `POST /api/admin/link` | link/unlink staff ↔ service |
| `POST /api/admin/hours` | add/remove local weekly hours (`weekday`: 0=Sun) |
| `POST /api/admin/blockouts` | add/remove UTC blockout windows |
| `POST /api/oauth/google` | store a Google access/refresh token for calendar push |

Integrations are opt-in by secret:

- **SMS**: Twilio credentials enable confirmation messages through the Queue. `POST /webhooks/twilio` validates the request signature, records STOP/START opt-outs, and stores delivery status.
- **Calendar**: with Google OAuth secrets, `GOOGLE_CALENDAR_ID`, and a stored token, confirmed bookings are pushed one-way to Google Calendar. D1 remains the source of truth; external events are never imported.
- **Payments**: Stripe secrets enable `POST /api/checkout`, which creates a `held` booking and Checkout Session. `POST /webhooks/stripe` verifies HMAC-SHA256 signatures, is idempotent by event id, confirms on `checkout.session.completed`, and releases on expiry/failure. A five-minute cron expires holds older than 30 minutes.

AI Gateway sees every model call through `createAI({ binding: env.AI, id: env.GATEWAY_ID, metadata })`; `providerOptions.cloudflare.collectLog` and `eventId` tie logs to a session.

## API

| Route | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `/api/health` | GET | public | service/model/gateway/integration status |
| `/api/config` | GET | public | business name, hours, services, timezone, FAQ |
| `/api/chat` | POST | public | text fallback; `{ messages, sessionId }` |
| `/api/availability?date=&service=&staff_id=` | GET | public | real local-time slots with UTC instants |
| `/api/checkout` | POST | public | hold or confirm a returned slot |
| `/api/bookings` | GET | admin | bookings with local date/time and payment state |
| `/api/capacity` | GET | admin | staff, services, links, hours, blockouts |
| `/api/payments`, `/api/messages` | GET | admin | payment and SMS state |
| `/api/integrations` | GET | admin | integration configuration status |
| `/api/escalations`, `/api/turns?limit=N` | GET | admin | callback queue and conversation turns |
| `/webhooks/stripe`, `/webhooks/twilio` | POST | signed | provider callbacks |
| `/agents/*`, `/ws/*` | WS | public | voice agent |

## Verification

Reproducible local checks:

```bash
npm run typecheck
npm test
npm run build:client
npx wrangler deploy --dry-run --outdir dist
```

`npm test` runs nine checks: DST spring-forward gap, DST fall-back ambiguity, normal local→UTC mapping, 25-hour fall-back day bounds, calendar helpers, booked/blocked slot removal, duration+buffer cadence, Stripe HMAC verification, and Twilio HMAC verification.

Observed v0.2 deployment verification:

- `npm run typecheck` — pass.
- `npm test` — 9 checks passed.
- `npm run build:client` — pass.
- `wrangler deploy --dry-run` and `wrangler deploy` — pass; Queue producer/consumer and cron active.
- `GET /api/health` — `ok: true`, `timezone: America/Chicago`, `queue: true`.
- `GET /api/config` — includes `timezone: America/Chicago`.
- `GET /api/availability?date=2026-12-02&service=checkup` — local `09:00` maps to `2026-12-02T15:00:00.000Z` with `tz_offset_minutes: -360` and distinct staff slots.
- `POST /api/checkout` with a returned `starts_at` — 200, `status: confirmed`, local fields stored; duplicate request for the same staff/slot — 400 with alternative slots.
- `POST /webhooks/stripe` unconfigured/unsigned — 400, as expected when no webhook secret is set.
- `POST /api/chat` — 200 with a `check_availability` tool call, a spoken local-time answer, and `gatewayLogId`.

## Remaining production considerations

- Admin write endpoints use the same `ADMIN_TOKEN`; add per-client auth and rate limits before multi-tenant sale.
- Google OAuth token bootstrap is an admin POST; production should use a proper OAuth consent flow and encrypted token storage.
- Calendar sync is intentionally one-way. External edits are not imported.
- Add explicit recording/consent language if calls are stored or transcribed for QA.
- Telephony inbound numbers are not provisioned by this template; the browser voice demo is the reference client.
