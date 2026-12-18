from datetime import date

from backend.deduplication import finalize_tasks
from backend.extractor import extract_offline

TODAY = date(2026, 12, 18)


def test_duplicates_are_merged_and_sources_preserved():
    text = "\n".join(
        [
            "Maths assignment (Unit 3 integrals) due 20 Dec, submit by 5 pm in room 204.",
            "Reminder: Maths assignment deadline 20/12/2026 - late submissions not accepted.",
            "Physics lab record has to be submitted tomorrow before 4 pm.",
            "Physics lab record submission reminder: submit the record tomorrow before 4 pm.",
        ]
    )
    drafts = extract_offline(text, TODAY)
    tasks, merged_count, warnings = finalize_tasks(drafts, TODAY)
    assert merged_count == 2
    assert len(tasks) == 2
    assert warnings == []

    maths = next(t for t in tasks if t.subject == "Mathematics")
    assert maths.deadline == "2026-12-20"
    assert maths.deadline_time == "17:00"
    assert maths.source_index == 0
    assert [s.index for s in maths.merged_sources] == [1]

    physics = next(t for t in tasks if t.subject == "Physics")
    assert physics.deadline_status == "ambiguous"
    assert physics.deadline is None
    assert sorted([physics.source_index] + [s.index for s in physics.merged_sources]) == [2, 3]


def test_conflicting_deadlines_are_not_merged():
    text = "\n".join(
        [
            "Maths assignment due 20 Dec",
            "Maths assignment due 22 Dec (date changed)",
        ]
    )
    tasks, merged_count, warnings = finalize_tasks(extract_offline(text, TODAY), TODAY)
    assert merged_count == 0
    assert len(tasks) == 2
    assert any("conflicting deadlines" in w.lower() for w in warnings)


def test_distinct_tasks_same_subject_same_day_stay_separate():
    text = "\n".join(
        [
            "Maths assignment due 20 Dec",
            "Maths test due 20 Dec",
        ]
    )
    tasks, merged_count, _ = finalize_tasks(extract_offline(text, TODAY), TODAY)
    assert merged_count == 0
    assert len(tasks) == 2


def test_priority_and_sort_order():
    text = "\n".join(
        [
            "History essay due 2027-01-05",
            "Chemistry exam on 22 December 2026",
            "Maths assignment due 20 Dec",
            "Physics record due tomorrow",
            "Bring notebooks",
            "Attendance meeting by 15 Dec",
        ]
    )
    tasks, _, _ = finalize_tasks(extract_offline(text, TODAY), TODAY)
    statuses = [t.deadline_status for t in tasks]
    assert statuses == ["resolved", "resolved", "resolved", "past", "ambiguous", "missing"]
    deadlines = [t.deadline for t in tasks[:3]]
    assert deadlines == ["2026-12-20", "2026-12-22", "2027-01-05"]
    assert tasks[0].priority == "high"
    assert tasks[1].priority == "medium"
    assert tasks[2].priority == "low"
    assert tasks[3].priority == "unknown"
    assert tasks[4].priority == "unknown"
    assert [t.id for t in tasks] == [f"task-{i}" for i in range(1, len(tasks) + 1)]
