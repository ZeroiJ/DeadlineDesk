# DeadlineDesk

Paste messy college notices (WhatsApp / Telegram / email forwards) and get one
deduplicated, deadline-sorted action list — with the source line for every item
and vague dates flagged instead of guessed.

Built during the **Fireworks Ultra-fast Buildathon** (Dec 14–20, 2026) with
**Fireworks Nexus**. Backend is live on Cloudflare Workers at
`https://deadlinedesk-api-ts.zeroij.workers.dev` (Render fallback:
`https://deadlinedesk-api.onrender.com`).

## What it does

- Extracts tasks, subjects, deadlines and verbatim source lines from raw notices.
- Resolves explicit dates (ISO, `DD/MM/YYYY`, `20 December`, `Dec 24`, ranges)
  and extracts times (`5 pm` → `17:00`).
- **Flags ambiguous dates** — `tomorrow`, `kaal`/`kal`, `next week`,
  `next Friday`, `ASAP`, `day after tomorrow`, `within 3 days`, `EOD` — and
  never converts them into a guessed date.
- Flags dates that have already passed (including yearless dates) for confirmation.
- Merges duplicate announcements and keeps all original source lines.
- Sorts by deadline and labels priority (`high` ≤2 days, `medium` ≤7 days,
  `low` >7 days, `unknown` needs confirmation).
- Runs in two labelled modes behind one API: **Fireworks `auto`** (when
  `FIREWORKS_API_KEY` is set server-side) and a **deterministic offline
  fallback** so demos work without a key or network.

## Tech stack

| Layer | Stack |
|-------|-------|
| Backend (primary) | TypeScript Cloudflare Worker (`backend-ts/`, always-on, plain fetch router) |
| Backend (reference) | Python 3.9+, FastAPI, Pydantic v2, httpx, Uvicorn (Render fallback) |
| Runtime AI | Fireworks API, model `auto`, key server-side in env/secret only |
| Frontend | React + Vite (white + blue OpenMono UI; running locally, deploy pending) |
| Storage | No database — stateless backend; done ticks in browser `localStorage` |
| Tests | pytest 56 (Python reference) + Vitest 65 (TypeScript Worker parity) |

## Run the backend

```bash
uv venv .venv
uv pip install --python .venv/bin/python -r requirements-dev.txt

# Optional for live AI mode (never commit .env):
export FIREWORKS_API_KEY="..."   # or: set -a; source .env; set +a
export FIREWORKS_MODEL=auto

.venv/bin/uvicorn backend.main:app --reload --port 8000
```

Open `http://localhost:8000/docs` for Swagger UI, or try:

```bash
curl -s http://localhost:8000/api/extract \
  -H 'Content-Type: application/json' \
  -d '{"text": "Maths assignment due 20 Dec\nPhysics record due tomorrow", "today": "2026-12-18"}'
```

`.env.example` documents all environment variables. Copy it to `.env` for
local use; `.env` is git-ignored.

## Tests

```bash
.venv/bin/pytest -q          # 56 tests
```

## Example input → output

Input:

```text
📢 Maths assignment (Unit 3 integrals) due 20 Dec, submit by 5 pm in room 204.
Reminder: Maths assignment deadline 20/12/2026 — late submissions not accepted.
Physics lab record has to be submitted tomorrow before 4 pm.
```

Output (abridged):

```json
{
  "mode": "fireworks-auto",
  "model": "auto",
  "today": "2026-12-18",
  "duplicates_merged": 1,
  "tasks": [
    {
      "title": "Submit Maths assignment (deadline reminder)",
      "subject": "Mathematics",
      "deadline": "2026-12-20",
      "deadline_time": "17:00",
      "deadline_status": "resolved",
      "needs_confirmation": false,
      "priority": "high",
      "source_index": 0,
      "merged_sources": [{"index": 1, "line": "Reminder: Maths assignment deadline 20/12/2026 — late submissions not accepted."}]
    },
    {
      "title": "Submit Physics lab record",
      "subject": "Physics",
      "deadline": null,
      "deadline_text": "tomorrow",
      "deadline_status": "ambiguous",
      "ambiguity_reason": "Vague/relative date phrase 'tomorrow' ... confirm with sender.",
      "needs_confirmation": true,
      "priority": "unknown",
      "source_index": 2,
      "merged_sources": []
    }
  ],
  "warnings": []
}
```

## API

Full contract, field tables, status semantics, error codes and curl examples:
[docs/api.md](docs/api.md).

Endpoints:

- `GET /api/health` — status + whether the Fireworks key is configured
- `GET /api/samples` — demo notices for the UI
- `POST /api/extract` — `{text, today?, mode?}` → structured tasks JSON

## Setup, testing & verification

- [docs/setup.md](docs/setup.md) — backend setup, env vars, frontend
  integration guide (fetch example + UI guidance), deployment.
- [docs/date-verification.md](docs/date-verification.md) — date rules and the
  verified test-case tables (explicit dates, vague phrases, past dates, model
  safety nets).
- `scripts/test_extraction.py` — extraction harness: prints a per-task
  verification table; `--live` adds a Fireworks `auto` pass and an
  offline-vs-model agreement report (28/29 lines agreed on the 32-notice
  sample; model split multi-deadline lines into separate tasks).

## How messy notices become clean tasks — and where they are stored

```mermaid
flowchart TD
    subgraph INPUT["1 · Messy input (browser only)"]
        A["Student pastes WhatsApp / Telegram / email notices"]
    end

    subgraph BACKEND["2 · FastAPI backend (stateless — nothing stored)"]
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

**The transformation (messy → good):**

1. **Split** the pasted text into notice lines, keeping the original line
   and its index.
2. **Extract** with Fireworks `auto` (server-side key) or the labelled
   offline fallback.
3. **Validate** in code: the source excerpt must exist verbatim in the
   notice; dates are parsed by `backend/dates.py`; `tomorrow`, `kaal`,
   `next Friday`, `ASAP` etc. stay `deadline: null` with an
   `ambiguity_reason` — the model can never turn a vague phrase into a
   guessed calendar date.
4. **Merge** duplicate forwards (`merged_sources` keeps every original line)
   and **sort/score** tasks: resolved by date, then past, ambiguous,
   missing; priority from days remaining.
5. **Return** clean JSON for the UI to render as cards, filters and exports.

**Where things are stored (no database):**

- **Backend is stateless.** Pasted notices exist only in the request,
  are processed in memory, and the JSON response is returned. The app
  writes no notices to a database or disk, has no accounts, and stores
  no uploads. This keeps the demo reliable and privacy-friendly.
- **Browser only:** the current text, latest result and filter live in
  React state; **done ticks** are saved in `localStorage` under
  `deadlinedesk.done.v1` (per browser/device, so clearing site data resets
  them). CSV and Markdown exports are generated client-side and
  downloaded — nothing is sent back to the server.
- **If persistence is needed later:** add a server database and move the
  done state there; not needed for the hackathon MVP.

Deeper pipeline notes: [docs/architecture.md](docs/architecture.md).

## Project structure

```text
backend/
  main.py            FastAPI app + routes
  extractor.py       Fireworks auto mode + offline heuristic extractor
  deduplication.py   Duplicate detection, merging, priority, ordering
  dates.py           Deterministic date/time parsing + ambiguity flags
  fireworks_client.py  Fireworks chat-completions client (server-side key)
  models.py          Pydantic request/response schemas
  requirements.txt
backend-ts/          TypeScript Cloudflare Worker backend (API-compatible primary)
frontend/            React + Vite app (Member 2)
samples/notices.txt  Synthetic demo notices
scripts/test_extraction.py  Extraction harness (offline + optional --live agreement report)
tests/               pytest suite
docs/api.md          API documentation
docs/setup.md        Setup, frontend integration, deployment
docs/date-verification.md  Date rules + verified test-case tables
docs/architecture.md Pipeline diagram
Dockerfile           Backend container (Render / Railway)
render.yaml          Render Blueprint (free plan, health check /api/health)
.github/PULL_REQUEST_TEMPLATE.md  PR checklist for frontend work
```

## Fireworks Nexus integration

- **Build time:** developed in OpenCode running Nexus Auto
  (`nexus-fireworks/auto`, Fireworks open-weights providers).
- **Runtime:** `backend/fireworks_client.py` calls Fireworks
  `/inference/v1/chat/completions` with model `auto`; `FIREWORKS_API_KEY` lives
  only in server env. `auto` mode falls back to the offline extractor with a
  warning if the key is missing or the call fails.

## Team contributions

- **Member 1 — AI & Backend Lead:** FastAPI backend, Fireworks integration and
  prompting, extraction pipeline, deduplication, ambiguous-date detection,
  validation, tests, API documentation.
- **Member 2 — Frontend & Integration Lead:** React + Vite landing page and
  dashboard, paste UI, task cards/filters/completion, API integration,
  responsive design, deployment (in progress).

## Status

- [x] FastAPI backend + API contract (`docs/api.md`)
- [x] Fireworks `auto` extraction (live-tested) + offline fallback
- [x] Task extraction, dedupe/merge, ambiguous-date flags, validation
- [x] 56 tests passing
- [x] Extraction testing + date-accuracy verification
  (`scripts/test_extraction.py`, `docs/date-verification.md`; 32-notice
  sample, 28/29 live line agreement)
- [x] API + setup documentation (`docs/api.md`, `docs/setup.md`)
- [x] React/Vite frontend working locally against the deployed backend
- [x] Backend deployed on Cloudflare Workers (`https://deadlinedesk-api-ts.zeroij.workers.dev`) with Render fallback (`https://deadlinedesk-api.onrender.com`)
- [ ] Public frontend URL + demo video + Nexus evidence (both members)
