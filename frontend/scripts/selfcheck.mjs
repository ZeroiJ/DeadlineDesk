import assert from "node:assert/strict";
import {
  csvEscape,
  localToday,
  matchesFilter,
  priorityLabel,
  relativeDeadline,
  taskKey,
  toCSV,
  toMarkdown,
} from "../src/lib.js";

assert.equal(localToday(new Date(2026, 11, 19, 23, 30)), "2026-12-19");
assert.equal(priorityLabel("unknown"), "no priority");
assert.equal(relativeDeadline("2026-12-19", "2026-12-19"), "today");
assert.equal(relativeDeadline("2026-12-20", "2026-12-19"), "tomorrow");
assert.equal(relativeDeadline("2026-12-24", "2026-12-19"), "in 5 days");
assert.equal(relativeDeadline("2026-12-15", "2026-12-19"), "overdue 4 days");
assert.equal(relativeDeadline("2026-12-18", "2026-12-19"), "overdue 1 day");
assert.equal(relativeDeadline("2026-12-19", ""), "");
assert.equal(csvEscape('a,"b"'), '"a,""b"""');
assert.equal(csvEscape("plain"), "plain");

const t = {
  id: "task-1",
  title: "Submit | Maths",
  subject: "Mathematics",
  deadline: "2026-12-20",
  deadline_time: "17:00",
  deadline_status: "resolved",
  needs_confirmation: false,
  priority: "high",
  ambiguity_reason: null,
  source_index: 0,
  source_line: "Maths due 20 Dec",
  merged_sources: [{ index: 1, line: "Reminder: Maths due 20/12/2026" }],
};
const vague = {
  ...t,
  id: "task-2",
  title: "Physics record",
  deadline: null,
  deadline_status: "ambiguous",
  needs_confirmation: true,
  priority: "unknown",
  ambiguity_reason: "vague 'tomorrow'",
};
const missing = { ...vague, id: "task-3", deadline_status: "missing", deadline_text: null };
const result = { today: "2026-12-19", mode: "offline-heuristic", duplicates_merged: 1, tasks: [t, vague, missing], warnings: ["fallback"] };

const done = { [taskKey(t)]: true };
assert.equal(matchesFilter(t, "all", done), true);
assert.equal(matchesFilter(t, "confirmed", done), true);
assert.equal(matchesFilter(t, "confirm", done), false);
assert.equal(matchesFilter(t, "done", done), true);
assert.equal(matchesFilter(vague, "confirm", done), true);
assert.equal(matchesFilter(missing, "nodate", done), true);
assert.equal(matchesFilter(vague, "nodate", done), true);
assert.equal(matchesFilter(t, "nodate", done), false);

const csv = toCSV(result, done);
assert.equal(csv.split("\r\n")[0].startsWith("id,title,subject"), true);
assert.equal(csv.includes("Submit | Maths"), true);
assert.equal(csv.split("\r\n")[1].endsWith(",true"), true);
assert.equal(csv.includes("Reminder"), false);

const md = toMarkdown(result, done);
assert.equal(md.includes("[DONE] Submit | Maths"), true);
assert.equal(md.includes("Needs confirmation — raw: none"), true);
assert.equal(md.includes("vague 'tomorrow'"), true);
assert.equal(md.includes("fallback"), true);

console.log("selfcheck ok");
