# AI Front Desk — Cloudflare Worker Template

A deployable, multilingual AI receptionist and booking agent for local service businesses. Built on Cloudflare Workers AI, Agents SDK voice, AI Gateway, Durable Objects, D1, Queues, and Cron Triggers.

## What you get

- Complete TypeScript Worker source (`src/`), customer UI, and admin dashboard (`public/`).
- Voice pipeline: Deepgram Flux STT → LLM via AI Gateway → Deepgram Aura TTS.
- Text fallback API that reuses the same tools and gateway logging.
- **Local-time, DST-aware availability**: IANA timezone wall-clock slots, spring-forward gaps skipped, fall-back ambiguity flagged.
- **Per-staff and per-service capacity**: durations, buffers, staff↔service links, weekly hours, blockouts, and atomic double-booking prevention.
- **Booking state machine**: direct confirmation or Stripe payment hold with idempotency and automatic expiry.
- **Integrations**: Twilio SMS confirmation + STOP/START handling, one-way Google Calendar push, signed Stripe webhooks.
- D1-backed tools and admin endpoints for business info and human callback escalation.
- Conversation, booking, payment, and SMS persistence with admin-only read endpoints.
- Sanitized `wrangler.example.jsonc`, fresh schema, v0.2 migration, nine automated checks, lockfile, and docs.

## Live demo

- Customer UI: https://ai-front-desk.factcheck-mcp-worker.workers.dev/
- Admin UI: https://ai-front-desk.factcheck-mcp-worker.workers.dev/admin.html
- Health: https://ai-front-desk.factcheck-mcp-worker.workers.dev/api/health

## Quick start

```bash
npm install
cp wrangler.example.jsonc wrangler.jsonc
# edit wrangler.jsonc: database_id, business vars, public base URL
npx wrangler d1 create front-desk
npx wrangler queues create front-desk-notifications
npx wrangler queues create front-desk-notifications-dlq
npm run db:local
npm run db:remote
npx wrangler secret put ADMIN_TOKEN
npm run typecheck
npm test
npm run deploy
```

For an existing v0.1 database, use `npm run db:migrate:remote` instead of `npm run db:remote` (do not run both).

Optional secrets: `SMS_ACCOUNT_SID`, `SMS_AUTH_TOKEN`, `SMS_FROM_NUMBER`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`. Point Stripe at `POST /webhooks/stripe` and Twilio at `POST /webhooks/twilio`.

## Notes

- Requires a Cloudflare account with Workers AI, D1, Durable Objects, Queues, Cron Triggers, and AI Gateway.
- The shipped config contains no account IDs, database IDs, or secrets.
- Voice requires a browser with microphone access and WebSocket support.
- Times offered to callers are local business times; D1 stores canonical UTC instants plus local metadata.
- Calendar sync is one-way. D1 remains the source of truth.

License: MIT. Source and updates: https://github.com/Ritterbeckaj/ai-front-desk
