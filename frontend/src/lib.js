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
