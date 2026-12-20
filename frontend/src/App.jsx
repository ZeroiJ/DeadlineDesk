import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { extractNotices, getHealth, getSamples } from "./api.js";
import {
  copyToClipboard,
  download,
  isDone,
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
} from "./lib.js";

const DONE_KEY = "deadlinedesk.done.v1";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "confirm", label: "Needs confirmation" },
  { id: "confirmed", label: "Confirmed" },
  { id: "nodate", label: "No deadline" },
  { id: "done", label: "Done" },
];

function loadDone() {
  try {
    const raw = JSON.parse(localStorage.getItem(DONE_KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function healthLabel(health) {
  if (health.state === "checking") return "api · checking…";
  if (health.state === "offline") return "api · offline";
  const d = health.data || {};
  const model = d.model_configured ? `fireworks ${d.model || "auto"}` : "offline fallback";
  return `api · ${d.status || "ok"} · ${model}`;
}

function DeadlineBlock({ task, today }) {
  const explicit = task.deadline_status === "resolved" || task.deadline_status === "past";
  if (explicit) {
    const rel = relativeDeadline(task.deadline, today);
    return (
      <div className="deadline">
        <div className="deadline-date-row">
          <span className="deadline-date">{task.deadline}</span>
          {rel && <span className="deadline-rel">{rel}</span>}
        </div>
        <div className="deadline-meta">
          {task.deadline_time ? `at ${task.deadline_time}` : "time not stated"}
          {task.deadline_text ? ` · “${task.deadline_text}”` : ""}
        </div>
        {task.deadline_status === "past" && <span className="badge badge-past">PAST</span>}
      </div>
    );
  }
  return (
    <div className="deadline">
      <div className="deadline-raw">{task.deadline_text ? `“${task.deadline_text}”` : "no date found"}</div>
      {task.deadline_time && <div className="deadline-meta">time stated: {task.deadline_time}</div>}
    </div>
  );
}

function TaskCard({ task, today, done, onToggleDone }) {
  const status = task.deadline_status;
  const confirmReason =
    task.ambiguity_reason ||
    (status === "past"
      ? "This date is before today — confirm it has not been rescheduled."
      : status === "ambiguous"
        ? "This date is vague — confirm with the sender."
        : "No deadline found in this notice — confirm with the sender.");
  const merged = task.merged_sources || [];

  return (
    <article className={`task${done ? " task-done" : ""}`} aria-label={task.title}>
      <div className="task-main">
        <div className="task-tags">
          <span className="tag tag-subject">{task.subject}</span>
          <span className={`tag tag-priority tag-${task.priority}`}>{priorityLabel(task.priority)}</span>
          {status !== "resolved" && (
            <span className={`tag tag-status tag-status-${status}`}>{status}</span>
          )}
        </div>

        <h3 className="task-title">{task.title}</h3>

        <DeadlineBlock task={task} today={today} />

        {task.needs_confirmation && (
          <div className="confirm-block" role="note">
            <div className="confirm-head">⚠ Needs confirmation</div>
            <p className="confirm-reason">{confirmReason}</p>
          </div>
        )}

        <p className="source-line">
          <span className="source-idx">L{task.source_index + 1}</span> {task.source_line}
        </p>

        {merged.length > 0 && (
          <details className="merged">
            <summary>
              +{merged.length} duplicate notice{merged.length > 1 ? "s" : ""} merged
            </summary>
            <ul>
              {merged.map((m) => (
                <li key={`${m.index}-${m.line}`}>
                  <span className="source-idx">L{m.index + 1}</span> {m.line}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <div className="task-side">
        <button
          type="button"
          className={`btn btn-secondary done-btn${done ? " is-done" : ""}`}
          aria-pressed={done}
          onClick={() => onToggleDone(task)}
        >
          {done ? "✓ Done" : "Mark done"}
        </button>
      </div>
    </article>
  );
}

export default function App() {
  const [health, setHealth] = useState({ state: "checking", data: null });
  const [text, setText] = useState("");
  const [today, setToday] = useState(() => localToday());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [filter, setFilter] = useState("all");
  const [doneMap, setDoneMap] = useState(loadDone);
  const [samplesLoading, setSamplesLoading] = useState(false);
  const [samplesError, setSamplesError] = useState("");
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);
  const textareaRef = useRef(null);
  const copiedTimer = useRef(null);

  useEffect(() => () => clearTimeout(copiedTimer.current), []);

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const full = el.scrollHeight + 2;
    el.style.height = `${Math.min(full, 380)}px`;
    el.style.overflowY = full > 380 ? "auto" : "hidden";
  }, [text]);

  const checkHealth = useCallback(async () => {
    setHealth({ state: "checking", data: null });
    try {
      const data = await getHealth();
      setHealth({ state: "online", data });
    } catch {
      setHealth({ state: "offline", data: null });
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  useEffect(() => {
    try {
      localStorage.setItem(DONE_KEY, JSON.stringify(doneMap));
    } catch {
      // storage unavailable (private mode) — done state stays in memory
    }
  }, [doneMap]);

  const toggleDone = (task) => {
    const key = taskKey(task);
    setDoneMap((prev) => {
      const next = { ...prev };
      if (next[key]) delete next[key];
      else next[key] = true;
      return next;
    });
  };

  const loadSamples = async () => {
    setSamplesLoading(true);
    setSamplesError("");
    try {
      const data = await getSamples();
      setText(data.text || "");
      setError("");
    } catch (err) {
      setSamplesError(err.message || "Could not load sample notices.");
    } finally {
      setSamplesLoading(false);
    }
  };

  const extract = async (e) => {
    e?.preventDefault();
    if (!text.trim()) {
      setError("Paste at least one notice line first, or load the sample notices.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await extractNotices(text, today || undefined);
      setResult(data);
      setFilter("all");
      setQuery("");
      if (health.state !== "online") setHealth({ state: "online", data: health.data });
    } catch (err) {
      setError(err.message || "Extraction failed.");
      if (/can't reach|too long to respond/i.test(err.message || "")) {
        setHealth({ state: "offline", data: null });
      }
    } finally {
      setLoading(false);
    }
  };

  const tasks = result?.tasks || [];
  const visibleTasks = useMemo(
    () => tasks.filter((t) => matchesFilter(t, filter, doneMap) && matchesSearch(t, query)),
    [tasks, filter, doneMap, query],
  );
  const nextTask = useMemo(() => nextDeadline(tasks), [tasks]);
  const resolvedCount = tasks.filter((t) => t.deadline_status === "resolved" && t.deadline).length;

  const counts = useMemo(() => {
    const c = { all: tasks.length, confirm: 0, confirmed: 0, nodate: 0, done: 0 };
    for (const t of tasks) {
      if (t.needs_confirmation) c.confirm += 1;
      else c.confirmed += 1;
      if (t.deadline == null) c.nodate += 1;
      if (isDone(t, doneMap)) c.done += 1;
    }
    return c;
  }, [tasks, doneMap]);

  const stamp = result?.today || today || localToday();
  const exportCSV = () => result && download(`deadlinedesk-${stamp}.csv`, toCSV(result, doneMap), "text/csv;charset=utf-8");
  const exportMD = () =>
    result && download(`deadlinedesk-${stamp}.md`, toMarkdown(result, doneMap), "text/markdown;charset=utf-8");
  const exportICS = () =>
    result && download(`deadlinedesk-${stamp}.ics`, toICS(result, stamp), "text/calendar;charset=utf-8");
  const copyList = async () => {
    if (!result) return;
    const ok = await copyToClipboard(toCleanList(result, stamp));
    if (!ok) return;
    setCopied(true);
    clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="page">
      <header className="header">
        <div className="header-top">
          <h1 className="wordmark">DeadlineDesk</h1>
          <div className="api-status" aria-live="polite">
            <span className={`dot${health.state === "online" ? " dot-on" : ""}`} aria-hidden="true" />
            <span>{healthLabel(health)}</span>
            {health.state === "offline" && (
              <button type="button" className="link-btn" onClick={checkHealth}>
                retry
              </button>
            )}
          </div>
        </div>
        <p className="tagline">messy notices in, sorted deadlines out</p>
      </header>

      <main>
        <form className="card paste-card" onSubmit={extract}>
          <div className="card-label">
            <span>[01] paste notices</span>
            <span className="muted">one notice per line · Ctrl/⌘ + Enter to extract</span>
          </div>
          <label className="sr-only" htmlFor="notices">
            Messy notices
          </label>
          <textarea
            id="notices"
            ref={textareaRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                if (!loading) extract();
              }
            }}
            placeholder={"Paste WhatsApp / Telegram / email notices here…\ne.g. Maths assignment due 20 Dec, submit by 5 pm"}
            rows={8}
            spellCheck="false"
          />

          <div className="paste-controls">
            <div className="field">
              <label htmlFor="today">today</label>
              <input
                id="today"
                type="date"
                value={today}
                onChange={(e) => setToday(e.target.value)}
                required
              />
            </div>
            <div className="paste-actions">
              <button
                type="button"
                className="btn btn-secondary btn-quiet"
                onClick={() => {
                  setText("");
                  setError("");
                }}
                disabled={loading || !text}
              >
                Clear
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={loadSamples}
                disabled={samplesLoading || loading}
              >
                {samplesLoading ? "Loading…" : "Load sample notices"}
              </button>
              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading ? "Extracting…" : "Extract deadlines"}
              </button>
            </div>
          </div>

          {samplesError && <p className="inline-error">{samplesError}</p>}
          {health.state === "offline" && (
            <p className="inline-error">
              Backend appears offline. Extraction may fail until it is back.{" "}
              <button type="button" className="link-btn" onClick={checkHealth}>
                Check again
              </button>
            </p>
          )}
        </form>

        {error && (
          <div className="card state-box error-box" role="alert">
            <div className="state-title">⚠ {result ? "Extraction failed" : "Couldn't extract deadlines"}</div>
            <p>{error}</p>
            {!error.startsWith("Paste at least") && (
              <p className="muted">The server may still be waking up — wait a few seconds and try again.</p>
            )}
            <button type="button" className="btn btn-secondary" onClick={() => extract()}>
              Try again
            </button>
          </div>
        )}

        {loading && (
          <div className="card state-box" aria-live="polite">
            <div className="state-title">Reading notices…</div>
            <p className="muted">Resolving explicit dates, flagging vague ones, merging duplicates.</p>
            <p className="muted state-sub">waking the server — the first request can take up to a minute.</p>
          </div>
        )}

        {!result && !loading && !error && (
          <div className="card state-box empty-box">
            <div className="state-title">[02] results</div>
            <p className="muted">
              No deadlines yet. Paste notices above or load the sample, then hit “Extract deadlines”.
            </p>
          </div>
        )}

        {result && !loading && (
          <section className="results" aria-label="Extracted deadlines">
            <div className="summary">
              <div className="summary-line">
                <strong>{tasks.length}</strong> task{tasks.length === 1 ? "" : "s"} ·{" "}
                <strong>{result.duplicates_merged ?? 0}</strong> duplicate
                {(result.duplicates_merged ?? 0) === 1 ? "" : "s"} merged
              </div>
              <div className="summary-actions">
                <button type="button" className="btn btn-secondary btn-sm" onClick={exportCSV}>
                  Export CSV
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={exportMD}>
                  Export Markdown
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={exportICS}
                  disabled={resolvedCount === 0}
                >
                  Add to calendar (.ics)
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={copyList}
                  aria-label="Copy clean task list to clipboard"
                >
                  {copied ? "Copied ✓" : "Copy list"}
                </button>
                {resolvedCount === 0 && (
                  <span className="muted ics-empty">No confirmed deadlines to add.</span>
                )}
              </div>
            </div>

            <div className="filters" role="group" aria-label="Filter tasks">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`chip${filter === f.id ? " chip-active" : ""}`}
                  aria-pressed={filter === f.id}
                  onClick={() => setFilter(f.id)}
                >
                  {f.label} <span className="chip-count">{counts[f.id]}</span>
                </button>
              ))}
              <div className="filters-tools">
                {query.trim() && (
                  <span className="search-count muted" aria-live="polite">
                    {visibleTasks.length} of {tasks.length}
                  </span>
                )}
                <div className="search-wrap">
                  <label className="sr-only" htmlFor="task-search">
                    Search tasks
                  </label>
                  <input
                    id="task-search"
                    type="search"
                    className="search-input"
                    placeholder="Search tasks…"
                    aria-label="Search tasks"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  {query && (
                    <button
                      type="button"
                      className="search-clear"
                      aria-label="Clear search"
                      onClick={() => setQuery("")}
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
            </div>

            <p className="next-deadline muted">
              {nextTask ? (
                <>
                  Next: <strong>{nextTask.deadline}</strong> · {nextTask.title}
                  {relativeDeadline(nextTask.deadline, result.today || today)
                    ? ` · ${relativeDeadline(nextTask.deadline, result.today || today)}`
                    : ""}
                </>
              ) : (
                "Next: no confirmed deadline yet."
              )}
            </p>

            {tasks.length === 0 ? (
              <div className="card state-box">
                <div className="state-title">No tasks found</div>
                <p className="muted">Try adding one notice per line with clearer wording.</p>
              </div>
            ) : visibleTasks.length === 0 ? (
              <div className="card state-box">
                <div className="state-title">Nothing here</div>
                <p className="muted">
                  {query.trim() ? "No tasks match your search." : "No tasks match this filter."}
                </p>
              </div>
            ) : (
              <div className="task-list">
                {visibleTasks.map((t) => (
                  <TaskCard
                    key={t.id}
                    task={t}
                    today={result.today || today}
                    done={isDone(t, doneMap)}
                    onToggleDone={toggleDone}
                  />
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      <footer className="footer">
        <div className="footer-row">
          <span>mode: {result?.mode || "—"}</span>
          <span className="muted">DeadlineDesk · Fireworks Ultra-fast Buildathon</span>
        </div>
        <p className="footer-privacy muted">
          No account · notices processed in memory and never stored · done ticks stay in your browser
        </p>
        {result?.warnings?.length > 0 && (
          <ul className="warnings" aria-label="Warnings">
            {result.warnings.map((w, i) => (
              <li key={i}>⚠ {w}</li>
            ))}
          </ul>
        )}
      </footer>
    </div>
  );
}
