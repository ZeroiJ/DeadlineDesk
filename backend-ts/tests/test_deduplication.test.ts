import { expect, it } from "vitest";
import { finalizeTasks } from "../src/deduplication";
import { extractOffline } from "../src/extractor";

const TODAY = "2026-12-18";

it("merges duplicates and preserves sources", () => {
  const text = [
    "Maths assignment (Unit 3 integrals) due 20 Dec, submit by 5 pm in room 204.",
    "Reminder: Maths assignment deadline 20/12/2026 - late submissions not accepted.",
    "Physics lab record has to be submitted tomorrow before 4 pm.",
    "Physics lab record submission reminder: submit the record tomorrow before 4 pm.",
  ].join("\n");
  const drafts = extractOffline(text, TODAY);
  const [tasks, mergedCount, warnings] = finalizeTasks(drafts, TODAY);
  expect(mergedCount).toBe(2);
  expect(tasks).toHaveLength(2);
  expect(warnings).toEqual([]);

  const maths = tasks.find((t) => t.subject === "Mathematics")!;
  expect(maths.deadline).toBe("2026-12-20");
  expect(maths.deadline_time).toBe("17:00");
  expect(maths.source_index).toBe(0);
  expect(maths.merged_sources.map((s) => s.index)).toEqual([1]);

  const physics = tasks.find((t) => t.subject === "Physics")!;
  expect(physics.deadline_status).toBe("ambiguous");
  expect(physics.deadline).toBeNull();
  expect([physics.source_index, ...physics.merged_sources.map((s) => s.index)].sort()).toEqual([2, 3]);
});

it("keeps conflicting deadlines separate", () => {
  const text = [
    "Maths assignment due 20 Dec",
    "Maths assignment due 22 Dec (date changed)",
  ].join("\n");
  const [tasks, mergedCount, warnings] = finalizeTasks(extractOffline(text, TODAY), TODAY);
  expect(mergedCount).toBe(0);
  expect(tasks).toHaveLength(2);
  expect(warnings.some((w) => w.toLowerCase().includes("conflicting deadlines"))).toBe(true);
});

it("keeps distinct tasks with same subject and day separate", () => {
  const text = ["Maths assignment due 20 Dec", "Maths test due 20 Dec"].join("\n");
  const [tasks, mergedCount] = finalizeTasks(extractOffline(text, TODAY), TODAY);
  expect(mergedCount).toBe(0);
  expect(tasks).toHaveLength(2);
});

it("assigns priority and sort order", () => {
  const text = [
    "History essay due 2027-01-05",
    "Chemistry exam on 22 December 2026",
    "Maths assignment due 20 Dec",
    "Physics record due tomorrow",
    "Bring notebooks",
    "Attendance meeting by 15 Dec",
  ].join("\n");
  const [tasks] = finalizeTasks(extractOffline(text, TODAY), TODAY);
  expect(tasks.map((t) => t.deadline_status)).toEqual([
    "resolved",
    "resolved",
    "resolved",
    "past",
    "ambiguous",
    "missing",
  ]);
  expect(tasks.slice(0, 3).map((t) => t.deadline)).toEqual([
    "2026-12-20",
    "2026-12-22",
    "2027-01-05",
  ]);
  expect(tasks[0].priority).toBe("high");
  expect(tasks[1].priority).toBe("medium");
  expect(tasks[2].priority).toBe("low");
  expect(tasks[3].priority).toBe("unknown");
  expect(tasks[4].priority).toBe("unknown");
  expect(tasks.map((t) => t.id)).toEqual(tasks.map((_t, i) => `task-${i + 1}`));
});
