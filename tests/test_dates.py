from datetime import date

import pytest

from backend.dates import extract_time, resolve_deadline

TODAY = date(2026, 12, 18)


@pytest.mark.parametrize(
    "line, expected",
    [
        ("History essay due 2027-01-05", "2027-01-05"),
        ("Submit form on 20/12/2026", "2026-12-20"),
        ("Submit form on 20-12-2026", "2026-12-20"),
        ("Submit form on 20.12.2026", "2026-12-20"),
        ("Chemistry exam on 22 December 2026", "2026-12-22"),
        ("Economics quiz on Dec 24", "2026-12-24"),
        ("Fest registration ends 18-20 December", "2026-12-20"),
        ("Last date is 20th Dec", "2026-12-20"),
        ("Assignment due 24th December", "2026-12-24"),
        ("Unit test on the 5th of January 2027", "2027-01-05"),
    ],
)
def test_explicit_dates_resolve(line, expected):
    info = resolve_deadline(line, TODAY)
    assert info.status == "resolved"
    assert info.deadline == expected
    assert info.needs_confirmation is False
    assert info.ambiguity_reason is None


@pytest.mark.parametrize(
    "line, phrase",
    [
        ("Physics record due tomorrow", "tomorrow"),
        ("Return library book by kaal", "kaal"),
        ("Project review next Friday", "next Friday"),
        ("Pay fees ASAP", "ASAP"),
        ("Worksheet due day after tomorrow", "day after tomorrow"),
        ("Complete this within 3 days", "within 3 days"),
        ("Submit by EOD", "EOD"),
        ("Meet me next week", "next week"),
    ],
)
def test_ambiguous_phrases_are_flagged_never_guessed(line, phrase):
    info = resolve_deadline(line, TODAY)
    assert info.status == "ambiguous"
    assert info.deadline is None
    assert info.needs_confirmation is True
    assert phrase.lower() in (info.deadline_text or "").lower()
    assert info.ambiguity_reason and phrase.lower() in info.ambiguity_reason.lower()


def test_past_yearless_date_is_flagged_not_rolled_forward():
    info = resolve_deadline("Attendance meeting by 15 Dec", TODAY)
    assert info.status == "past"
    assert info.deadline == "2026-12-15"
    assert info.needs_confirmation is True
    assert "passed" in (info.ambiguity_reason or "")


def test_earliest_date_in_line_wins_offline():
    info = resolve_deadline("Exam on 20 Dec and lab report due 22 Dec, both compulsory", TODAY)
    assert info.status == "resolved"
    assert info.deadline == "2026-12-20"


def test_explicit_date_beats_vague_phrase_in_same_line():
    info = resolve_deadline("Assignment due tomorrow, hard deadline 20 Dec", TODAY)
    assert info.status == "resolved"
    assert info.deadline == "2026-12-20"


def test_invalid_calendar_date_is_not_resolved():
    info = resolve_deadline("Fees due 31/02/2026", TODAY)
    assert info.status == "missing"
    assert info.deadline is None
    assert info.needs_confirmation is True


def test_missing_deadline():
    info = resolve_deadline("Please bring your notebooks to class", TODAY)
    assert info.status == "missing"
    assert info.deadline is None
    assert info.needs_confirmation is True


@pytest.mark.parametrize(
    "line, expected",
    [
        ("submit by 5 pm", "17:00"),
        ("exam at 10 am", "10:00"),
        ("viva at 12 pm", "12:00"),
        ("class at 12 am", "00:00"),
        ("meeting at 14:30", "14:30"),
        ("upload by 11:59 pm", "23:59"),
        ("submit by 9am", "09:00"),
        ("no time here", None),
    ],
)
def test_extract_time(line, expected):
    assert extract_time(line) == expected
