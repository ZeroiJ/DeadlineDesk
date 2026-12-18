# DeadlineDesk API

Base URL (local): `http://localhost:8000`
Interactive docs (Swagger UI): `http://localhost:8000/docs`
OpenAPI JSON: `http://localhost:8000/openapi.json`

All request/response bodies are JSON. CORS is enabled for `FRONTEND_ORIGINS`
(default `*` for the hackathon demo).

---

## `GET /api/health`

```json
{ "status": "ok", "model_configured": true, "model": "auto" }
```

`model_configured` is `true` when `FIREWORKS_API_KEY` is set on the server.
The key itself is never returned.

## `GET /api/samples`

Returns the demo notices used on stage, for a "Load sample notices" button.

```json
{ "text": "📢 Maths assignment ..." }
```

---

## `POST /api/extract`

### Request

| Field   | Type    | Required | Notes |
|---------|---------|----------|-------|
| `text`  | string  | yes      | Raw pasted notices, one notice per line. 1–50,000 chars. |
| `today` | string  | no       | Reference date `YYYY-MM-DD` for past/priority checks. Defaults to server date. |
| `mode`  | string  | no       | `auto` (default), `model`, or `offline`. |

Modes:

- **`auto`** — uses Fireworks (`FIREWORKS_API_KEY`) when configured; falls back
  to the deterministic offline extractor on missing key, API error, timeout or
  invalid model output. `warnings` explains any fallback and `mode` in the
  response tells you which extractor actually ran.
- **`model`** — requires Fireworks; returns `502` if the key is missing or the
  model call/validation fails.
- **`offline`** — deterministic heuristics only, no network, no key.

### Response `200`

```json
{
  "mode": "fireworks-auto",
  "model": "auto",
  "today": "2026-12-18",
  "tasks": [
    {
      "id": "task-1",
      "title": "Submit Maths assignment (deadline reminder)",
      "subject": "Mathematics",
      "deadline": "2026-12-20",
      "deadline_time": "17:00",
      "deadline_text": "20 Dec",
      "deadline_status": "resolved",
      "ambiguity_reason": null,
      "needs_confirmation": false,
      "priority": "high",
      "source_index": 0,
      "source_line": "📢 Maths assignment (Unit 3 integrals) due 20 Dec, submit by 5 pm in room 204.",
      "merged_sources": [
        {
          "index": 1,
          "line": "Reminder: Maths assignment deadline 20/12/2026 — late submissions not accepted."
        }
      ]
    },
    {
      "id": "task-7",
      "title": "Submit Physics lab record",
      "subject": "Physics",
      "deadline": null,
      "deadline_time": "16:00",
      "deadline_text": "tomorrow",
      "deadline_status": "ambiguous",
      "ambiguity_reason": "Vague/relative date phrase 'tomorrow' (relative day phrase) cannot be resolved without the notice date; confirm with sender.",
      "needs_confirmation": true,
      "priority": "unknown",
      "source_index": 2,
      "source_line": "Physics lab record has to be submitted tomorrow before 4 pm.",
      "merged_sources": [
        {
          "index": 13,
          "line": "Physics lab record submission reminder: submit the record tomorrow before 4 pm."
        }
      ]
    }
  ],
  "duplicates_merged": 2,
  "warnings": []
}
```

### Response fields

Top level:

| Field               | Type    | Meaning |
|---------------------|---------|---------|
| `mode`              | string  | `fireworks-auto` or `offline-heuristic` — what actually ran. |
| `model`             | string \| null | Fireworks model id when model mode ran (`auto`), else `null`. |
| `today`             | string  | ISO date used for past/priority calculations. |
| `tasks`             | array   | Deduplicated tasks, ordered: resolved (by date), past, ambiguous, missing. |
| `duplicates_merged` | integer | Number of duplicate notices merged into existing tasks. |
| `warnings`          | array   | Human-readable notes: fallbacks, dropped model hallucinations, conflicting duplicates. |

Task:

| Field                | Type    | Meaning |
|----------------------|---------|---------|
| `id`                 | string  | Stable id for the response (`task-1`, `task-2`, ...). |
| `title`              | string  | Short action title. |
| `subject`            | string  | Subject/category (`Mathematics`, `Physics`, `Administration`, `Event`, `General`, ...). |
| `deadline`           | string \| null | ISO `YYYY-MM-DD` only when explicitly stated in the notice; `null` when ambiguous/missing. |
| `deadline_time`      | string \| null | 24h `HH:MM` when a clock time is present. |
| `deadline_text`      | string \| null | Verbatim date phrase from the notice. |
| `deadline_status`    | string  | `resolved`, `ambiguous`, `missing`, or `past` (see below). |
| `ambiguity_reason`   | string \| null | Why the date needs confirmation. |
| `needs_confirmation` | boolean | `true` unless `deadline_status == "resolved"`. |
| `priority`           | string  | `high` (≤2 days), `medium` (≤7 days), `low` (>7 days), `unknown` (not resolved). |
| `source_index`       | integer | 0-based index of the notice line (non-empty lines only). |
| `source_line`        | string  | Exact original notice line. |
| `merged_sources`     | array   | Additional `{index, line}` notices merged as duplicates (excludes primary). |

### `deadline_status` semantics

- **`resolved`** — an explicit calendar date was found and is on/after `today`.
- **`past`** — an explicit date is before `today` (e.g. yearless `15 Dec` when
  today is `2026-12-18`). Never rolled forward to next year; flagged for
  confirmation.
- **`ambiguous`** — a relative/vague phrase (`tomorrow`, `kaal`/`kal`,
  `next week`, `next Friday`, `ASAP`, `day after tomorrow`, `within 3 days`,
  `EOD`, ...). `deadline` is always `null` — never guessed.
- **`missing`** — no date expression found at all; `deadline` is `null`.

### Errors

| Status | When |
|--------|------|
| `422` | Validation error: empty/blank `text`, `text` > 50,000 chars, invalid `today` date, unknown `mode`, missing body fields. FastAPI returns `{"detail": [...]}`. |
| `502` | Only in `mode: "model"`: `FIREWORKS_API_KEY` missing, Fireworks HTTP/timeout error, invalid JSON, or zero valid tasks after validation. `{"detail": "Fireworks extraction failed: ..."}`. |

---

## Examples

```bash
# Offline (no key needed)
curl -s http://localhost:8000/api/extract \
  -H 'Content-Type: application/json' \
  -d '{"text": "Maths assignment due 20 Dec\nPhysics record due tomorrow", "today": "2026-12-18", "mode": "offline"}'

# Auto (Fireworks when FIREWORKS_API_KEY is set, otherwise offline fallback)
curl -s http://localhost:8000/api/extract \
  -H 'Content-Type: application/json' \
  -d '{"text": "Maths assignment due 20 Dec", "today": "2026-12-18"}'

# Strict model mode
curl -s http://localhost:8000/api/extract \
  -H 'Content-Type: application/json' \
  -d '{"text": "Maths assignment due 20 Dec", "today": "2026-12-18", "mode": "model"}'
```

## Guarantees / assumptions

- **Never guesses vague dates.** The deterministic parser in
  `backend/dates.py` is authoritative; if a model returns a calendar date for a
  line containing a vague phrase (`tomorrow`, `kaal`, `next week`, `ASAP`), the
  backend forces `deadline_status: "ambiguous"` and `deadline: null`.
- **Model excerpts are validated.** A model task is dropped (with a warning) if
  its `source_line` does not match the input line at `source_index`, or if a
  model-resolved date is not backed by a verbatim `deadline_text` in that line.
- **Duplicates** are merged when titles are similar and dates/subjects agree;
  same-looking notices with different resolved dates are kept separate with a
  warning.
- **Date assumptions:** `DD/MM/YYYY` for slash/dash dates (Indian college
  context); yearless dates use `today.year` and are flagged `past` if already
  passed; date ranges (`18-20 December`) use the end date.
- **Input format:** one notice per line. Long paragraphs with several distinct
  deadlines work best when pasted as separate lines.
