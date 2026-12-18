# Setup & integration guide

Everything a team member needs to run the backend, connect a frontend, and
deploy. API field-level details live in [docs/api.md](api.md); date rules and
verification in [docs/date-verification.md](date-verification.md).

## 1. Backend (Member 1 — done)

**Prerequisites:** Python 3.9+ and [uv](https://docs.astral.sh/uv/) (or plain
`pip`).

```bash
git clone <repo-url> deadline-desk
cd deadline-desk

uv venv .venv
uv pip install --python .venv/bin/python -r requirements-dev.txt
# pip equivalent: python -m venv .venv && .venv/bin/pip install -r requirements-dev.txt

.venv/bin/uvicorn backend.main:app --reload --port 8000
```

- Swagger UI: <http://localhost:8000/docs>
- Health: <http://localhost:8000/api/health>
- Demo notices: <http://localhost:8000/api/samples>

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `FIREWORKS_API_KEY` | — | Enables live AI mode. **Server-side only; never commit or expose.** |
| `FIREWORKS_MODEL` | `auto` | Fireworks model id (Nexus auto router). |
| `FIREWORKS_BASE_URL` | `https://api.fireworks.ai/inference/v1` | Override only for a compatible proxy. |
| `FRONTEND_ORIGINS` | `*` | Comma-separated CORS origins for the browser app. |

Without `FIREWORKS_API_KEY` the API still works: `mode: "auto"` silently uses
the offline extractor and says so in `warnings` and `mode`. Copy
`.env.example` to `.env` for local secrets (git-ignored). With uvicorn you can
also use `--env-file .env`.

### Tests & extraction harness

```bash
.venv/bin/pytest -q                                     # 56 tests
.venv/bin/python scripts/test_extraction.py --today 2026-12-18            # offline reference table
.venv/bin/python scripts/test_extraction.py --today 2026-12-18 --live     # + Fireworks agreement report
```

## 2. Frontend integration (Member 2)

The frontend only ever talks to three endpoints — no AI key ever reaches the
browser:

```js
const API = import.meta.env.VITE_API_URL || "http://localhost:8000";

async function extractNotices(text, today) {
  const res = await fetch(`${API}/api/extract`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, today }), // today optional; mode defaults to "auto"
  });
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json(); // { mode, model, today, tasks, duplicates_merged, warnings }
}
```

UI guidance (matches the demo script):

- Show `response.mode` as a small badge — "AI (Fireworks auto)" vs
  "Offline fallback" — honesty is a feature.
- Task card: `title`, `subject`, `deadline` + `deadline_time`, `priority`
  label, and the `source_line` quoted under the card (traceability).
- `deadline_status === "ambiguous" | "past" | "missing"` → render a
  **"Confirm date"** badge with `ambiguity_reason` as the tooltip. Never
  display a date for these — there isn't one.
- `merged_sources` → "merged N duplicate notices" expander listing each
  original line.
- `warnings` → a dismissible info strip (fallbacks, conflicting duplicates).
- Filters: by `subject`, `priority`, `deadline_status`; sort is already
  deadline-first from the API. Mark-as-completed is client-side state.
- Demo input: `GET /api/samples` powers a "Load sample notices" button.

## 3. Deployment

Backend (Render / Railway / Fly.io — any Python host):

- Build: `pip install -r backend/requirements.txt`
- Start: `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`
- Env: set `FIREWORKS_API_KEY` (and `FIREWORKS_MODEL=auto`) in the host's
  secrets; set `FRONTEND_ORIGINS` to the deployed frontend URL in production.

Frontend: Vite build (`npm run build`) to Vercel/Netlify/Cloudflare Pages,
with `VITE_API_URL` pointing at the deployed backend.

Demo-day tip: if the venue network or the API key fails, the product still
works — `auto` mode falls back offline and labels itself. That's the point of
the two-mode design.

## 4. Repository conventions

- Never commit `.env`, keys, private notice data, or Nexus proof screenshots
  (those go to the private evidence channel only).
- One notice per line in sample/demo inputs.
- `docs/api.md` is the contract — change it in the same PR as any API change.
