# AI Front Desk

Always-on multilingual AI receptionist for local service businesses. A customer speaks or types; the agent checks real availability, books an appointment, captures leads, and escalates to a human. Built entirely on Cloudflare: Workers AI (STT/LLM/TTS), Agents SDK (`agents/voice`), AI Gateway, Durable Objects, and D1.

## Why this service

Missed calls are a measurable loss for small businesses, and "AI receptionist" demand is rising sharply. Cloudflare has a purpose-built stack for it, and the whole MVP runs in one Worker + Durable Object + D1 database, so per-client onboarding is a config change rather than a new codebase.

## Architecture

```
Browser mic ──WebSocket PCM 16kHz──▶ FrontDeskAgent (Durable Object, withVoice)
                                      ├─ WorkersAIFluxSTT  (@cf/deepgram/flux)
                                      ├─ onTurn(): streamText via AI Gateway
                                      │    ├─ check_availability / book_appointment
                                      │    ├─ get_business_info / request_callback
                                      │    └─ D1: bookings, escalations, turns
                                      └─ WorkersAITTS      (@cf/deepgram/aura-1)
Text fallback ──POST /api/chat──────▶ generateText + same tools + same Gateway
Admin UI ──────GET /api/*───────────▶ D1 (Bearer ADMIN_TOKEN)
```

- `src/agent.ts` — voice agent; `onCallStart` greets with explicit AI disclosure, `onTurn` streams LLM output to TTS.
- `src/tools.ts` — D1-backed tools; availability is computed from business hours minus confirmed bookings, so the model cannot invent slots.
- `src/server.ts` — HTTP API, Agent WebSocket routing, static asset fallback.
- `src/client.js` — `VoiceClient` + chat fallback UI logic.
- `public/` — customer page and admin dashboard.
- `schema.sql` — bookings, escalations, turns.

## Setup

Requires Node 22+, a Cloudflare account with Workers AI, D1, and Durable Objects enabled.

1. Install dependencies and build the client:

   ```bash
   npm install
   npm run build:client
   ```

2. Copy the sanitized config, then create the D1 database and paste the returned `database_id` into `wrangler.jsonc`:

   ```bash
   cp wrangler.example.jsonc wrangler.jsonc
   npx wrangler d1 create front-desk
   ```

3. Apply the schema locally and remotely:

   ```bash
   npm run db:local
   npm run db:remote
   ```

4. Set the admin secret (optional for a demo, required for production):

   ```bash
   npx wrangler secret put ADMIN_TOKEN
   ```

5. Run locally, then deploy when ready:

   ```bash
   npm run dev
   npm run deploy
   ```

## Configuration

All business-specific values are `vars` in `wrangler.jsonc`: `BUSINESS_NAME`, `BUSINESS_CITY`, `BUSINESS_HOURS` (e.g. `Mon-Fri 09:00-17:00; Sat 09:00-13:00`), `BUSINESS_SERVICES`, `BUSINESS_FAQ`, `SLOT_MINUTES`, `MODEL_ID`, and `GATEWAY_ID`. Onboard a new client by duplicating the Worker with different vars.

AI Gateway sees every model call through `createAI({ binding: env.AI, id: env.GATEWAY_ID, metadata })`; `providerOptions.cloudflare.collectLog` and `eventId` tie Gateway logs to a session. `MODEL_ID` defaults to `@cf/zai-org/glm-4.7-flash` with `@cf/deepseek-ai/deepseek-v4.1-flash-1017` as a fallback. STT/TTS use `@cf/deepgram/flux` and `@cf/deepgram/aura-1`.

## API

| Route | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `/api/health` | GET | public | service/model/gateway status |
| `/api/config` | GET | public | business name, hours, services, FAQ |
| `/api/chat` | POST | public | text fallback; `{ messages, sessionId }` |
| `/api/bookings` | GET | admin | confirmed bookings |
| `/api/escalations` | GET | admin | human callback queue |
| `/api/turns?limit=N` | GET | admin | recent conversation turns |
| `/agents/*`, `/ws/*` | WS | public | voice agent |

## Verification

```bash
npm run typecheck
npm run build:client
npm run dev
curl -s http://localhost:8787/api/health
curl -s http://localhost:8787/api/config
```

Open `http://localhost:8787/` for voice/chat and `/admin.html` for bookings. To verify booking logic without model calls, run D1 queries directly:

```bash
npx wrangler d1 execute front-desk --local --command "SELECT * FROM bookings;"
```

## Known limitations to address before production

- Slot times are UTC; convert to the business's local timezone and honor DST.
- Availability is per-business, not per-service or per-staff member.
- No payment, SMS confirmation, or calendar sync yet.
- Admin endpoints are demo-open until `ADMIN_TOKEN` is set; add per-client auth and rate limits.
- Add explicit recording/consent language if calls are stored or transcribed for QA.
