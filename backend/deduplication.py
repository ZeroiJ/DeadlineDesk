"""Duplicate announcement detection, merging, priority and ordering."""

from __future__ import annotations

import re
from datetime import date

from backend.models import SourceRef, Task, TaskDraft

STOPWORDS = {
    "a", "an", "the", "is", "are", "was", "were", "be", "been", "to", "of", "in", "on", "at",
    "by", "for", "and", "or", "with", "from", "this", "that", "it", "as", "will", "shall",
    "please", "kindly", "note", "notice", "reminder", "remind", "all", "students", "student",
    "dear", "guys", "everyone", "today", "urgent", "important", "due", "deadline", "last",
    "date", "final", "submit", "submission", "submitted", "submitting", "before", "till",
    "until", "must", "should", "your", "you", "we", "our", "have", "has", "do", "not", "no",
    "am", "pm", "ok", "okay", "thanks", "thank",
}

_MONTH_WORDS = {
    "jan", "january", "feb", "february", "mar", "march", "apr", "april", "may", "jun", "june",
    "jul", "july", "aug", "august", "sep", "sept", "september", "oct", "october", "nov",
    "november", "dec", "december",
}


def _normalize(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


def tokenize(text: str) -> set[str]:
    tokens: set[str] = set()
    for raw in _normalize(text).split():
        if raw.isdigit() or raw in _MONTH_WORDS or raw in STOPWORDS:
            continue
        token = raw
        if len(token) > 4 and token.endswith("s") and not token.endswith("ss"):
            token = token[:-1]
        if len(token) > 1:
            tokens.add(token)
    return tokens


def jaccard(a: set[str], b: set[str]) -> float:
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


def _same_subject(a: TaskDraft, b: TaskDraft) -> bool:
    sa, sb = a.subject.strip().lower(), b.subject.strip().lower()
    return bool(sa and sb and sa == sb and sa != "general")


def _resolved(draft: TaskDraft) -> bool:
    return draft.deadline_status in ("resolved", "past") and draft.deadline is not None


def duplicate_relationship(a: TaskDraft, b: TaskDraft) -> str:
    """Return 'duplicate', 'conflict' or 'distinct'."""
    ta, tb = tokenize(a.title), tokenize(b.title)
    sim = jaccard(ta, tb)
    overlap = len(ta & tb) / min(len(ta), len(tb)) if ta and tb else 0.0
    shared_tokens = len(ta & tb)
    same_subject = _same_subject(a, b)

    a_res, b_res = _resolved(a), _resolved(b)

    if a_res and b_res:
        if a.deadline == b.deadline:
            if sim >= 0.5 or (same_subject and shared_tokens >= 2 and overlap >= 0.4):
                return "duplicate"
            return "distinct"
        # Same deadline wording but different dates: rescheduled/conflicting.
        if sim >= 0.6 or (same_subject and shared_tokens >= 2 and overlap >= 0.5):
            return "conflict"
        return "distinct"

    if a_res != b_res:
        # One announcement has a firm date, the other is vague — merge only
        # when wording is nearly identical (same task, updated info).
        return "duplicate" if sim >= 0.75 and (same_subject or sim >= 0.85) else "distinct"

    # Both unresolved (ambiguous/missing).
    if sim >= 0.7 and (same_subject or sim >= 0.85):
        return "duplicate"
    return "distinct"


def _merge_pair(primary: TaskDraft, other: TaskDraft) -> TaskDraft:
    if _resolved(other) and not _resolved(primary):
        primary, other = other, primary

    sources = [SourceRef(index=primary.source_index, line=primary.source_line)]
    sources.extend(primary.merged_sources)
    sources.append(SourceRef(index=other.source_index, line=other.source_line))
    sources.extend(other.merged_sources)

    # Deduplicate by index, preserve order.
    unique: list[SourceRef] = []
    seen: set[int] = set()
    for ref in sources:
        if ref.index not in seen:
            seen.add(ref.index)
            unique.append(ref)

    merged = primary.model_copy(deep=True)
    merged.source_index = unique[0].index
    merged.source_line = unique[0].line
    merged.merged_sources = unique[1:]
    # Fill gaps from the duplicate source.
    if merged.subject == "General" and other.subject != "General":
        merged.subject = other.subject
    if merged.deadline is None and other.deadline is not None:
        merged.deadline = other.deadline
        merged.deadline_text = other.deadline_text
        merged.deadline_status = other.deadline_status
        merged.ambiguity_reason = other.ambiguity_reason
    if merged.deadline_time is None and other.deadline_time is not None:
        merged.deadline_time = other.deadline_time
    if len(other.title) > len(merged.title) and len(other.title) <= 120:
        merged.title = other.title
    merged.needs_confirmation = merged.needs_confirmation and other.needs_confirmation
    return merged


def deduplicate(drafts: list[TaskDraft]) -> tuple[list[TaskDraft], int, list[str]]:
    merged: list[TaskDraft] = []
    warnings: list[str] = []
    duplicates_merged = 0

    for draft in sorted(drafts, key=lambda d: d.source_index):
        match_idx: int | None = None
        for i, existing in enumerate(merged):
            rel = duplicate_relationship(existing, draft)
            if rel == "duplicate":
                match_idx = i
                break
            if rel == "conflict":
                warnings.append(
                    f"Possible duplicate with conflicting deadlines kept separate: "
                    f"line {existing.source_index} ({existing.deadline}) vs line {draft.source_index} ({draft.deadline})."
                )
        if match_idx is None:
            merged.append(draft)
        else:
            merged[match_idx] = _merge_pair(merged[match_idx], draft)
            duplicates_merged += 1

    return merged, duplicates_merged, warnings


def compute_priority(deadline: str | None, status: str, today: date) -> str:
    if status != "resolved" or not deadline:
        return "unknown"
    try:
        days_left = (date.fromisoformat(deadline) - today).days
    except ValueError:
        return "unknown"
    if days_left <= 2:
        return "high"
    if days_left <= 7:
        return "medium"
    return "low"


def finalize_tasks(drafts: list[TaskDraft], today: date) -> tuple[list[Task], int, list[str]]:
    merged, duplicates_merged, warnings = deduplicate(drafts)

    group_order = {"resolved": 0, "past": 1, "ambiguous": 2, "missing": 3}

    def sort_key(draft: TaskDraft) -> tuple:
        group = group_order.get(draft.deadline_status, 4)
        if draft.deadline_status == "resolved" and draft.deadline:
            return (group, draft.deadline, draft.deadline_time or "99:99", draft.source_index)
        if draft.deadline_status == "past" and draft.deadline:
            return (group, draft.deadline, draft.source_index)
        return (group, "", draft.source_index)

    ordered = sorted(merged, key=sort_key)
    tasks: list[Task] = []
    for i, draft in enumerate(ordered, start=1):
        tasks.append(
            Task(
                id=f"task-{i}",
                title=draft.title,
                subject=draft.subject,
                deadline=draft.deadline,
                deadline_time=draft.deadline_time,
                deadline_text=draft.deadline_text,
                deadline_status=draft.deadline_status,
                ambiguity_reason=draft.ambiguity_reason,
                needs_confirmation=draft.needs_confirmation,
                priority=compute_priority(draft.deadline, draft.deadline_status, today),  # type: ignore[arg-type]
                source_index=draft.source_index,
                source_line=draft.source_line,
                merged_sources=draft.merged_sources,
            )
        )
    return tasks, duplicates_merged, warnings
