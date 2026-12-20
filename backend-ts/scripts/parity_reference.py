#!/usr/bin/env python3
"""Emit the Python offline API response for samples/notices.txt for given dates.

Used by backend-ts/tests/parity.test.ts to verify the TypeScript port matches
the Python reference byte-for-byte on the API contract.
"""

from __future__ import annotations

import json
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.deduplication import finalize_tasks  # noqa: E402
from backend.extractor import extract_offline  # noqa: E402

text = (ROOT / "samples" / "notices.txt").read_text(encoding="utf-8")
out = {}
for iso in sys.argv[1:]:
    today = date.fromisoformat(iso)
    drafts = extract_offline(text, today)
    tasks, merged, warnings = finalize_tasks(drafts, today)
    out[iso] = {
        "mode": "offline-heuristic",
        "model": None,
        "today": iso,
        "tasks": [task.model_dump() for task in tasks],
        "duplicates_merged": merged,
        "warnings": warnings,
    }

print(json.dumps(out, ensure_ascii=False))
