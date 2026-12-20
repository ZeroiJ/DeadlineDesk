import { useEffect, useMemo, useRef, useState } from "react";
import { extractDeadlines, getHealth, getSamples } from "./api.js";

const DONE_STORAGE_KEY = "deadlinedesk.done.v1";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "needs_confirmation", label: "Needs confirmation" },
  { id: "confirmed", label: "Confirmed" },
  { id: "no_deadline", label: "No deadline" },
  { id: "done", label: "Done" },
];

const THEMES = [
  { id: "default", label: "Default (blue / white)" },
  { id: "campus-signal", label: "Campus Signal" },
  { id: "notice-gazette", label: "Notice Gazette" },
  { id: "ink-stamp", label: "Ink & Stamp" },
  { id: "notice-terminal", label: "Notice Terminal" },
  { id: "sticker-board", label: "Sticker Board" },
];

const THEME_STORAGE_KEY = "deadlinedesk.ui.theme";

const THEME_COLORS = {
  default: "#FFFFFF",
  "campus-signal": "#FFFFFF",
  "notice-gazette": "#f6f1e6",
  "ink-stamp": "#f1e9d6",
  "notice-terminal": "#fafafa",
  "sticker-board": "#fffef9",
};

function readPreviewState() {
  if (typeof window === "undefined") return { preview: false, theme: "default" };
  const uiParam = new URLSearchParams(window.location.search).get("ui");
  if (uiParam === null) return { preview: false, theme: "default" };
  if (THEMES.some((item) => item.id === uiParam)) return { preview: true, theme: uiParam };
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (THEMES.some((item) => item.id === stored)) return { preview: true, theme: stored };
  } catch {
    // storage unavailable — default theme
  }
  return { preview: true, theme: "default" };
}

function formatDateline(value) {
  const date = parseIsoDate(value);
  if (!date) return "";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  })
    .format(date)
    .toUpperCase()
    .replace(/,/g, "");
}

function todayIso() {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
}

function parseIsoDate(value) {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

function formatIsoForDisplay(value) {
  const date = parseIsoDate(value);
  if (!date) return value || "No confirmed date";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function relativeDateLabel(deadline, referenceDay) {
  const deadlineDate = parseIsoDate(deadline);
  const referenceDate = parseIsoDate(referenceDay);
  if (!deadlineDate || !referenceDate) return "No confirmed date";
  const diffDays = Math.round((deadlineDate.getTime() - referenceDate.getTime()) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Tomorrow";
  if (diffDays > 1) return `In ${diffDays} days`;
  const overdueDays = Math.abs(diffDays);
  return `Overdue ${overdueDays} day${overdueDays === 1 ? "" : "s"}`;
}

function isResolvedTask(task) {
  return task.deadline_status === "resolved" && typeof task.deadline === "string";
}

function isNoDeadlineTask(task) {
  return task.deadline_status === "missing" || task.deadline == null;
}

function statusLabel(status) {
  const labels = {
    resolved: "Resolved",
    ambiguous: "Ambiguous",
    missing: "Missing",
    past: "Past",
  };
  return labels[status] || (status ? String(status) : "Unknown");
}

function priorityLabel(priority) {
  if (!priority) return "Unknown";
  return String(priority).charAt(0).toUpperCase() + String(priority).slice(1);
}

function taskStorageKey(task, index) {
  const source = task.source_line || "";
  const deadline = task.deadline || "";
  const status = task.deadline_status || "";
  return [task.id || "task", index, status, deadline, source].join("::");
}

function readDoneMap() {
  try {
    const raw = localStorage.getItem(DONE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed;
  } catch {
    return {};
  }
}

function writeDoneMap(map) {
  try {
    localStorage.setItem(DONE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // storage unavailable — done ticks stay in memory for this session
  }
}

function csvEscape(value) {
  const text = value == null ? "" : String(value);
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function buildCsv(tasks, doneMap, referenceDay) {
  const header = [
    "Title",
    "Subject",
    "Priority",
    "Deadline",
    "Relative date",
    "Status",
    "Needs confirmation",
    "Done",
    "Ambiguity reason",
    "Original source",
    "Merged sources",
  ];

  const rows = tasks.map((entry) => {
    const { task, index, key } = entry;
    const done = Boolean(doneMap[key]);
    const merged = Array.isArray(task.merged_sources)
      ? task.merged_sources.map((source) => source.line).filter(Boolean).join(" | ")
      : "";
    return [
      task.title || "",
      task.subject || "",
      priorityLabel(task.priority),
      task.deadline || "",
      isResolvedTask(task) || task.deadline_status === "past" ? relativeDateLabel(task.deadline, referenceDay) : "",
      statusLabel(task.deadline_status),
      task.needs_confirmation ? "Yes" : "No",
      done ? "Yes" : "No",
      task.ambiguity_reason || "",
      task.source_line || "",
      merged,
    ].map(csvEscape);
  });

  return [header.map(csvEscape).join(","), ...rows.map((row) => row.join(","))].join("\n");
}

function buildMarkdown(tasks, doneMap, referenceDay) {
  const lines = [];
  lines.push("# DeadlineDesk export");
  lines.push("");
  lines.push(`- Reference date: ${referenceDay || "Not set"}`);
  lines.push(`- Exported tasks: ${tasks.length}`);
  lines.push("");

  tasks.forEach((entry, position) => {
    const { task, key } = entry;
    const done = Boolean(doneMap[key]);
    const relative = isResolvedTask(task) || task.deadline_status === "past"
      ? relativeDateLabel(task.deadline, referenceDay)
      : "No confirmed date";
    lines.push(`## ${position + 1}. ${task.title || "Untitled task"}`);
    lines.push("");
    lines.push(`- Done: ${done ? "Yes" : "No"}`);
    lines.push(`- Subject: ${task.subject || "Not specified"}`);
    lines.push(`- Priority: ${priorityLabel(task.priority)}`);
    lines.push(`- Deadline: ${task.deadline || "No confirmed date"}`);
    lines.push(`- Relative date: ${relative}`);
    lines.push(`- Status: ${statusLabel(task.deadline_status)}`);
    lines.push(`- Needs confirmation: ${task.needs_confirmation ? "Yes" : "No"}`);
    if (task.deadline_text) {
      lines.push(`- Date text from notice: ${task.deadline_text}`);
    }
    if (task.ambiguity_reason) {
      lines.push(`- Why confirmation is needed: ${task.ambiguity_reason}`);
    }
    lines.push(`- Original source: ${task.source_line || "Not available"}`);
    const merged = Array.isArray(task.merged_sources) ? task.merged_sources : [];
    if (merged.length > 0) {
      lines.push("- Duplicate source notices:");
      merged.forEach((source) => {
        const indexLabel = Number.isInteger(source.index) ? `#${source.index + 1}` : "source";
        lines.push(`  - ${indexLabel}: ${source.line || ""}`);
      });
    }
    lines.push("");
  });

  return lines.join("\n");
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function sourceCountLabel(task) {
  const merged = Array.isArray(task.merged_sources) ? task.merged_sources.length : 0;
  const total = 1 + merged;
  return `${total} source${total === 1 ? "" : "s"}`;
}

export default function App() {
  const [noticeText, setNoticeText] = useState("");
  const [today, setToday] = useState(todayIso);
  const [health, setHealth] = useState({ status: "checking", message: "Checking API…" });
  const [loading, setLoading] = useState(false);
  const [loadingSamples, setLoadingSamples] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [result, setResult] = useState(null);
  const [activeFilter, setActiveFilter] = useState("all");
  const [doneMap, setDoneMap] = useState(() => readDoneMap());
  const [lastUpdated, setLastUpdated] = useState("");
  const [ui] = useState(readPreviewState);
  const previewMode = ui.preview;
  const [theme, setTheme] = useState(ui.theme);
  const noticeInputRef = useRef(null);

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", THEME_COLORS[theme] || "#FFFFFF");
  }, [theme]);

  function handleThemeChange(nextTheme) {
    setTheme(nextTheme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // storage unavailable — theme still applies for this session
    }
    const url = new URL(window.location.href);
    url.searchParams.set("ui", nextTheme);
    window.history.replaceState({}, "", url);
  }

  useEffect(() => {
    let active = true;

    async function loadHealth() {
      setHealth({ status: "checking", message: "Checking API…" });
      try {
        const data = await getHealth();
        if (!active) return;
        const modeText = data && data.model_configured ? "model configured" : "offline fallback available";
        setHealth({
          status: "online",
          message: `API online (${modeText})`,
          detail: data,
        });
      } catch (error) {
        if (!active) return;
        setHealth({
          status: "offline",
          message: "API offline",
          detail: error,
        });
      }
    }

    loadHealth();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    writeDoneMap(doneMap);
  }, [doneMap]);

  useEffect(() => {
    const textarea = noticeInputRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    const nextHeight = Math.min(textarea.scrollHeight, 380);
    textarea.style.height = `${nextHeight}px`;
  }, [noticeText]);

  const referenceDay = result && result.today ? result.today : today;

  const taskEntries = useMemo(() => {
    const tasks = result && Array.isArray(result.tasks) ? result.tasks : [];
    return tasks.map((task, index) => ({
      task,
      index,
      key: taskStorageKey(task, index),
    }));
  }, [result]);

  const counts = useMemo(() => {
    const summary = {
      all: taskEntries.length,
      needs_confirmation: 0,
      confirmed: 0,
      no_deadline: 0,
      done: 0,
    };

    taskEntries.forEach((entry) => {
      const { task, key } = entry;
      const done = Boolean(doneMap[key]);
      if (task.needs_confirmation) summary.needs_confirmation += 1;
      if (!task.needs_confirmation && isResolvedTask(task)) summary.confirmed += 1;
      if (isNoDeadlineTask(task)) summary.no_deadline += 1;
      if (done) summary.done += 1;
    });

    return summary;
  }, [taskEntries, doneMap]);

  const visibleEntries = useMemo(() => {
    return taskEntries.filter((entry) => {
      const { task, key } = entry;
      const done = Boolean(doneMap[key]);
      switch (activeFilter) {
        case "needs_confirmation":
          return Boolean(task.needs_confirmation);
        case "confirmed":
          return !task.needs_confirmation && isResolvedTask(task);
        case "no_deadline":
          return isNoDeadlineTask(task);
        case "done":
          return done;
        case "all":
        default:
          return true;
      }
    });
  }, [taskEntries, activeFilter, doneMap]);

  const hasResult = Boolean(result);
  const apiOffline = health.status === "offline";
  const showEmptyState = hasResult && !loading && !errorMessage && taskEntries.length === 0;
  const showNoMatchState = hasResult && !loading && !errorMessage && taskEntries.length > 0 && visibleEntries.length === 0;

  async function handleLoadSamples() {
    setErrorMessage("");
    setLoadingSamples(true);
    try {
      const data = await getSamples();
      const text = data && typeof data.text === "string" ? data.text : "";
      setNoticeText(text);
    } catch (error) {
      setErrorMessage(`Could not load sample notices. ${error.message || "Please try again."}`);
    } finally {
      setLoadingSamples(false);
    }
  }

  async function handleExtract(event) {
    event.preventDefault();
    const trimmed = noticeText.trim();
    if (!trimmed) {
      setErrorMessage("Paste at least one notice before extracting deadlines.");
      setResult(null);
      noticeInputRef.current?.focus();
      return;
    }

    setLoading(true);
    setErrorMessage("");
    try {
      const data = await extractDeadlines(noticeText, today);
      setResult(data);
      setActiveFilter("all");
      setLastUpdated(new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date()));
      if (apiOffline) {
        setHealth({ status: "online", message: "API online" });
      }
    } catch (error) {
      setResult(null);
      const detail = error.message ? ` ${error.message}` : "";
      if (error.code === "NETWORK" || error.code === "TIMEOUT") {
        setErrorMessage(
          `Could not extract deadlines because the API is unavailable or still waking up. The server may take up to a minute to respond on its first request. Please try again.${detail}`
        );
        setHealth({ status: "offline", message: "API offline", detail: error });
      } else {
        setErrorMessage(
          `Could not extract deadlines. The server may take up to a minute to wake up on its first request. Please try again.${detail}`
        );
      }
    } finally {
      setLoading(false);
    }
  }

  function handleClear() {
    setNoticeText("");
    setErrorMessage("");
    setResult(null);
    setActiveFilter("all");
  }

  function handleToggleDone(key) {
    setDoneMap((current) => {
      const next = { ...current };
      if (next[key]) {
        delete next[key];
      } else {
        next[key] = true;
      }
      return next;
    });
  }

  function handleExportCsv() {
    const content = buildCsv(taskEntries, doneMap, referenceDay);
    downloadFile("deadlinedesk-tasks.csv", content, "text/csv;charset=utf-8");
  }

  function handleExportMarkdown() {
    const content = buildMarkdown(taskEntries, doneMap, referenceDay);
    downloadFile("deadlinedesk-tasks.md", content, "text/markdown;charset=utf-8");
  }

  const warnings = result && Array.isArray(result.warnings) ? result.warnings : [];
  const modeLabel = result && result.mode ? result.mode : "No extraction yet";
  const noticeError = errorMessage.startsWith("Paste at least");
  const errorTitle = noticeError
    ? "Add notice text first."
    : errorMessage.toLowerCase().includes("sample")
      ? "Could not load sample notices."
      : "Could not finish extraction.";

  return (
    <div className="app" data-theme={theme}>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <div className="page">
      <header className="site-header">
        <div className="brand-block">
          <h1 className="wordmark" translate="no">DeadlineDesk</h1>
          <p className="tagline">Messy college notices in. Clear, sorted deadlines out.</p>
          <p className="dateline">TODAY · {formatDateline(result?.today || today) || "—"}</p>
        </div>
        <div className="header-side">
          {previewMode ? (
            <div className="preview-bar">
              <label className="preview-label" htmlFor="theme-select">Design preview</label>
              <select
                id="theme-select"
                name="ui-theme"
                autoComplete="off"
                className="theme-select"
                value={theme}
                onChange={(event) => handleThemeChange(event.target.value)}
                aria-label="Design preview theme"
              >
                {THEMES.map((item) => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="health" role="status" aria-live="polite">
            <span className={`health-dot ${health.status === "online" ? "is-online" : health.status === "offline" ? "is-offline" : "is-checking"}`} aria-hidden="true" />
            <span className="health-text">{health.message}</span>
          </div>
        </div>
      </header>

      <main id="main-content" className="workspace">
        <section className="panel input-panel" aria-labelledby="input-heading">
          <div className="panel-header">
            <p className="panel-label" data-step="01">Input</p>
            <h2 id="input-heading" className="panel-title">Paste notices</h2>
            <p className="panel-copy">One notice per line works best. Dates that are vague or missing stay unconfirmed.</p>
          </div>

          <form onSubmit={handleExtract} aria-busy={loading}>
            <label className="field-label" htmlFor="notice-input">Notice text</label>
            <textarea
              id="notice-input"
              name="notices"
              ref={noticeInputRef}
              className="notice-input"
              value={noticeText}
              onChange={(event) => setNoticeText(event.target.value)}
              placeholder={"Paste notices here…\nExample: Maths assignment due 20 Dec, submit by 5 pm…"}
              autoComplete="off"
              aria-invalid={noticeError || undefined}
              aria-describedby={noticeError ? "extract-error" : undefined}
              spellCheck="false"
              rows={8}
            />

            <div className="controls-row">
              <div className="date-field">
                <label className="field-label" htmlFor="today-input">Reference date (today)</label>
                <input
                  id="today-input"
                  name="today"
                  autoComplete="off"
                  className="date-input"
                  type="date"
                  value={today}
                  onChange={(event) => setToday(event.target.value)}
                />
              </div>

              <div className="action-row">
                <button type="button" className="btn btn-secondary" onClick={handleClear} disabled={loading || (!noticeText && !result && !errorMessage)}>
                  Clear
                </button>
                <button type="button" className="btn btn-secondary" onClick={handleLoadSamples} disabled={loading || loadingSamples}>
                  {loadingSamples ? "Loading sample…" : "Load sample notices"}
                </button>
                <button type="submit" className="btn btn-primary" disabled={loading}>
                  {loading ? "Extracting…" : "Extract deadlines"}
                </button>
              </div>
            </div>

            <div className="helper-row">
              <p className="meta-note">Mode sent: <strong>auto</strong> (server chooses Fireworks or offline fallback).</p>
              <p className="meta-note">No account. Nothing is stored on a server.</p>
            </div>
          </form>

          {loading ? (
            <div className="status-banner status-banner-loading" role="status" aria-live="polite">
              <strong>Extracting deadlines…</strong> The server may take up to a minute to wake up on its first request.
            </div>
          ) : null}

          {!loading && errorMessage ? (
            <div id="extract-error" className="status-banner status-banner-error" role="alert">
              <strong>{errorTitle}</strong> {errorMessage}
            </div>
          ) : null}

          {!loading && !errorMessage && apiOffline ? (
            <div className="status-banner" role="status" aria-live="polite">
              <strong>API appears offline.</strong> You can still edit notices, but extraction needs the backend connection. The server may take up to a minute to wake up on its first request.
            </div>
          ) : null}
        </section>

        <section className="panel results-panel" aria-labelledby="results-heading">
          <div className="panel-header">
            <p className="panel-label" data-step="02">Results</p>
            <h2 id="results-heading" className="panel-title">Extracted deadlines</h2>
            <p className="panel-copy">Review each item before acting. Ambiguous dates are flagged, not guessed.</p>
          </div>

          <div className="results-top">
            <div className="counts" role="group" aria-label="Task summary">
              <p className="summary-line" role="status" aria-live="polite">
                <strong>{counts.all}</strong> task{counts.all === 1 ? "" : "s"} · <strong>{result?.duplicates_merged ?? 0}</strong> duplicate{(result?.duplicates_merged ?? 0) === 1 ? "" : "s"} merged
              </p>
              <div className="count-details">
                <span className="count-item"><strong>{counts.needs_confirmation}</strong> need confirmation</span>
                <span className="count-item"><strong>{counts.confirmed}</strong> confirmed</span>
                <span className="count-item"><strong>{counts.no_deadline}</strong> no deadline</span>
                <span className="count-item"><strong>{counts.done}</strong> done</span>
              </div>
            </div>
            <div className="export-row">
              <button type="button" className="btn btn-secondary btn-small" onClick={handleExportCsv} disabled={taskEntries.length === 0}>
                Export CSV
              </button>
              <button type="button" className="btn btn-secondary btn-small" onClick={handleExportMarkdown} disabled={taskEntries.length === 0}>
                Export Markdown
              </button>
            </div>
          </div>

          <div className="filters" role="group" aria-label="Filters">
            {FILTERS.map((filter) => {
              const count = counts[filter.id];
              const selected = activeFilter === filter.id;
              return (
                <button
                  key={filter.id}
                  type="button"
                  className={`filter-btn ${selected ? "is-active" : ""}`}
                  aria-pressed={selected}
                  onClick={() => setActiveFilter(filter.id)}
                >
                  {filter.label} <span className="filter-count">({count})</span>
                </button>
              );
            })}
          </div>

          {!hasResult && !loading && !errorMessage ? (
            <div className="empty-state">
              <p className="empty-title">No results yet.</p>
              <p>Paste notices and select <strong>Extract deadlines</strong>. You can also load the sample notices to try the flow.</p>
            </div>
          ) : null}

          {showEmptyState ? (
            <div className="empty-state">
              <p className="empty-title">No tasks were found.</p>
              <p>The API returned no deadline items for this input. Try adding one notice per line.</p>
            </div>
          ) : null}

          {showNoMatchState ? (
            <div className="empty-state">
              <p className="empty-title">No tasks match this filter.</p>
              <p>Choose another filter to see the extracted tasks.</p>
            </div>
          ) : null}

          {visibleEntries.length > 0 ? (
            <ul className="task-list">
              {visibleEntries.map((entry) => {
                const { task, index, key } = entry;
                const done = Boolean(doneMap[key]);
                const hasConfirmedDate = isResolvedTask(task) || task.deadline_status === "past";
                const showRelative = hasConfirmedDate && parseIsoDate(task.deadline);
                const relative = showRelative ? relativeDateLabel(task.deadline, referenceDay) : "No confirmed date";
                const deadlineDisplay = hasConfirmedDate ? formatIsoForDisplay(task.deadline) : "No confirmed date";
                const merged = Array.isArray(task.merged_sources) ? task.merged_sources : [];
                const timeText = task.deadline_time ? String(task.deadline_time) : "";
                const showStatusTag = ["past", "ambiguous", "missing"].includes(task.deadline_status);

                return (
                  <li key={key} className={`task-card ${done ? "is-done" : ""}`}>
                    <div className="task-top">
                      <div className="task-title-wrap">
                        <p className="task-index">Task {index + 1}</p>
                        <h3 className="task-title">{task.title || "Untitled task"}</h3>
                      </div>
                      <label className="task-toggle">
                        <input
                          type="checkbox"
                          name="done"
                          autoComplete="off"
                          checked={done}
                          onChange={() => handleToggleDone(key)}
                          aria-label={`${done ? "Done" : "Mark done"} — ${task.title || "Untitled task"}`}
                        />
                        <span>{done ? "Done" : "Mark done"}</span>
                      </label>
                    </div>

                    <div className="task-badges" role="group" aria-label="Task labels">
                      {showStatusTag ? (
                        <span className={`badge ${task.deadline_status === "past" ? "badge-solid" : "badge-soft"}`}>
                          {task.deadline_status === "past" ? "Past" : statusLabel(task.deadline_status)}
                        </span>
                      ) : null}
                      <span className="badge">Priority: {priorityLabel(task.priority)}</span>
                      <span className="badge">{sourceCountLabel(task)}</span>
                    </div>

                    <dl className="task-fields">
                      <dt>Subject</dt>
                      <dd>{task.subject || <span className="field-empty">Not specified</span>}</dd>

                      <dt>Deadline</dt>
                      <dd className="task-deadline">
                        {deadlineDisplay}
                        {timeText ? <span>{` at ${timeText}`}</span> : null}
                        {!hasConfirmedDate && task.deadline_text ? (
                          <span className="field-empty">{` (mentioned: “${task.deadline_text}”)`}</span>
                        ) : null}
                      </dd>

                      <dt>Relative date</dt>
                      <dd className={`task-relative ${!showRelative ? "field-empty" : ""}`}>{relative}</dd>

                      <dt>Status</dt>
                      <dd className="task-status-value">{statusLabel(task.deadline_status)}</dd>
                    </dl>

                    {task.needs_confirmation ? (
                      <div className="confirm-block">
                        <p className="confirm-title"><span className="confirm-mark" aria-hidden="true">⚠ </span>Needs confirmation</p>
                        <p className="confirm-reason">
                          {task.ambiguity_reason || "This deadline is unclear. Confirm the exact date with the original sender."}
                        </p>
                      </div>
                    ) : null}

                    <div className="source-block">
                      <p className="source-label">Original source</p>
                      <p className="source-line">{task.source_line || "Source not available."}</p>

                      {merged.length > 0 ? (
                        <details className="duplicates">
                          <summary>Show duplicate source notices ({merged.length})</summary>
                          <ul className="duplicates-list">
                            {merged.map((source, sourceIndex) => (
                              <li key={`${key}-source-${source.index}-${sourceIndex}`}>
                                <span className="source-line">{source.line || "Source not available."}</span>
                              </li>
                            ))}
                          </ul>
                        </details>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-meta">
          <p><strong>Response mode:</strong> {modeLabel}</p>
          <p><strong>Reference date used:</strong> {hasResult && result.today ? result.today : (today || "Not set")}</p>
          <p><strong>Last updated:</strong> {lastUpdated || "No extraction yet"}</p>
        </div>

        <div className="warnings-block">
          <p className="warnings-title">Warnings</p>
          {warnings.length > 0 ? (
            <ul className="warnings-list">
              {warnings.map((warning, index) => (
                <li key={`warning-${index}`}>{String(warning)}</li>
              ))}
            </ul>
          ) : (
            <p className="meta-note">No warnings.</p>
          )}
        </div>

        <p className="footer-note">
          <span translate="no">DeadlineDesk</span> does not invent dates. If a notice is ambiguous or missing a date, confirm it with the original sender.
        </p>
      </footer>
      </div>
    </div>
  );
}

