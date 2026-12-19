/**
 * Duplicate announcement detection, merging, priority and ordering.
 *
 * Port of backend/deduplication.py.
 */
import { parseIsoDate } from "./dates";
import type { DeadlineStatus, Priority, SourceRef, Task, TaskDraft } from "./types";

export const STOPWORDS = new Set<string>([
  "a", "an", "the", "is", "are", "was", "were", "be", "been", "to", "of", "in", "on", "at",
  "by", "for", "and", "or", "with", "from", "this", "that", "it", "as", "will", "shall",
  "please", "kindly", "note", "notice", "reminder", "remind", "all", "students", "student",
  "dear", "guys", "everyone", "today", "urgent", "important", "due", "deadline", "last",
  "date", "final", "submit", "submission", "submitted", "submitting", "before", "till",
  "until", "must", "should", "your", "you", "we", "our", "have", "has", "do", "not", "no",
  "am", "pm", "ok", "okay", "thanks", "thank",
]);

const MONTH_WORDS = new Set<string>([
  "jan", "january", "feb", "february", "mar", "march", "apr", "april", "may", "jun", "june",
  "jul", "july", "aug", "august", "sep", "sept", "september", "oct", "october", "nov",
  "november", "dec", "december",
]);

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function tokenize(text: string): Set<string> {
  const tokens = new Set<string>();
  for (const raw of normalize(text).split(/\s+/)) {
    if (!raw) continue;
    if (/^\d+$/.test(raw) || MONTH_WORDS.has(raw) || STOPWORDS.has(raw)) continue;
    let token = raw;
    if (token.length > 4 && token.endsWith("s") && !token.endsWith("ss")) {
      token = token.slice(0, -1);
    }
    if (token.length > 1) tokens.add(token);
  }
  return tokens;
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const token of a) {
    if (b.has(token)) shared += 1;
  }
  return shared / (a.size + b.size - shared);
}

function sameSubject(a: TaskDraft, b: TaskDraft): boolean {
  const sa = a.subject.trim().toLowerCase();
  const sb = b.subject.trim().toLowerCase();
  return Boolean(sa && sb && sa === sb && sa !== "general");
}

function isResolved(draft: TaskDraft): boolean {
  return (
    (draft.deadline_status === "resolved" || draft.deadline_status === "past") &&
    draft.deadline !== null
  );
}

export function duplicateRelationship(a: TaskDraft, b: TaskDraft): "duplicate" | "conflict" | "distinct" {
  const ta = tokenize(a.title);
  const tb = tokenize(b.title);
  const sim = jaccard(ta, tb);
  let shared = 0;
  for (const token of ta) {
    if (tb.has(token)) shared += 1;
  }
  const overlap = ta.size > 0 && tb.size > 0 ? shared / Math.min(ta.size, tb.size) : 0;
  const sharedTokens = shared;
  const same = sameSubject(a, b);

  const aRes = isResolved(a);
  const bRes = isResolved(b);

  if (aRes && bRes) {
    if (a.deadline === b.deadline) {
      if (sim >= 0.5 || (same && sharedTokens >= 2 && overlap >= 0.4)) return "duplicate";
      return "distinct";
    }
    // Same deadline wording but different dates: rescheduled/conflicting.
    if (sim >= 0.6 || (same && sharedTokens >= 2 && overlap >= 0.5)) return "conflict";
    return "distinct";
  }

  if (aRes !== bRes) {
    // One announcement has a firm date, the other is vague — merge only
    // when wording is nearly identical (same task, updated info).
    return sim >= 0.75 && (same || sim >= 0.85) ? "duplicate" : "distinct";
  }

  // Both unresolved (ambiguous/missing).
  if (sim >= 0.7 && (same || sim >= 0.85)) return "duplicate";
  return "distinct";
}

function cloneDraft(draft: TaskDraft): TaskDraft {
  return {
    ...draft,
    merged_sources: draft.merged_sources.map((ref) => ({ ...ref })),
  };
}

function mergePair(primaryIn: TaskDraft, otherIn: TaskDraft): TaskDraft {
  let primary = primaryIn;
  let other = otherIn;
  if (isResolved(other) && !isResolved(primary)) {
    [primary, other] = [other, primary];
  }

  const sources: SourceRef[] = [
    { index: primary.source_index, line: primary.source_line },
    ...primary.merged_sources,
    { index: other.source_index, line: other.source_line },
    ...other.merged_sources,
  ];

  // Deduplicate by index, preserve order.
  const unique: SourceRef[] = [];
  const seen = new Set<number>();
  for (const ref of sources) {
    if (!seen.has(ref.index)) {
      seen.add(ref.index);
      unique.push(ref);
    }
  }

  const merged = cloneDraft(primary);
  merged.source_index = unique[0].index;
  merged.source_line = unique[0].line;
  merged.merged_sources = unique.slice(1);
  // Fill gaps from the duplicate source.
  if (merged.subject === "General" && other.subject !== "General") {
    merged.subject = other.subject;
  }
  if (merged.deadline === null && other.deadline !== null) {
    merged.deadline = other.deadline;
    merged.deadline_text = other.deadline_text;
    merged.deadline_status = other.deadline_status;
    merged.ambiguity_reason = other.ambiguity_reason;
  }
  if (merged.deadline_time === null && other.deadline_time !== null) {
    merged.deadline_time = other.deadline_time;
  }
  if (
    Array.from(other.title).length > Array.from(merged.title).length &&
    Array.from(other.title).length <= 120
  ) {
    merged.title = other.title;
  }
  merged.needs_confirmation = merged.needs_confirmation && other.needs_confirmation;
  return merged;
}

export function deduplicate(
  drafts: TaskDraft[],
): [TaskDraft[], number, string[]] {
  const merged: TaskDraft[] = [];
  const warnings: string[] = [];
  let duplicatesMerged = 0;

  for (const draft of [...drafts].sort((a, b) => a.source_index - b.source_index)) {
    let matchIdx: number | null = null;
    for (let i = 0; i < merged.length; i++) {
      const existing = merged[i];
      const rel = duplicateRelationship(existing, draft);
      if (rel === "duplicate") {
        matchIdx = i;
        break;
      }
      if (rel === "conflict") {
        warnings.push(
          `Possible duplicate with conflicting deadlines kept separate: ` +
            `line ${existing.source_index} (${existing.deadline}) vs line ${draft.source_index} (${draft.deadline}).`,
        );
      }
    }
    if (matchIdx === null) {
      merged.push(draft);
    } else {
      merged[matchIdx] = mergePair(merged[matchIdx], draft);
      duplicatesMerged += 1;
    }
  }

  return [merged, duplicatesMerged, warnings];
}

export function computePriority(
  deadline: string | null,
  status: DeadlineStatus,
  today: string,
): Priority {
  if (status !== "resolved" || !deadline) return "unknown";
  const deadlineParsed = parseIsoDate(deadline);
  const todayParsed = parseIsoDate(today);
  if (!deadlineParsed || !todayParsed) return "unknown";
  const daysLeft = Math.round((deadlineParsed.ms - todayParsed.ms) / 86_400_000);
  if (daysLeft <= 2) return "high";
  if (daysLeft <= 7) return "medium";
  return "low";
}

export function finalizeTasks(
  drafts: TaskDraft[],
  today: string,
): [Task[], number, string[]] {
  const [merged, duplicatesMerged, warnings] = deduplicate(drafts);

  const groupOrder: Record<string, number> = {
    resolved: 0,
    past: 1,
    ambiguous: 2,
    missing: 3,
  };

  const compare = (a: TaskDraft, b: TaskDraft): number => {
    const ga = groupOrder[a.deadline_status] ?? 4;
    const gb = groupOrder[b.deadline_status] ?? 4;
    if (ga !== gb) return ga - gb;

    if (a.deadline_status === "resolved") {
      const aHas = Boolean(a.deadline);
      const bHas = Boolean(b.deadline);
      const da = aHas ? (a.deadline as string) : "";
      const db = bHas ? (b.deadline as string) : "";
      if (da !== db) return da < db ? -1 : 1;
      if (aHas && bHas) {
        const ta = a.deadline_time || "99:99";
        const tb = b.deadline_time || "99:99";
        if (ta !== tb) return ta < tb ? -1 : 1;
      }
      return a.source_index - b.source_index;
    }

    if (a.deadline_status === "past") {
      const da = a.deadline || "";
      const db = b.deadline || "";
      if (da !== db) return da < db ? -1 : 1;
      return a.source_index - b.source_index;
    }

    return a.source_index - b.source_index;
  };

  const ordered = [...merged].sort(compare);
  const tasks: Task[] = ordered.map((draft, i) => ({
    id: `task-${i + 1}`,
    title: draft.title,
    subject: draft.subject,
    deadline: draft.deadline,
    deadline_time: draft.deadline_time,
    deadline_text: draft.deadline_text,
    deadline_status: draft.deadline_status,
    ambiguity_reason: draft.ambiguity_reason,
    needs_confirmation: draft.needs_confirmation,
    priority: computePriority(draft.deadline, draft.deadline_status, today),
    source_index: draft.source_index,
    source_line: draft.source_line,
    merged_sources: draft.merged_sources,
  }));
  return [tasks, duplicatesMerged, warnings];
}
