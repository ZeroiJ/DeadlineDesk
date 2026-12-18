import json
from datetime import date

import httpx
import pytest

from backend.deduplication import finalize_tasks
from backend.extractor import extract
from backend.fireworks_client import FireworksClient, FireworksError

TODAY = date(2026, 12, 18)


def make_client(tasks_payload, status_code=200, raw_content=None):
    def handler(request: httpx.Request) -> httpx.Response:
        if status_code >= 400:
            return httpx.Response(status_code, text="upstream exploded")
        content = raw_content if raw_content is not None else json.dumps({"tasks": tasks_payload})
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"role": "assistant", "content": content}}],
                "usage": {"total_tokens": 100},
            },
        )

    return FireworksClient(api_key="test-key", model="auto", transport=httpx.MockTransport(handler))


@pytest.mark.anyio
async def test_model_mode_extracts_and_validates():
    text = "Maths assignment due 20 Dec\nPhysics record due tomorrow\nChemistry exam on 22/12/2026"
    client = make_client(
        [
            {
                "title": "Submit Maths assignment",
                "subject": "Mathematics",
                "deadline": "2026-12-20",
                "deadline_text": "20 Dec",
                "deadline_status": "resolved",
                "source_index": 0,
                "source_line": "Maths assignment due 20 Dec",
            },
            {
                "title": "Submit Physics record",
                "subject": "Physics",
                # Model tries to guess tomorrow -> must be forced ambiguous.
                "deadline": "2026-12-19",
                "deadline_text": "tomorrow",
                "deadline_status": "resolved",
                "ambiguity_reason": None,
                "source_index": 1,
                "source_line": "Physics record due tomorrow",
            },
            {
                "title": "Chemistry exam",
                "subject": "Chemistry",
                "deadline": "2026-12-22",
                "deadline_text": "22/12/2026",
                "deadline_status": "resolved",
                "source_index": 2,
                "source_line": "Chemistry exam on 22/12/2026",
            },
        ]
    )
    drafts, mode, model_id, warnings = await extract(text, TODAY, mode="model", client=client)
    assert mode == "fireworks-auto"
    assert model_id == "auto"
    tasks, _, _ = finalize_tasks(drafts, TODAY)

    physics = next(t for t in tasks if t.subject == "Physics")
    assert physics.deadline_status == "ambiguous"
    assert physics.deadline is None
    assert physics.needs_confirmation is True
    assert physics.deadline_text == "tomorrow"

    maths = next(t for t in tasks if t.subject == "Mathematics")
    assert maths.title == "Submit Maths assignment"
    assert maths.deadline == "2026-12-20"


@pytest.mark.anyio
async def test_model_hallucinated_excerpt_is_dropped():
    text = "Maths assignment due 20 Dec"
    client = make_client(
        [
            {
                "title": "Submit Maths assignment",
                "subject": "Mathematics",
                "deadline": "2026-12-20",
                "deadline_text": "20 Dec",
                "deadline_status": "resolved",
                "source_index": 0,
                "source_line": "Maths assignment due 25 Dec",  # does not match input
            }
        ]
    )
    with pytest.raises(FireworksError):
        await extract(text, TODAY, mode="model", client=client)


@pytest.mark.anyio
async def test_model_ungrounded_date_phrase_is_ignored():
    text = "Submit assignment by 20.12.2026"  # format offline parser does not cover
    client = make_client(
        [
            {
                "title": "Submit assignment",
                "subject": "Mathematics",
                "deadline": "2026-12-20",
                "deadline_text": "20.12.2026",
                "deadline_status": "resolved",
                "source_index": 0,
                "source_line": "Submit assignment by 20.12.2026",
            },
            {
                "title": "Bogus",
                "subject": "General",
                "deadline": "2026-12-21",
                "deadline_text": "21 Dec",  # not in source -> rejected as resolved
                "deadline_status": "resolved",
                "source_index": 0,
                "source_line": "Submit assignment by 20.12.2026",
            },
        ]
    )
    drafts, mode, _, warnings = await extract(text, TODAY, mode="model", client=client)
    assert mode == "fireworks-auto"
    assert len(drafts) == 1
    assert drafts[0].deadline == "2026-12-20"
    assert drafts[0].deadline_status == "resolved"
    assert any("not grounded" in w for w in warnings)


@pytest.mark.anyio
async def test_auto_mode_falls_back_to_offline_on_api_error():
    text = "Maths assignment due 20 Dec"
    client = make_client([], status_code=500)
    drafts, mode, model_id, warnings = await extract(text, TODAY, mode="auto", client=client)
    assert mode == "offline-heuristic"
    assert model_id is None
    assert len(drafts) == 1
    assert any("fell back to offline" in w for w in warnings)


@pytest.mark.anyio
async def test_auto_mode_falls_back_on_invalid_json():
    text = "Maths assignment due 20 Dec"
    client = make_client([], raw_content="not json at all")
    drafts, mode, _, warnings = await extract(text, TODAY, mode="auto", client=client)
    assert mode == "offline-heuristic"
    assert len(drafts) == 1
    assert any("fell back to offline" in w for w in warnings)


@pytest.mark.anyio
async def test_strict_model_mode_raises_without_key(monkeypatch):
    monkeypatch.delenv("FIREWORKS_API_KEY", raising=False)
    client = FireworksClient()
    with pytest.raises(FireworksError):
        await extract("Maths assignment due 20 Dec", TODAY, mode="model", client=client)
