#!/usr/bin/env python3
"""Extraction test harness for DeadlineDesk.

Runs the extraction pipeline over a notice file and prints a per-task
verification table (status, deadline, time, subject, title, merged sources).

Offline by default (no key needed). With --live, also runs Fireworks `auto`
model mode and reports agreement with the offline extractor per source line.

Usage:
    .venv/bin/python scripts/test_extraction.py
    .venv/bin/python scripts/test_extraction.py --file samples/notices.txt --today 2026-12-18
    .venv/bin/python scripts/test_extraction.py --live   # needs FIREWORKS_API_KEY
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from backend.deduplication import finalize_tasks  # noqa: E402
from backend.extractor import extract, split_notice_lines  # noqa: E402
from backend.fireworks_client import FireworksClient, FireworksError  # noqa: E402

FLAGS = {"resolved": "OK ", "past": "PST", "ambiguous": "VAGUE", "missing": "NONE"}


def print_tasks(tasks: list, duplicates_merged: int, warnings: list[str], mode: str, model: str | None) -> None:
    print(f"extractor mode: {mode}" + (f" (model: {model})" if model else ""))
    counts: dict[str, int] = {}
    for t in tasks:
        counts[t.deadline_status] = counts.get(t.deadline_status, 0) + 1
    summary = ", ".join(f"{k}={v}" for k, v in sorted(counts.items()))
    print(f"tasks: {len(tasks)} ({summary}), duplicates merged: {duplicates_merged}")
    print()
    header = f"{'id':<8}{'st':<6}{'deadline':<11}{'time':<6}{'subject':<22}title"
    print(header)
    print("-" * len(header))
    for t in tasks:
        flag = FLAGS.get(t.deadline_status, "??")
        deadline = t.deadline or "-"
        time_ = t.deadline_time or "-"
        title = t.title[:52] + (f"  [+{len(t.merged_sources)} dup]" if t.merged_sources else "")
        print(f"{t.id:<8}{flag:<6}{deadline:<11}{time_:<6}{t.subject[:20]:<22}{title}")
        if t.ambiguity_reason:
            print(f"{'':<8}-> {t.ambiguity_reason}")
    if warnings:
        print("\nwarnings:")
        for w in warnings:
            print(f"- {w}")


def agreement(offline_tasks: list, model_tasks: list) -> tuple[int, int, list[str]]:
    """Per source line, does the model agree with offline on (status, deadline)?"""
    def by_line(tasks: list) -> dict[int, set[tuple[str, str | None]]]:
        out: dict[int, set[tuple[str, str | None]]] = {}
        for t in tasks:
            out.setdefault(t.source_index, set()).add((t.deadline_status, t.deadline))
        return out

    off, mod = by_line(offline_tasks), by_line(model_tasks)
    agree, total, mismatches = 0, 0, []
    for line_no in sorted(off):
        total += 1
        if off[line_no] & mod.get(line_no, set()):
            agree += 1
        else:
            mismatches.append(f"line {line_no}: offline={sorted(off[line_no])} model={sorted(mod.get(line_no, set()))}")
    return agree, total, mismatches


async def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--file", default=str(ROOT / "samples" / "notices.txt"), help="notices file (one notice per line)")
    parser.add_argument("--today", default=date.today().isoformat(), help="reference date YYYY-MM-DD")
    parser.add_argument("--live", action="store_true", help="also run Fireworks auto model mode (needs FIREWORKS_API_KEY)")
    args = parser.parse_args()

    today = date.fromisoformat(args.today)
    text = Path(args.file).read_text(encoding="utf-8")
    if not split_notice_lines(text):
        print("No non-empty notice lines found in input file.", file=sys.stderr)
        return 2

    # --- offline pass -------------------------------------------------------
    drafts, mode, model_id, warnings = await extract(text, today, mode="offline")
    tasks, merged, dedupe_warnings = finalize_tasks(drafts, today)
    print("=== OFFLINE (deterministic reference) ===")
    print_tasks(tasks, merged, warnings + dedupe_warnings, mode, model_id)

    # --- live model pass ----------------------------------------------------
    if args.live:
        print("\n=== LIVE (Fireworks auto) ===")
        client = FireworksClient()
        if not client.configured:
            print("FIREWORKS_API_KEY is not set; skipping live pass.", file=sys.stderr)
            return 3
        try:
            drafts, mode, model_id, warnings = await extract(text, today, mode="model", client=client)
        except FireworksError as exc:
            print(f"Live model run FAILED: {exc}", file=sys.stderr)
            return 4
        model_tasks, merged, dedupe_warnings = finalize_tasks(drafts, today)
        print_tasks(model_tasks, merged, warnings + dedupe_warnings, mode, model_id)

        agree, total, mismatches = agreement(tasks, model_tasks)
        print(f"\ndate agreement with offline reference: {agree}/{total} source lines")
        for m in mismatches:
            print(f"- MISMATCH {m}")

    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
