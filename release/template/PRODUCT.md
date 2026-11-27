# AI Front Desk — Cloudflare Worker Template

A deployable, multilingual AI receptionist and booking agent for local service businesses. Built on Cloudflare Workers AI, Agents SDK voice, AI Gateway, Durable Objects, and D1.

## What you get

- Complete TypeScript Worker source (`src/`), customer UI, and admin dashboard (`public/`).
- Voice pipeline: Deepgram Flux STT → LLM via AI Gateway → Deepgram Aura TTS.
- Text fallback API that reuses the same tools and gateway logging.
- D1-backed tools: availability check, appointment booking, business info, human callback escalation.
- Conversation and booking persistence with admin-only read endpoints.
- Sanitized `wrangler.example.jsonc`, schema, package manifest, lockfile, and docs.

## Live demo

- Customer UI: https://ai-front-desk.factcheck-mcp-worker.workers.dev/
- Admin UI: https://ai-front-desk.factcheck-mcp-worker.workers.dev/admin.html
- Health: https://ai-front-desk.factcheck-mcp-worker.workers.dev/api/health

## Quick start

```bash
npm install
cp wrangler.example.jsonc wrangler.jsonc
# edit wrangler.jsonc: database_id, business vars, model/gateway IDs
npx wrangler d1 create front-desk
npm run db:local
npm run db:remote
npx wrangler secret put ADMIN_TOKEN
npm run typecheck
npm run deploy
```

## Notes

- Requires a Cloudflare account with Workers AI, D1, Durable Objects, and AI Gateway.
- The shipped config contains no account IDs, database IDs, or secrets.
- Voice requires a browser with microphone access and WebSocket support.
- Time slots are UTC in this MVP; add local timezone/DST handling for production.

License: MIT. Source and updates: https://github.com/Ritterbeckaj/ai-front-desk
