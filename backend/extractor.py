"""Notice extraction: Fireworks `auto` model mode + deterministic offline fallback.

Both modes produce TaskDraft objects that then pass through the same
reconciliation (deterministic date safety net) and deduplication pipeline.
"""

from __future__ import annotations

import json
import re
from datetime import date

from backend.dates import DeadlineInfo, resolve_deadline
from backend.fireworks_client import FireworksClient, FireworksError
from backend.models import TaskDraft

SUBJECT_KEYWORDS: dict[str, list[str]] = {
    "Mathematics": ["maths", "math", "mathematics", "algebra", "calculus", "geometry", "trigonometry"],
    "Physics": ["physics", "phy"],
    "Chemistry": ["chemistry", "chem"],
    "Biology": ["biology", "bio", "botany", "zoology"],
    "English": ["english", "grammar", "literature"],
    "Hindi": ["hindi"],
    "Computer Science": ["computer science", "programming", "python", "java", "javascript", "dsa", "data structures", "dbms", "operating systems", "networks", "coding", "cs"],
    "Electronics": ["electronics", "circuits", "signals"],
    "Mechanical": ["mechanical", "thermodynamics", "fluid mechanics"],
    "Civil": ["civil", "surveying"],
    "Economics": ["economics", "economy"],
    "Accountancy": ["accountancy", "accounts", "accounting"],
    "Business Studies": ["business studies", "business"],
    "History": ["history"],
    "Geography": ["geography"],
    "Political Science": ["political science", "polity", "civics"],
    "Environmental Science": ["environmental science", "environmental", "evs"],
    "Law": ["law", "legal", "constitution"],
    "Event": ["fest", "event", "workshop", "seminar", "competition", "quiz", "hackathon", "sports", "cultural"],
    "Administration": ["fees", "fee", "scholarship", "registration", "form", "hall ticket", "id card", "library", "hostel", "attendance"],
}

_SUBJECT_LINE_RE = re.compile(r"(?:subject|sub)\s*[:\-]\s*([A-Za-z][A-Za-z &]{1,40})", re.IGNORECASE)
_BULLET_RE = re.compile(r"^[\s\-\*\u2022\u25cf\u25aa\u25e6>]+")
_EMOJI_RE = re.compile(r"[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F\u200D]+")


def clean_line(line: str) -> str:
    text = _BULLET_RE.sub("", line.strip())
    text = _EMOJI_RE.sub("", text)
    return re.sub(r"\s+", " ", text).strip()


def split_notice_lines(text: str) -> list[tuple[int, str]]:
    """Return (index, original line) for each non-empty line."""
    lines: list[tuple[int, str]] = []
    for raw in text.splitlines():
        if raw.strip():
            lines.append((len(lines), raw.strip()))
    return lines


def detect_subject(line: str) -> str:
    explicit = _SUBJECT_LINE_RE.search(line)
    if explicit:
        candidate = re.sub(r"\s+", " ", explicit.group(1)).strip(" -")
        if candidate:
            return candidate.title()
    lowered = line.lower()
    best_subject = "General"
    best_score = 0
    for subject, keywords in SUBJECT_KEYWORDS.items():
        score = 0
        for keyword in keywords:
            if re.search(rf"\b{re.escape(keyword)}\b", lowered):
                score += 1
        if score > best_score:
            best_score = score
            best_subject = subject
    return best_subject


def make_title(line: str, max_len: int = 110) -> str:
    title = clean_line(line)
    if len(title) > max_len:
        title = title[: max_len - 1].rstrip() + "…"
    return title or line.strip()[:max_len]


def draft_from_line(index: int, line: str, today: date) -> TaskDraft:
    info = resolve_deadline(line, today)
    return TaskDraft(
        title=make_title(line),
        subject=detect_subject(line),
        deadline=info.deadline,
        deadline_time=info.deadline_time,
        deadline_text=info.deadline_text,
        deadline_status=info.status,  # type: ignore[arg-type]
        ambiguity_reason=info.ambiguity_reason,
        needs_confirmation=info.needs_confirmation,
        source_index=index,
        source_line=line,
    )


def extract_offline(text: str, today: date) -> list[TaskDraft]:
    return [draft_from_line(i, line, today) for i, line in split_notice_lines(text)]


# --------------------------------------------------------------------------
# Fireworks model mode
# --------------------------------------------------------------------------

SYSTEM_PROMPT = """You extract actionable deadlines from messy college notices (WhatsApp/Telegram/email forwards) for a student.
Today's date is {today}.

Return ONLY a JSON object of the form:
{{"tasks": [{{"title": "...", "subject": "...", "deadline": "YYYY-MM-DD or null", "deadline_text": "verbatim phrase or null", "deadline_status": "resolved|ambiguous|missing", "ambiguity_reason": "short reason or null", "source_index": 0, "source_line": "verbatim notice line"}}]}}

Rules:
- deadline must be a calendar date ONLY when the notice states an explicit calendar date (e.g. "20 Dec", "20/12/2026", "2026-12-20"). Otherwise deadline is null.
- NEVER convert vague or relative dates (tomorrow, today, kaal/kal, next week, next Friday, this weekend, ASAP, soon, end of month) into a calendar date. Mark them deadline_status "ambiguous", deadline null, and explain why in ambiguity_reason.
- If no deadline is mentioned at all, use deadline_status "missing", deadline null.
- One notice line can contain multiple tasks with distinct deadlines; split them. Otherwise emit one task per notice line.
- Copy source_line and deadline_text verbatim from the input. source_index must be the integer index shown next to that line.
- Ignore greetings, signatures, emojis-only lines, and lines with no actionable task.
- Do not invent tasks, subjects, dates, or source lines that are not in the input.
- title: short, specific action (<= 80 chars). subject: e.g. Mathematics, Physics, Computer Science, Administration, Event, General."""


def _strip_code_fences(text: str) -> str:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```[a-zA-Z0-9_-]*\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    return cleaned.strip()


def _parse_json_object(text: str) -> dict:
    cleaned = _strip_code_fences(text)
    try:
        data = json.loads(cleaned)
    except json.JSONDecodeError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start == -1 or end <= start:
            raise ValueError("Model response did not contain a JSON object") from None
        try:
            data = json.loads(cleaned[start : end + 1])
        except json.JSONDecodeError as exc:
            raise ValueError(f"Model response was not valid JSON: {exc}") from None
    if not isinstance(data, dict):
        raise ValueError("Model response JSON was not an object")
    return data


def _norm_for_match(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s]", " ", text.lower())).strip()


def _excerpt_in_source(excerpt: str, source: str) -> bool:
    a, b = _norm_for_match(excerpt), _norm_for_match(source)
    if not a or not b:
        return False
    return a in b or b in a


def _reconcile_model_task(raw: dict, lines: list[tuple[int, str]], today: date, warnings: list[str]) -> TaskDraft | None:
    by_index = dict(lines)
    raw_index = raw.get("source_index")
    source_index: int | None = raw_index if isinstance(raw_index, int) and raw_index in by_index else None

    raw_source = raw.get("source_line")
    raw_source = raw_source.strip() if isinstance(raw_source, str) else ""

    if source_index is None and raw_source:
        for idx, line in lines:
            if _excerpt_in_source(raw_source, line):
                source_index = idx
                break
    if source_index is None:
        warnings.append("Dropped a model task whose source_index/source_line did not match any notice line.")
        return None

    canonical_line = by_index[source_index]
    if raw_source and not _excerpt_in_source(raw_source, canonical_line):
        warnings.append(
            f"Dropped a model task for line {source_index}: its source_line excerpt did not match the input."
        )
        return None

    # Deterministic safety net: our own parser is authoritative for dates.
    info = resolve_deadline(canonical_line, today)

    model_status = str(raw.get("deadline_status") or "").strip().lower()
    model_deadline = raw.get("deadline")
    model_reason = raw.get("ambiguity_reason")
    raw_deadline_text = raw.get("deadline_text")
    excerpt = raw_deadline_text.strip() if isinstance(raw_deadline_text, str) else ""
    excerpt_grounded = bool(excerpt) and _excerpt_in_source(excerpt, canonical_line)

    if excerpt_grounded:
        # The model says THIS task's deadline is stated by this phrase.
        # Resolve the phrase itself so split tasks on one line can carry
        # different dates (e.g. "exam on 20 Dec, report due 22 Dec").
        excerpt_info = resolve_deadline(excerpt, today)
        if excerpt_info.status in ("resolved", "past"):
            info = DeadlineInfo(
                status=excerpt_info.status,
                deadline=excerpt_info.deadline,
                deadline_text=excerpt,
                deadline_time=info.deadline_time or excerpt_info.deadline_time,
                ambiguity_reason=excerpt_info.ambiguity_reason,
            )
        elif excerpt_info.status == "ambiguous":
            info = DeadlineInfo(
                status="ambiguous",
                deadline=None,
                deadline_text=excerpt,
                deadline_time=info.deadline_time,
                ambiguity_reason=(
                    model_reason.strip()
                    if isinstance(model_reason, str) and model_reason.strip()
                    else excerpt_info.ambiguity_reason
                ),
            )

    status = info.status
    deadline = info.deadline
    deadline_text = info.deadline_text
    ambiguity_reason = info.ambiguity_reason
    needs_confirmation = info.needs_confirmation

    if status == "missing":
        if model_status == "resolved" and isinstance(model_deadline, str):
            # Date format our parser does not cover: accept only if the
            # verbatim date phrase really appears in the source line and the
            # ISO date is a valid calendar date.
            try:
                parsed = date.fromisoformat(model_deadline)
            except ValueError:
                parsed = None
            if parsed and excerpt_grounded:
                deadline = parsed.isoformat()
                deadline_text = excerpt
                if parsed < today:
                    status = "past"
                    needs_confirmation = True
                    ambiguity_reason = (
                        f"Date {deadline} has already passed relative to today ({today.isoformat()}); "
                        "verify with sender."
                    )
                else:
                    status = "resolved"
                    needs_confirmation = False
                    ambiguity_reason = None
            else:
                warnings.append(
                    f"Dropped a model task for line {source_index}: its resolved date was not grounded in the source text."
                )
                return None
        elif model_status == "ambiguous":
            status = "ambiguous"
            deadline = None
            deadline_text = excerpt or None
            needs_confirmation = True
            ambiguity_reason = (
                model_reason.strip()
                if isinstance(model_reason, str) and model_reason.strip()
                else "Deadline is vague/relative; confirm with sender."
            )

    title = raw.get("title")
    title = re.sub(r"\s+", " ", title).strip() if isinstance(title, str) else ""
    if not title:
        title = make_title(canonical_line)
    title = title[:120]

    subject = raw.get("subject")
    subject = re.sub(r"\s+", " ", subject).strip() if isinstance(subject, str) else ""
    if not subject:
        subject = detect_subject(canonical_line)
    subject = subject[:60]

    return TaskDraft(
        title=title,
        subject=subject,
        deadline=deadline,
        deadline_time=info.deadline_time,
        deadline_text=deadline_text,
        deadline_status=status,  # type: ignore[arg-type]
        ambiguity_reason=ambiguity_reason,
        needs_confirmation=needs_confirmation,
        source_index=source_index,
        source_line=canonical_line,
    )


async def extract_with_model(
    text: str,
    today: date,
    client: FireworksClient | None = None,
    warnings: list[str] | None = None,
) -> list[TaskDraft]:
    warnings = warnings if warnings is not None else []
    client = client or FireworksClient()
    lines = split_notice_lines(text)
    if not lines:
        return []

    numbered = "\n".join(f"[{idx}] {line}" for idx, line in lines)
    content = await client.complete_json(
        SYSTEM_PROMPT.format(today=today.isoformat()),
        f"Notices:\n{numbered}",
    )
    data = _parse_json_object(content)
    raw_tasks = data.get("tasks")
    if not isinstance(raw_tasks, list):
        raise ValueError("Model JSON did not contain a 'tasks' list")
    if not raw_tasks:
        raise ValueError("Model returned zero tasks for non-empty input")

    drafts: list[TaskDraft] = []
    seen_keys: set[tuple[int, str]] = set()
    for raw in raw_tasks:
        if not isinstance(raw, dict):
            continue
        draft = _reconcile_model_task(raw, lines, today, warnings)
        if draft is None:
            continue
        key = (draft.source_index, draft.title.lower())
        if key in seen_keys:
            continue
        seen_keys.add(key)
        drafts.append(draft)
    if not drafts:
        raise ValueError("Model returned no valid tasks after validation")
    return drafts


async def extract(
    text: str,
    today: date,
    mode: str = "auto",
    client: FireworksClient | None = None,
) -> tuple[list[TaskDraft], str, str | None, list[str]]:
    """Return (drafts, actual_mode, model_id, warnings).

    actual_mode is "fireworks-auto" or "offline-heuristic".
    Raises FireworksError in strict "model" mode when the call fails.
    """
    warnings: list[str] = []
    client = client or FireworksClient()

    if mode == "offline":
        return extract_offline(text, today), "offline-heuristic", None, warnings

    if mode == "model":
        if not client.configured:
            raise FireworksError("FIREWORKS_API_KEY is not set on the server; mode='model' requires it")
        try:
            drafts = await extract_with_model(text, today, client, warnings)
        except (FireworksError, ValueError) as exc:
            raise FireworksError(str(exc)) from exc
        return drafts, "fireworks-auto", client.model, warnings

    # mode == "auto"
    if not client.configured:
        warnings.append("FIREWORKS_API_KEY is not set on the server; used offline heuristic extraction.")
        return extract_offline(text, today), "offline-heuristic", None, warnings

    try:
        drafts = await extract_with_model(text, today, client, warnings)
        return drafts, "fireworks-auto", client.model, warnings
    except (FireworksError, ValueError) as exc:
        warnings.append(
            f"Fireworks model extraction failed ({type(exc).__name__}: {exc}); fell back to offline heuristic extraction."
        )
        return extract_offline(text, today), "offline-heuristic", None, warnings
