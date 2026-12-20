import assert from "node:assert/strict";
import {
  csvEscape,
  localToday,
  matchesFilter,
  matchesSearch,
  nextDeadline,
  priorityLabel,
  relativeDeadline,
  taskKey,
  toCSV,
  toCleanList,
  toICS,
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
  deadline_text: "tomorrow",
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

// Search
assert.equal(matchesSearch(t, ""), true);
assert.equal(matchesSearch(t, "MATHS"), true);
assert.equal(matchesSearch(t, "mathematics"), true);
assert.equal(matchesSearch(vague, "TOMORROW"), true);
assert.equal(matchesSearch(vague, "vague"), true);
assert.equal(matchesSearch(missing, "no-such-thing"), false);

// Next deadline
const later = { ...t, id: "task-4", title: "Later", deadline: "2026-12-22", deadline_time: "09:00" };
const earlier = { ...t, id: "task-5", title: "Earlier", deadline: "2026-12-20", deadline_time: "08:00" };
const past = { ...t, id: "task-6", title: "Past", deadline: "2026-12-15", deadline_status: "past" };
assert.equal(nextDeadline([later, t, earlier, vague, past]).id, "task-5");
assert.equal(nextDeadline([vague, missing, past]), null);
assert.equal(nextDeadline([]), null);

// Clean list
const list = toCleanList(result, "2026-12-19");
assert.equal(list.startsWith("DeadlineDesk — 2026-12-19\n\n"), true);
assert.equal(list.includes("Confirmed\n[ ] 2026-12-20 — Submit | Maths (Mathematics)"), true);
assert.equal(list.includes("Needs confirmation\n[ ] tomorrow — Physics record (Mathematics) — NEEDS CONFIRMATION: vague 'tomorrow'"), true);
assert.equal(list.includes("No deadline\n[ ] No date — Physics record (Mathematics) — NEEDS CONFIRMATION: vague 'tomorrow'"), true);

// ICS
const allDay = { ...t, id: "task-7", title: "Essay, final; draft\\v2", deadline: "2026-12-24", deadline_time: null, subject: "History", priority: "low", source_line: "Essay due 24 Dec" };
const icsResult = { ...result, tasks: [t, allDay, vague, missing, past] };
const ics = toICS(icsResult, "2026-12-19", new Date(Date.UTC(2026, 11, 20, 6, 30, 5)));
assert.equal(ics.endsWith("END:VCALENDAR\r\n"), true);
assert.equal(ics.includes("\n") && !/[^\r]\n/.test(ics), true);
assert.equal(ics.includes("BEGIN:VEVENT"), true);
assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2);
assert.equal(ics.includes("UID:task-1-2026-12-19@deadlinedesk"), true);
assert.equal(ics.includes("DTSTAMP:20261220T063005Z"), true);
assert.equal(ics.includes("DTSTART;TZID=Asia/Kolkata:20261220T170000"), true);
assert.equal(ics.includes("DTEND;TZID=Asia/Kolkata:20261220T173000"), true);
assert.equal(ics.includes("DTSTART;VALUE=DATE:20261224"), true);
assert.equal(ics.includes("DTEND;VALUE=DATE:20261225"), true);
assert.equal(ics.includes("SUMMARY:Essay\\, final\\; draft\\\\v2"), true);
assert.equal(ics.includes("DESCRIPTION:Subject: History\\nPriority: low\\nSource: Essay due 24 Dec"), true);
assert.equal(ics.includes("Physics record"), false);

console.log("selfcheck ok");
