import { describe, expect, it } from "vitest";
import { extractTime, resolveDeadline } from "../src/dates";

const TODAY = "2026-12-18";

describe("explicit dates", () => {
  it.each([
    ["History essay due 2027-01-05", "2027-01-05"],
    ["Submit form on 20/12/2026", "2026-12-20"],
    ["Submit form on 20-12-2026", "2026-12-20"],
    ["Submit form on 20.12.2026", "2026-12-20"],
    ["Chemistry exam on 22 December 2026", "2026-12-22"],
    ["Economics quiz on Dec 24", "2026-12-24"],
    ["Fest registration ends 18-20 December", "2026-12-20"],
    ["Last date is 20th Dec", "2026-12-20"],
    ["Assignment due 24th December", "2026-12-24"],
    ["Unit test on the 5th of January 2027", "2027-01-05"],
  ])("%s -> %s", (line, expected) => {
    const info = resolveDeadline(line, TODAY);
    expect(info.status).toBe("resolved");
    expect(info.deadline).toBe(expected);
    expect(info.needs_confirmation).toBe(false);
    expect(info.ambiguity_reason).toBeNull();
  });
});

describe("ambiguous phrases", () => {
  it.each([
    ["Physics record due tomorrow", "tomorrow"],
    ["Return library book by kaal", "kaal"],
    ["Project review next Friday", "next Friday"],
    ["Pay fees ASAP", "ASAP"],
    ["Worksheet due day after tomorrow", "day after tomorrow"],
    ["Complete this within 3 days", "within 3 days"],
    ["Submit by EOD", "EOD"],
    ["Meet me next week", "next week"],
  ])("%s flags %s", (line, phrase) => {
    const info = resolveDeadline(line, TODAY);
    expect(info.status).toBe("ambiguous");
    expect(info.deadline).toBeNull();
    expect(info.needs_confirmation).toBe(true);
    expect((info.deadline_text || "").toLowerCase()).toContain(phrase.toLowerCase());
    expect(info.ambiguity_reason).toBeTruthy();
    expect((info.ambiguity_reason || "").toLowerCase()).toContain(phrase.toLowerCase());
  });
});

it("flags a past yearless date instead of rolling it forward", () => {
  const info = resolveDeadline("Attendance meeting by 15 Dec", TODAY);
  expect(info.status).toBe("past");
  expect(info.deadline).toBe("2026-12-15");
  expect(info.needs_confirmation).toBe(true);
  expect(info.ambiguity_reason || "").toContain("passed");
});

it("earliest date in line wins offline", () => {
  const info = resolveDeadline(
    "Exam on 20 Dec and lab report due 22 Dec, both compulsory",
    TODAY,
  );
  expect(info.status).toBe("resolved");
  expect(info.deadline).toBe("2026-12-20");
});

it("explicit date beats vague phrase in same line", () => {
  const info = resolveDeadline("Assignment due tomorrow, hard deadline 20 Dec", TODAY);
  expect(info.status).toBe("resolved");
  expect(info.deadline).toBe("2026-12-20");
});

it("does not resolve an invalid calendar date", () => {
  const info = resolveDeadline("Fees due 31/02/2026", TODAY);
  expect(info.status).toBe("missing");
  expect(info.deadline).toBeNull();
  expect(info.needs_confirmation).toBe(true);
});

it("handles a missing deadline", () => {
  const info = resolveDeadline("Please bring your notebooks to class", TODAY);
  expect(info.status).toBe("missing");
  expect(info.deadline).toBeNull();
  expect(info.needs_confirmation).toBe(true);
});

describe("extractTime", () => {
  it.each([
    ["submit by 5 pm", "17:00"],
    ["exam at 10 am", "10:00"],
    ["viva at 12 pm", "12:00"],
    ["class at 12 am", "00:00"],
    ["meeting at 14:30", "14:30"],
    ["upload by 11:59 pm", "23:59"],
    ["submit by 9am", "09:00"],
    ["no time here", null],
  ])("%s -> %s", (line, expected) => {
    expect(extractTime(line)).toBe(expected);
  });
});
