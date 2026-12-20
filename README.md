# DeadlineDesk

**Messy college notices in, sorted deadlines out.**

Paste raw notices from WhatsApp, Telegram, or email forwards and get one
deduplicated, deadline-sorted action list. Every task keeps its original
source line, and vague dates ("tomorrow", "next Friday", "kaal", "ASAP")
are flagged **needs confirmation** instead of being guessed.

Built for the **Fireworks Ultra-fast Buildathon** (Dec 14–20, 2026) with
**Fireworks Nexus** and **Fireworks `auto`**.

## Live

| | URL |
|---|---|
| Frontend | **https://deadlinedesk.zeroij.workers.dev** |
| API (primary) | **https://deadlinedesk-api-ts.zeroij.workers.dev** |
| API health | https://deadlinedesk-api-ts.zeroij.workers.dev/api/health |
| API (fallback) | https://deadlinedesk-api.onrender.com |
| Repository | https://github.com/ZeroiJ/DeadlineDesk |

## What it does

- **Extracts tasks** — title, subject, deadline, time, venue/link hints, and
  the verbatim source line from each notice.
- **Resolves explicit dates** — ISO, `DD/MM/YYYY`, `20 December`, `Dec 24`,
  date ranges, optional clock times (`5 pm` → `17:00`).
- **Never guesses vague dates** — `tomorrow`, `kaal`/`kal`, `next week`,
  `next Friday`, `ASAP`, `day after tomorrow`, `within 3 days`, `EOD`, etc.
  stay `deadline: null` with a reason and `needs_confirmation: true`.
- **Flags past dates** — including yearless dates that already passed; they
  are not rolled forward to next year.
- **Merges duplicate forwards** — keeps every original line in
  `merged_sources`; conflicting dates are kept separate with a warning.
- **Sorts and scores** — resolved by date, then past, ambiguous, missing;
  priority `high` (≤2 days), `medium` (≤7 days), `low` (>7 days), `unknown`.
- **Two labelled modes** — **Fireworks `auto`** when the server key is set,
  and a deterministic **offline fallback** so demos work without a key.
- **Clean web UI** — white + blue OpenMono design, mobile responsive.
  Paste box with Clear / Load sample notices / today date, summary counts,
  filter chips (All / Needs confirmation / Confirmed / No deadline / Done),
  task cards with subject, priority, deadline, relative date, status and
  original source line, expandable duplicate source notices, and mark-done
  persisted in browser `localStorage`.
- **Export** — CSV and Markdown downloads generated client-side.
- **Private by default** — no account, notices processed in memory and never
  stored on a server; done ticks stay in the browser's `localStorage`.

## How messy notices become clean tasks

```mermaid
flowchart TD
    subgraph INPUT["1 · Messy input (browser only)"]
        A["Student pastes WhatsApp / Telegram / email notices"]
    end

    subgraph BACKEND["2 · Cloudflare Worker backend (stateless — nothing stored)"]
        B["Split into notice lines"]
        C{"Extraction mode"}
        D["Fireworks auto<br/>strict JSON, excerpt-checked"]
        E["Offline heuristic fallback"]
        F["Deterministic validation<br/>verbatim source line · dates parsed in code<br/>vague phrases flagged, never guessed"]
        G["Dedupe + merge sources<br/>priority + sort"]
    end

    subgraph OUTPUT["3 · Clean result"]
        H["JSON: tasks[] + duplicates_merged + warnings"]
        I["Task cards, filters, confirm flags<br/>source line per item · CSV / Markdown export"]
        J[("Browser localStorage<br/>deadlinedesk.done.v1 — done ticks only")]
    end

    A -->|POST /api/extract| B
    B --> C
    C -->|key set| D
    C -->|no key or API failure| E
    D --> F
    E --> F
    F --> G
    G --> H
    H --> I
    I --> J
```

### The transformation

1. **Split** the pasted text into non-empty notice lines, keeping the
   original line and its 0-based `source_index`.
2. **Extract** with Fireworks `auto` (server-side secret) or the labelled
   offline heuristic fallback.
3. **Validate in code** — the source excerpt must exist verbatim in the
   notice; `dates.ts` / `dates.py` is authoritative for dates. Vague phrases
   stay `deadline: null` with an `ambiguity_reason`.
4. **Merge duplicates** (`merged_sources` keeps every original line) and
   **sort/score** tasks: resolved by date, then past, ambiguous, missing.
5. **Return clean JSON** for the UI to render cards, filters, and exports.

### Where things are stored (no database)

- **Backend is stateless.** Pasted notices exist only in the request, are
  processed in memory, and the JSON response is returned. No notices are
  written to a database or disk; no accounts, no uploads.
- **Browser only:** current text, latest result, and filter live in React
  state; **done ticks** are saved in `localStorage` under
  `deadlinedesk.done.v1` (per browser/device). CSV and Markdown exports are
  generated client-side and downloaded.
- **If persistence is needed later:** add a server database and move the
  done state there; not needed for the hackathon MVP.

## Two backends, one API

| Folder | Role | Deployed |
|---|---|---|
| `backend-ts/` | **Primary backend** — TypeScript Cloudflare Worker, plain fetch router, always-on (no cold start), 65 Vitest tests | https://deadlinedesk-api-ts.zeroij.workers.dev |
| `backend/` | **Reference implementation** — original Python FastAPI backend, 56 pytest tests, parity oracle and optional Render fallback | https://deadlinedesk-api.onrender.com |

Both expose the same JSON contract, same deterministic date/ambiguity rules,
same dedupe/priority ordering, and the same Fireworks `auto` runtime call.
Offline parity is tested against the Python reference for multiple `today`
values.

## Tech stack

| Layer | Stack |
|---|---|
| Frontend | React 18 + Vite, plain CSS, self-hosted OpenMono font, blue `#1313BA` / white `#FFFFFF` |
| Backend (primary) | TypeScript on Cloudflare Workers (free plan), no database |
| Backend (reference) | Python 3.9+, FastAPI, Pydantic v2, httpx, Uvicorn |
| Runtime AI | Fireworks API, model `auto`, key server-side in env/secret only |
| Storage | Stateless backend; done ticks in browser `localStorage` |
| Tests | Vitest 65 (TS Worker) + pytest 56 (Python reference) + offline parity test |
| Hosting | Cloudflare Workers + Cloudflare Pages (frontend), Render free fallback |

## Repository layout

```text
backend-ts/            TypeScript Cloudflare Worker backend (PRIMARY, deployed)
  src/                 worker.ts, app.ts, dates.ts, extractor.ts, deduplication.ts, fireworks.ts, types.ts, samples.ts
  tests/               Vitest tests ported from Python + parity test
  wrangler.toml        Worker config (name deadlinedesk-api-ts, vars)
  scripts/parity_reference.py  parity oracle helper
backend/               Python FastAPI reference implementation (parity / fallback)
frontend/              React + Vite single-page app (deployed on Cloudflare)
  src/                 App.jsx, api.js, styles.css
  public/fonts/        Self-hosted OpenMono woff2 files
docs/                  api.md, architecture.md, date-verification.md, setup.md, ui-references.md
design-refs/           UI reference screenshots (Notion /product/dev)
samples/notices.txt    Demo notice corpus (32 varied notices)
scripts/               Python extraction harness (offline + optional --live report)
tests/                 pytest suite for the Python reference
Dockerfile, render.yaml  Optional Render deployment for the Python fallback
```

## API

Base URL: `https://deadlinedesk-api-ts.zeroij.workers.dev`

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | `{status, model_configured, model}` |
| `GET` | `/api/samples` | `{text}` — demo notices |
| `POST` | `/api/extract` | `{text, today?, mode?}` → structured tasks JSON |

Request body for `POST /api/extract`:

| Field | Type | Notes |
|---|---|---|
| `text` | string | Required; non-empty; max 50,000 chars; one notice per line |
| `today` | string | Optional `YYYY-MM-DD` reference date; defaults to current UTC date |
| `mode` | string | `auto` (default), `model` (strict Fireworks), or `offline` |

Response fields: `mode` (`fireworks-auto` or `offline-heuristic`), `model`,
`today`, `tasks[]`, `duplicates_merged`, `warnings[]`. Each task includes
`id`, `title`, `subject`, `deadline`, `deadline_time`, `deadline_text`,
`deadline_status`, `ambiguity_reason`, `needs_confirmation`, `priority`,
`source_index`, `source_line`, and `merged_sources`.

Full contract, field tables, status semantics, and error codes:
[docs/api.md](docs/api.md).

```bash
curl -s https://deadlinedesk-api-ts.zeroij.workers.dev/api/extract \
  -H 'Content-Type: application/json' \
  -d '{"text":"Maths assignment due 20 Dec\nPhysics record due tomorrow","today":"2026-12-18"}'
```

Errors: `422 {"detail": [...]}` for validation failures; `502 {"detail": "..."}`
only in strict `mode: "model"` when Fireworks fails.

## Run locally

### Frontend

```bash
cd frontend
npm install
npm run dev      # http://localhost:5173
npm run build    # production bundle in dist/
npm run check    # assert-based self-check for export/filter helpers
```

The API base defaults to the Cloudflare Worker; override with
`VITE_API_BASE_URL` (see `frontend/.env.example`; never commit `.env`).

### TypeScript Worker (primary backend)

```bash
cd backend-ts
npm install
npm test          # Vitest (65 tests)
npm run typecheck
npm run dev       # wrangler dev — local Worker
```

Deploy:

```bash
cd backend-ts
npx wrangler login
npx wrangler secret put FIREWORKS_API_KEY   # paste key at prompt; never commit
npx wrangler deploy
```

Env vars for the Worker:

| Variable | Purpose | Default |
|---|---|---|
| `FIREWORKS_API_KEY` | Fireworks key (Worker secret) | unset |
| `FIREWORKS_MODEL` | Model id | `auto` |
| `FIREWORKS_BASE_URL` | Fireworks-compatible API base URL | `https://api.fireworks.ai/inference/v1` |
| `FIREWORKS_MAX_TOKENS` | Completion token budget | `16384` |
| `FRONTEND_ORIGINS` | Comma-separated CORS origins or `*` | `*` |

### Python reference backend (optional)

```bash
uv venv .venv
uv pip install --python .venv/bin/python -r requirements-dev.txt

export FIREWORKS_API_KEY="..."   # optional for live AI mode; never commit
export FIREWORKS_MODEL=auto

.venv/bin/uvicorn backend.main:app --reload --port 8000
.venv/bin/pytest -q              # 56 tests
```

Open `http://localhost:8000/docs` for Swagger UI. `.env.example` documents
all environment variables; `.env` is git-ignored.

## Testing & verification

| Check | Command | Result |
|---|---|---|
| TypeScript Worker tests | `cd backend-ts && npm test` | 65 passed |
| TypeScript typecheck | `cd backend-ts && npm run typecheck` | passed |
| Python reference tests | `.venv/bin/pytest -q` | 56 passed |
| Offline parity (TS vs Python) | `cd backend-ts && npm test` (parity test) | exact match on 4 reference dates |
| Frontend build / self-check | `cd frontend && npm run build && npm run check` | passed |
| Live Worker health | `curl .../api/health` | `ok`, `model_configured: true`, `model: auto` |
| Live Worker model mode | `POST /api/extract` `mode:"model"` | `fireworks-auto` |
| Live Worker offline mode | `POST /api/extract` `mode:"offline"` | `offline-heuristic` |
| Live frontend | https://deadlinedesk.zeroij.workers.dev | loads, extracts, exports, responsive |

## Fireworks Nexus integration

- **Build time:** developed in OpenCode running Nexus Auto
  (`nexus-fireworks/auto`, Fireworks open-weights providers), with Nexus
  configured for Fireworks-only providers. Both the Python reference and the
  TypeScript Worker were built through Nexus-routed sessions.
- **Runtime:** the backend calls
  `https://api.fireworks.ai/inference/v1/chat/completions` with model `auto`
  and the key stored as a server env var / Worker secret. The key is never
  sent to the frontend or logged.
- **Demo safety:** `auto` mode falls back to the offline extractor with a
  warning if the key is missing or the call fails; the response `mode` and
  UI footer label which extractor produced the result.

## Team contributions

- **Member 1 — AI & Backend Lead:** extraction pipeline, Fireworks integration
  and prompting, deterministic date/ambiguity handling, deduplication,
  validation, tests, API docs, TypeScript Cloudflare Worker port and parity
  verification, deployment.
- **Member 2 — Frontend & Integration Lead:** frontend integration, testing,
  demo video, and submission QA. See git history for commit-level details.

## Status

- [x] TypeScript Cloudflare Worker backend + 65 Vitest tests
- [x] Python FastAPI reference backend + 56 pytest tests
- [x] Offline parity between TS and Python on multiple reference dates
- [x] React + Vite frontend with white/blue OpenMono UI, filters, mark-done, duplicate source notices
- [x] Client-side exports: CSV and Markdown
- [x] Privacy note: no account, notices not stored on a server, done ticks in browser
- [x] Public frontend deployed: https://deadlinedesk.zeroij.workers.dev
- [x] Public Worker API deployed: https://deadlinedesk-api-ts.zeroij.workers.dev
- [x] README, API docs, architecture, setup, and date-verification docs
- [ ] Demo video + per-builder Nexus usage proof + HackerSquad final submission
