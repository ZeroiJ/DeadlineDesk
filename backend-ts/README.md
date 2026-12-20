# DeadlineDesk API (TypeScript / Cloudflare Workers)

API-compatible Cloudflare Worker port of the Python FastAPI backend. Same JSON
contract, deterministic date/ambiguity rules, deduplication, and Fireworks
`auto` runtime call. No database.

The Python backend in `backend/` remains the reference until parity is
confirmed.

## Develop / test

```bash
cd backend-ts
npm install
npm test             # Vitest: ported Python cases + parity test
npm run typecheck
npm run dev          # wrangler dev (local Worker)
```

Parity test compares offline API output against the Python reference on
`samples/notices.txt` for 2026-12-14, 2026-12-18, 2026-12-19, 2027-01-01.
It runs `backend-ts/scripts/parity_reference.py` with the repo `.venv` or
`python3` when available; otherwise it falls back to the committed
`tests/parity_expected.json` generated from the Python backend.

## Env vars

| Variable | Purpose | Default |
|----------|---------|---------|
| `FIREWORKS_API_KEY` | Fireworks secret key (Worker secret, never committed/logged) | unset |
| `FIREWORKS_MODEL` | Model id | `auto` |
| `FIREWORKS_BASE_URL` | Fireworks-compatible API base URL | `https://api.fireworks.ai/inference/v1` |
| `FIREWORKS_MAX_TOKENS` | Completion token budget | `16384` |
| `FRONTEND_ORIGINS` | Comma-separated allowed CORS origins, or `*` | `*` |

## Deploy (Cloudflare free plan)

`wrangler.toml` sets `name = "deadlinedesk-api-ts"`, `main = "src/worker.ts"`,
and vars `FIREWORKS_MODEL = "auto"`, `FRONTEND_ORIGINS = "*"`.

```bash
cd backend-ts
npx wrangler login                      # once
npx wrangler secret put FIREWORKS_API_KEY   # paste key at prompt; never commit it
npx wrangler deploy
```

Verify live:

```bash
curl https://deadlinedesk-api-ts.<subdomain>.workers.dev/api/health
curl -X POST https://deadlinedesk-api-ts.<subdomain>.workers.dev/api/extract \
  -H 'Content-Type: application/json' \
  -d '{"text":"Maths assignment due 20 Dec","today":"2026-12-18","mode":"model"}'
curl -X POST https://deadlinedesk-api-ts.<subdomain>.workers.dev/api/extract \
  -H 'Content-Type: application/json' \
  -d '{"text":"Maths assignment due 20 Dec","today":"2026-12-18","mode":"offline"}'
curl -i -X OPTIONS https://deadlinedesk-api-ts.<subdomain>.workers.dev/api/extract \
  -H 'Origin: https://example.com' \
  -H 'Access-Control-Request-Method: POST' \
  -H 'Access-Control-Request-Headers: content-type'
```

## Endpoints

- `GET /` → `{"name":"DeadlineDesk API","health":"/api/health","docs":"/docs"}`
- `GET /api/health` → `{"status":"ok","model_configured":boolean,"model":string}`
- `GET /api/samples` → `{"text": <samples/notices.txt>}`
- `POST /api/extract` → `{mode, model, today, tasks, duplicates_merged, warnings}`

`POST /api/extract` accepts `{"text", "today"?, "mode"?: "auto"|"model"|"offline"}`.
Validation failures return `422 {"detail": [...]}`; strict `mode: "model"`
Fireworks failures return `502 {"detail": "Fireworks extraction failed: ..."}`.
