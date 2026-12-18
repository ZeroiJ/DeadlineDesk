from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.main import app

client = TestClient(app)
ROOT = Path(__file__).resolve().parent.parent


def test_health():
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["model"] == "auto" or isinstance(body["model"], str)
    assert isinstance(body["model_configured"], bool)


def test_samples_endpoint_returns_demo_text():
    r = client.get("/api/samples")
    assert r.status_code == 200
    assert "Maths assignment" in r.json()["text"]


def test_extract_offline_on_samples():
    text = (ROOT / "samples" / "notices.txt").read_text(encoding="utf-8")
    r = client.post("/api/extract", json={"text": text, "today": "2026-12-18", "mode": "offline"})
    assert r.status_code == 200
    body = r.json()
    assert body["mode"] == "offline-heuristic"
    assert body["model"] is None
    assert body["today"] == "2026-12-18"
    assert body["duplicates_merged"] >= 2

    tasks = body["tasks"]
    assert all(set(t) >= {"id", "title", "subject", "deadline_status", "source_line", "source_index"} for t in tasks)

    # Ambiguous relative dates must never be resolved.
    for t in tasks:
        if any(w in t["source_line"].lower() for w in ["tomorrow", "kaal", "next week", "asap", "day after tomorrow"]):
            assert t["deadline_status"] == "ambiguous"
            assert t["deadline"] is None
            assert t["needs_confirmation"] is True

    # Resolved tasks are sorted by deadline ascending and come first.
    resolved = [t for t in tasks if t["deadline_status"] == "resolved"]
    assert [t["deadline"] for t in resolved] == sorted(t["deadline"] for t in resolved)
    assert tasks[: len(resolved)] == resolved


def test_auto_without_key_uses_offline(monkeypatch):
    monkeypatch.delenv("FIREWORKS_API_KEY", raising=False)
    r = client.post("/api/extract", json={"text": "Maths assignment due 20 Dec", "today": "2026-12-18"})
    assert r.status_code == 200
    body = r.json()
    assert body["mode"] == "offline-heuristic"
    assert any("FIREWORKS_API_KEY" in w for w in body["warnings"])


def test_strict_model_without_key_returns_502(monkeypatch):
    monkeypatch.delenv("FIREWORKS_API_KEY", raising=False)
    r = client.post(
        "/api/extract",
        json={"text": "Maths assignment due 20 Dec", "today": "2026-12-18", "mode": "model"},
    )
    assert r.status_code == 502
    assert "FIREWORKS_API_KEY" in r.json()["detail"]


@pytest.mark.parametrize(
    "payload",
    [
        {"text": ""},
        {"text": "   \n  "},
        {"text": "x" * 50_001},
        {"today": "not-a-date", "text": "valid"},
        {"text": "valid", "mode": "bogus"},
        {},
    ],
)
def test_validation_errors_return_422(payload):
    r = client.post("/api/extract", json=payload)
    assert r.status_code == 422


def test_default_today_is_server_date():
    r = client.post("/api/extract", json={"text": "Maths assignment due 20 Dec", "mode": "offline"})
    assert r.status_code == 200
    assert len(r.json()["today"]) == 10
