"""Deterministic date parsing and ambiguity detection.

This module is the safety net under the LLM: it is the only place that
decides whether a date in a notice is *resolved*, *ambiguous*, *missing*
or *past*. The model may suggest a title/subject, but it can never turn a
vague phrase ("tomorrow", "kaal", "next week", "ASAP") into a guessed date.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date

MONTHS: dict[str, int] = {
    "jan": 1, "january": 1,
    "feb": 2, "february": 2,
    "mar": 3, "march": 3,
    "apr": 4, "april": 4,
    "may": 5,
    "jun": 6, "june": 6,
    "jul": 7, "july": 7,
    "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}

_MONTH_RE = (
    r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|"
    r"jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
)

# Order matters only within the same start position; candidates are sorted by
# position so the earliest date mentioned in the line wins.
_ISO_RE = re.compile(r"\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b")
_DMY_RE = re.compile(r"\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2}|\d{2})\b")
# Date ranges: "18-20 Dec" / "18 to 20 December" -> deadline is the end date.
_DM_RANGE_RE = re.compile(
    rf"\b(\d{{1,2}})(?:st|nd|rd|th)?\s*(?:-|–|to)\s*(\d{{1,2}})(?:st|nd|rd|th)?\s+"
    rf"(?:of\s+)?({_MONTH_RE})\b\.?,?\s*(20\d{{2}})?\b",
    re.IGNORECASE,
)
_MD_RANGE_RE = re.compile(
    rf"\b({_MONTH_RE})\s+(\d{{1,2}})(?:st|nd|rd|th)?\s*(?:-|–|to)\s*"
    rf"(\d{{1,2}})(?:st|nd|rd|th)?\b\.?,?\s*(20\d{{2}})?\b",
    re.IGNORECASE,
)
_DM_RE = re.compile(
    rf"\b(\d{{1,2}})(?:st|nd|rd|th)?\s+(?:of\s+)?({_MONTH_RE})\b\.?,?\s*(20\d{{2}})?\b",
    re.IGNORECASE,
)
_MD_RE = re.compile(
    rf"\b({_MONTH_RE})\s+(\d{{1,2}})(?:st|nd|rd|th)?\b\.?,?\s*(20\d{{2}})?\b",
    re.IGNORECASE,
)

_AMBIGUOUS_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(?:kaal|kal)\b", re.IGNORECASE), "Hindi 'kaal/kal' can mean yesterday or tomorrow"),
    (re.compile(r"\b(?:day\s+after\s+tomorrow|parso|parson)\b", re.IGNORECASE), "relative day phrase"),
    (re.compile(r"\b(?:tomorrow|today|tonight|yesterday)\b", re.IGNORECASE), "relative day phrase"),
    (re.compile(r"\b(?:next|this|coming|upcoming)\s+(?:week|month|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b", re.IGNORECASE), "relative week/day phrase"),
    (re.compile(r"\b(?:end\s+of\s+(?:the\s+)?(?:week|month)|month[- ]end|eod|end\s+of\s+(?:the\s+)?day)\b", re.IGNORECASE), "vague end-of-period phrase"),
    (re.compile(r"\b(?:asap|a\.s\.a\.p\.?|soon|shortly|immediately|at\s+the\s+earliest)\b", re.IGNORECASE), "urgency phrase with no date"),
    (re.compile(r"\b(?:within|in|after)\s+(?:\d+|a|an|few|two|three|four|five|six|seven|couple\s+of)\s+(?:days?|weeks?|hours?|months?)\b", re.IGNORECASE), "relative duration phrase"),
    (re.compile(r"\b(?:by|before)\s+(?:evening|morning|afternoon|night|noon|midnight)\b", re.IGNORECASE), "part-of-day phrase"),
]

_TIME_12H_RE = re.compile(r"\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b", re.IGNORECASE)
_TIME_24H_RE = re.compile(r"\b(\d{1,2}):(\d{2})\b")


@dataclass(frozen=True)
class DeadlineInfo:
    status: str  # resolved | ambiguous | missing | past
    deadline: str | None = None  # ISO YYYY-MM-DD when status == "resolved" or "past"
    deadline_text: str | None = None  # raw phrase from the notice
    deadline_time: str | None = None  # HH:MM (24h) when a clock time is present
    ambiguity_reason: str | None = None

    @property
    def needs_confirmation(self) -> bool:
        return self.status != "resolved"


def _parse_ymd(y: int, m: int, d: int) -> date | None:
    try:
        return date(y, m, d)
    except ValueError:
        return None


def _year_from(raw: str | None, today: date) -> int:
    if not raw:
        return today.year
    y = int(raw)
    if y < 100:
        y += 2000
    return y


def _explicit_candidates(line: str, today: date) -> list[tuple[int, date, str, bool]]:
    """Return (position, date, raw_text, year_was_missing)."""
    out: list[tuple[int, date, str, bool]] = []

    for m in _ISO_RE.finditer(line):
        parsed = _parse_ymd(int(m.group(1)), int(m.group(2)), int(m.group(3)))
        if parsed:
            out.append((m.start(), parsed, m.group(0), False))

    for m in _DMY_RE.finditer(line):
        d, mo = int(m.group(1)), int(m.group(2))
        y = _year_from(m.group(3), today)
        parsed = _parse_ymd(y, mo, d)
        if parsed:
            out.append((m.start(), parsed, m.group(0), False))

    for m in _DM_RANGE_RE.finditer(line):
        d, mo = int(m.group(2)), MONTHS[m.group(3).lower()]
        y = _year_from(m.group(4), today)
        parsed = _parse_ymd(y, mo, d)
        if parsed:
            out.append((m.start(), parsed, m.group(0), m.group(4) is None))

    for m in _MD_RANGE_RE.finditer(line):
        mo, d = MONTHS[m.group(1).lower()], int(m.group(3))
        y = _year_from(m.group(4), today)
        parsed = _parse_ymd(y, mo, d)
        if parsed:
            out.append((m.start(), parsed, m.group(0), m.group(4) is None))

    for m in _DM_RE.finditer(line):
        d, mo = int(m.group(1)), MONTHS[m.group(2).lower()]
        y = _year_from(m.group(3), today)
        parsed = _parse_ymd(y, mo, d)
        if parsed:
            out.append((m.start(), parsed, m.group(0), m.group(3) is None))

    for m in _MD_RE.finditer(line):
        mo, d = MONTHS[m.group(1).lower()], int(m.group(2))
        y = _year_from(m.group(3), today)
        parsed = _parse_ymd(y, mo, d)
        if parsed:
            out.append((m.start(), parsed, m.group(0), m.group(3) is None))

    out.sort(key=lambda item: (item[0], -len(item[2])))
    return out


def extract_time(line: str) -> str | None:
    m = _TIME_12H_RE.search(line)
    if m:
        hour = int(m.group(1))
        minute = int(m.group(2) or 0)
        if 1 <= hour <= 12 and 0 <= minute <= 59:
            suffix = m.group(3).lower()
            if suffix == "am":
                hour = 0 if hour == 12 else hour
            else:
                hour = 12 if hour == 12 else hour + 12
            return f"{hour:02d}:{minute:02d}"
    m = _TIME_24H_RE.search(line)
    if m:
        hour, minute = int(m.group(1)), int(m.group(2))
        if 0 <= hour <= 23 and 0 <= minute <= 59:
            return f"{hour:02d}:{minute:02d}"
    return None


def find_ambiguous_phrase(line: str) -> tuple[str, str] | None:
    """Return (matched_text, explanation) for the first vague date phrase."""
    best: tuple[int, str, str] | None = None
    for pattern, explanation in _AMBIGUOUS_PATTERNS:
        m = pattern.search(line)
        if m and (best is None or m.start() < best[0]):
            best = (m.start(), m.group(0), explanation)
    if best is None:
        return None
    return best[1], best[2]


def resolve_deadline(line: str, today: date) -> DeadlineInfo:
    """Resolve the deadline for a single source line, deterministically."""
    time_str = extract_time(line)
    candidates = _explicit_candidates(line, today)

    if candidates:
        pos, parsed, raw, year_missing = candidates[0]
        # A yearless date that is already in the past is NOT rolled forward:
        # that would be guessing the year. Flag it for confirmation instead.
        if parsed < today:
            reason = (
                f"Date {parsed.isoformat()} has already passed relative to today "
                f"({today.isoformat()})"
                + (" and the year was not stated" if year_missing else "")
                + "; verify with sender."
            )
            return DeadlineInfo(
                status="past",
                deadline=parsed.isoformat(),
                deadline_text=raw,
                deadline_time=time_str,
                ambiguity_reason=reason,
            )
        return DeadlineInfo(
            status="resolved",
            deadline=parsed.isoformat(),
            deadline_text=raw,
            deadline_time=time_str,
        )

    vague = find_ambiguous_phrase(line)
    if vague:
        matched, explanation = vague
        return DeadlineInfo(
            status="ambiguous",
            deadline=None,
            deadline_text=matched,
            deadline_time=time_str,
            ambiguity_reason=(
                f"Vague/relative date phrase '{matched}' ({explanation}) "
                "cannot be resolved without the notice date; confirm with sender."
            ),
        )

    return DeadlineInfo(
        status="missing",
        deadline=None,
        deadline_text=None,
        deadline_time=time_str,
        ambiguity_reason="No deadline date found in this notice; confirm with sender.",
    )
