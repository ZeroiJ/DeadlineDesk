# Date accuracy verification

This document records how DeadlineDesk resolves dates, the exact rules, and
the verified test cases. Everything below is enforced by automated tests
(`tests/test_dates.py`, `tests/test_deduplication.py`, `tests/test_model_mode.py`,
56 tests) and can be re-verified manually with:

```bash
.venv/bin/pytest -q
.venv/bin/python scripts/test_extraction.py --today 2026-12-18            # offline reference
.venv/bin/python scripts/test_extraction.py --today 2026-12-18 --live     # + Fireworks auto agreement
```

Reference date in all examples: **2026-12-18** (`--today`).

## Core rule (the product's standout feature)

> A deadline is only ever a calendar date when the notice **states** a
> calendar date. Vague or relative phrases are flagged `ambiguous` with
> `deadline: null` and a human-readable reason — **never guessed**.

This is enforced deterministically in `backend/dates.py`, which is
authoritative over the LLM: if Fireworks returns a calendar date for a line
whose phrase is vague, the backend forces `ambiguous`. Model tasks are also
excerpt-validated — a resolved date is dropped unless its verbatim date phrase
appears in the source line.

## Verified explicit dates → `resolved`

| Notice phrase | Resolved deadline | Test |
|---|---|---|
| `2027-01-05` (ISO) | 2027-01-05 | ✅ |
| `20/12/2026` | 2026-12-20 | ✅ |
| `20-12-2026` | 2026-12-20 | ✅ |
| `20.12.2026` | 2026-12-20 | ✅ |
| `22 December 2026` | 2026-12-22 | ✅ |
| `24th December` (yearless, future) | 2026-12-24 | ✅ |
| `Dec 24` (yearless, future) | 2026-12-24 | ✅ |
| `20th Dec` | 2026-12-20 | ✅ |
| `the 5th of January 2027` | 2027-01-05 | ✅ |
| `18-20 December` (range → end date) | 2026-12-20 | ✅ |
| `5 pm` → `deadline_time` 17:00 | — | ✅ |
| `11:59 pm` → 23:59, `9am` → 09:00, `14:30` → 14:30 | — | ✅ |

Line-level rules (tested):

- **Earliest date in the line wins**: "Exam on 20 Dec and report due 22 Dec"
  → 2026-12-20 (offline mode emits one task per line).
- **Explicit beats vague in the same line**: "due tomorrow, hard deadline
  20 Dec" → 2026-12-20.
- **Invalid calendar dates are not resolved**: `31/02/2026` → `missing`
  (flagged for confirmation, not coerced).

## Verified vague phrases → `ambiguous`, `deadline: null`

`tomorrow` · `today`/`tonight` · `yesterday` · `day after tomorrow` (and
`parso`) · **`kaal`/`kal`** (flagged specifically because it can mean
*yesterday or tomorrow*) · `next week` · `next Friday` (and next/this/coming
+ any weekday/weekend/month) · `this weekend` · `end of the month` / `EOD` ·
`ASAP` · `soon` · `immediately` · `within 3 days` · `in two weeks` ·
`by evening`

Each returns `needs_confirmation: true` and a reason quoting the phrase, e.g.:

> Vague/relative date phrase 'kaal' (Hindi 'kaal/kal' can mean yesterday or
> tomorrow) cannot be resolved without the notice date; confirm with sender.

## Verified edge case: past dates → `past`

- `15 Dec` when today is 2026-12-18 → status `past`, deadline kept as
  2026-12-15, `needs_confirmation: true`, reason "has already passed … the
  year was not stated".
- **Never rolled forward to next year** — guessing the year is still guessing.
- Priority for `past`/`ambiguous`/`missing` is `unknown` (needs a human
  decision, not a fake urgency score).

## Model-mode safety nets (tested with a mocked Fireworks transport)

| Scenario | Expected behavior | Test |
|---|---|---|
| Model returns a date for "tomorrow" | Forced to `ambiguous`, `deadline: null` | ✅ |
| Model's `source_line` doesn't match the input | Task dropped + warning | ✅ |
| Model resolves a date whose phrase isn't in the line (hallucination) | Task dropped + warning | ✅ |
| Model resolves an uncovered format (`12/22`) with the phrase verbatim in the line | Accepted, `deadline_text: "12/22"` | ✅ |
| One line, two tasks, two different date phrases | Each task gets its own date | ✅ |
| One line, one dated + one vague task | Dated task resolved, vague task stays `ambiguous` | ✅ |
| API error / invalid JSON / zero tasks | `auto` falls back offline (warning); `model` returns 502 | ✅ |

## Live verification record

- **2026-12-18** — Fireworks `auto` (model id `auto`) over the expanded
  `samples/notices.txt` (32 notices): offline reference 29 tasks (3 duplicates
  merged; 17 resolved / 1 past / 11 ambiguous). Live model run split
  multi-deadline lines into separate tasks (34 tasks, 3 merged) and agreed on
  **28/29 source lines** on `(deadline_status, deadline)`; the single
  mismatch was a non-actionable "test postponed, date informed soon" notice
  the model dropped. No vague phrase was resolved to a date.
- Found and fixed during this run: `auto` can route to a reasoning model whose
  reasoning tokens count against `max_tokens`; the default was raised
  4096 → 16384 (`FIREWORKS_MAX_TOKENS`) so larger notice batches return JSON
  instead of empty content.

## Assumptions (documented, deliberate)

1. `DD/MM/YYYY` for slash/dash/dot dates — Indian college context.
   (`20/12/2026` = 20 Dec, not 12 Dec 2020-style US order.)
2. Yearless dates use the current year; if that lands in the past they are
   flagged `past` rather than moved to next year.
3. Date ranges use the **end** date (the actual deadline).
4. Input is one notice per line; blank lines are skipped when assigning
   `source_index`.
