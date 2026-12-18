# Architecture

```mermaid
flowchart TD
    U[Student pastes WhatsApp/Telegram/email notices] --> FE[React + Vite frontend]
    FE -->|POST /api/extract| API[FastAPI backend]
    API --> MODE{mode?}
    MODE -->|auto + key configured| FW[Fireworks chat completions<br/>model: auto]
    MODE -->|offline / auto fallback| OFF[Offline heuristic extractor]
    FW --> PARSE[Parse JSON + excerpt validation]
    PARSE --> DATE[Deterministic date resolver<br/>backend/dates.py]
    OFF --> DATE
    DATE -->|explicit calendar date| RES[resolved]
    DATE -->|tomorrow, kaal, next week, ASAP| AMB[ambiguous: deadline null + reason]
    DATE -->|no date| MISS[missing]
    DATE -->|date before today| PAST[past: needs confirmation]
    RES & AMB & MISS & PAST --> DEDUPE[Deduplication + merge sources]
    DEDUPE --> SORT[Priority + sort + task ids]
    SORT --> JSON[Structured JSON response]
    JSON --> FE
    FE --> UI[Task cards, filters, confirm flags, mark completed, CSV/Markdown export]
```

## Extraction pipeline

1. **Split** input into non-empty notice lines, keeping original text and
   0-based `source_index`.
2. **Extract**
   - `mode=model`: Fireworks API (`FIREWORKS_MODEL=auto`, key server-side in
     `FIREWORKS_API_KEY`) with a strict JSON prompt.
   - `mode=offline`: regex/heuristic subject, title and date extraction.
   - `mode=auto`: model when key is set, offline fallback on missing key or any
     model failure; response `mode` reports what actually ran.
3. **Reconcile** model output against the source:
   - `source_line` must match the input line (excerpt validation).
   - `backend/dates.py` is authoritative for dates; vague phrases are never
     resolved to a guessed date.
4. **Deduplicate** using normalized token similarity + same deadline/subject;
   merge `merged_sources`; keep conflicting-date notices separate with a
   warning.
5. **Order & score**: resolved by date ascending, then past, ambiguous, missing;
   priority from days remaining (`high` ≤2, `medium` ≤7, `low` >7, `unknown`).
6. **Return** JSON matching `docs/api.md`.

## Fireworks Nexus integration

- **Build time:** the backend, tests and docs were written in OpenCode running
  on Nexus Auto (`nexus-fireworks/auto`), with Nexus configured for Fireworks
  open-weights only.
- **Runtime:** `backend/fireworks_client.py` calls
  `https://api.fireworks.ai/inference/v1/chat/completions` with model `auto`
  and `FIREWORKS_API_KEY` read from the server environment. The key is never
  sent to the frontend or logged.
- **Demo safety:** offline mode means the live demo still works if the network
  or API key is unavailable; the UI labels which mode produced the result.
