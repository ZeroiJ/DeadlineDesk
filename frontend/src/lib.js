export function localToday(d = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function taskKey(task) {
  return `${task.id}|${task.title}|${task.deadline || ""}|${task.source_line || ""}`;
}

export function isDone(task, doneMap) {
  return Boolean(doneMap[taskKey(task)]);
}

export function matchesFilter(task, filter, doneMap) {
  switch (filter) {
    case "confirm":
      return Boolean(task.needs_confirmation);
    case "confirmed":
      return !task.needs_confirmation;
    case "nodate":
      return task.deadline == null;
    case "done":
      return isDone(task, doneMap);
    default:
      return true;
  }
}

export function priorityLabel(priority) {
  if (priority === "high" || priority === "medium" || priority === "low") {
    return `${priority} priority`;
  }
  return "no priority";
}

export function relativeDeadline(deadline, today) {
  if (!deadline || !today) return "";
  const parse = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
  };
  const due = parse(deadline);
  const ref = parse(today);
  if (Number.isNaN(due) || Number.isNaN(ref)) return "";
  const days = Math.round((due - ref) / 86400000);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days > 1) return `in ${days} days`;
  const n = Math.abs(days);
  return `overdue ${n} day${n === 1 ? "" : "s"}`;
}

export function matchesSearch(task, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  return [task.title, task.subject, task.source_line, task.deadline_text, task.deadline, task.ambiguity_reason]
    .filter(Boolean)
    .join("\n")
    .toLowerCase()
    .includes(q);
}

export function nextDeadline(tasks) {
  const resolved = (tasks || [])
    .filter((t) => t.deadline_status === "resolved" && t.deadline)
    .slice()
    .sort(
      (a, b) =>
        a.deadline.localeCompare(b.deadline) ||
        String(a.deadline_time || "").localeCompare(String(b.deadline_time || "")),
    );
  return resolved[0] || null;
}

export function toCleanList(result, today) {
  const ref = today || result.today || "";
  const lines = [`DeadlineDesk — ${ref}`, ""];
  const groups = [
    ["Confirmed", (t) => t.deadline_status === "resolved"],
    ["Needs confirmation", (t) => t.deadline_status !== "resolved" && t.deadline_status !== "missing"],
    ["No deadline", (t) => t.deadline_status === "missing"],
  ];
  for (const [heading, match] of groups) {
    const items = result.tasks.filter(match);
    if (!items.length) continue;
    lines.push(heading);
    for (const t of items) {
      const when = t.deadline || t.deadline_text || "No date";
      let line = `[ ] ${when} — ${t.title} (${t.subject})`;
      if (t.needs_confirmation) {
        line += ` — NEEDS CONFIRMATION: ${t.ambiguity_reason || "confirm with sender"}`;
      }
      lines.push(line);
    }
    lines.push("");
  }
  return lines.join("\n").trimEnd() + "\n";
}

function icsEscape(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function icsDateParts(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
}

function icsCompactDate(iso) {
  const p = icsDateParts(iso);
  if (!p) return "";
  return `${p.y}${String(p.m).padStart(2, "0")}${String(p.d).padStart(2, "0")}`;
}

function icsNextDay(iso) {
  const p = icsDateParts(iso);
  if (!p) return "";
  const d = new Date(Date.UTC(p.y, p.m - 1, p.d + 1));
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
}

function icsLocalStamp(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00`;
}

export function toICS(result, today, now = new Date()) {
  const ref = today || result.today || "";
  const pad = (n) => String(n).padStart(2, "0");
  const dtstamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DeadlineDesk//DeadlineDesk//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  for (const t of result.tasks || []) {
    if (t.deadline_status !== "resolved" || !t.deadline) continue;
    const parts = icsDateParts(t.deadline);
    if (!parts) continue;
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${t.id}-${ref}@deadlinedesk`);
    lines.push(`DTSTAMP:${dtstamp}`);
    const tm = /^(\d{2}):(\d{2})$/.exec(t.deadline_time || "");
    if (tm) {
      const start = Date.UTC(parts.y, parts.m - 1, parts.d, +tm[1], +tm[2], 0);
      lines.push(`DTSTART;TZID=Asia/Kolkata:${icsLocalStamp(start)}`);
      lines.push(`DTEND;TZID=Asia/Kolkata:${icsLocalStamp(start + 30 * 60000)}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${icsCompactDate(t.deadline)}`);
      lines.push(`DTEND;VALUE=DATE:${icsNextDay(t.deadline)}`);
    }
    lines.push(`SUMMARY:${icsEscape(t.title)}`);
    lines.push(
      `DESCRIPTION:${icsEscape(`Subject: ${t.subject}\nPriority: ${t.priority}\nSource: ${t.source_line || ""}`)}`,
    );
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

export async function copyToClipboard(text) {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to execCommand fallback
    }
  }
  if (typeof document === "undefined") return false;
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.top = "-1000px";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

export function csvEscape(value) {
  const s = value == null ? "" : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(result, doneMap) {
  const cols = [
    "id",
    "title",
    "subject",
    "deadline",
    "deadline_time",
    "deadline_status",
    "needs_confirmation",
    "priority",
    "ambiguity_reason",
    "source_line",
    "merged_count",
    "done",
  ];
  const rows = result.tasks.map((t) => [
    t.id,
    t.title,
    t.subject,
    t.deadline ?? "",
    t.deadline_time ?? "",
    t.deadline_status,
    t.needs_confirmation,
    t.priority,
    t.ambiguity_reason ?? "",
    t.source_line ?? "",
    (t.merged_sources || []).length,
    isDone(t, doneMap),
  ]);
  return [cols, ...rows].map((r) => r.map(csvEscape).join(",")).join("\r\n") + "\r\n";
}

export function toMarkdown(result, doneMap) {
  const lines = [
    "# DeadlineDesk deadlines",
    "",
    `Today: ${result.today} · Mode: ${result.mode} · Tasks: ${result.tasks.length} · Duplicates merged: ${result.duplicates_merged}`,
    "",
  ];
  const md = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
  for (const t of result.tasks) {
    const done = isDone(t, doneMap);
    let when;
    if (t.deadline_status === "resolved" || t.deadline_status === "past") {
      when = `${t.deadline}${t.deadline_time ? ` ${t.deadline_time}` : ""}${t.deadline_status === "past" ? " (PAST — needs confirmation)" : ""}`;
    } else {
      when = `Needs confirmation — raw: ${t.deadline_text || "none"}`;
    }
    lines.push(`## ${done ? "[DONE] " : ""}${t.title}`);
    lines.push("");
    lines.push(`- Subject: ${t.subject}`);
    lines.push(`- Deadline: ${when}`);
    lines.push(`- Priority: ${t.priority}`);
    if (t.ambiguity_reason) lines.push(`- Why confirm: ${t.ambiguity_reason}`);
    lines.push(`- Source: ${t.source_line}`);
    if ((t.merged_sources || []).length) {
      lines.push(`- Merged duplicates (${t.merged_sources.length}):`);
      for (const m of t.merged_sources) lines.push(`  - ${m.line}`);
    }
    lines.push("");
  }
  if ((result.warnings || []).length) {
    lines.push("## Warnings");
    lines.push("");
    for (const w of result.warnings) lines.push(`- ${md(w)}`);
    lines.push("");
  }
  return lines.join("\n");
}

export function download(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
