/**
 * Notice extraction: Fireworks `auto` model mode + deterministic offline fallback.
 *
 * Port of backend/extractor.py. Both modes produce TaskDraft objects that then
 * pass through the same reconciliation (deterministic date safety net) and
 * deduplication pipeline.
 */
import { DeadlineInfo, parseIsoDate, resolveDeadline } from "./dates";
import {
  FireworksClient,
  FireworksError,
  ModelValueError,
} from "./fireworks";
import type { ActualMode, DeadlineStatus, ExtractMode, TaskDraft } from "./types";

export const SUBJECT_KEYWORDS: Record<string, string[]> = {
  Mathematics: ["maths", "math", "mathematics", "algebra", "calculus", "geometry", "trigonometry"],
  Physics: ["physics", "phy"],
  Chemistry: ["chemistry", "chem"],
  Biology: ["biology", "botany", "zoology"],
  English: ["english", "grammar", "literature"],
  Hindi: ["hindi"],
  "Computer Science": [
    "computer science", "programming", "python", "java", "javascript", "dsa",
    "data structures", "dbms", "operating systems", "networks", "coding", "cs",
  ],
  Electronics: ["electronics", "circuits", "signals"],
  Mechanical: ["mechanical", "thermodynamics", "fluid mechanics"],
  Civil: ["civil", "surveying"],
  Economics: ["economics", "economy"],
  Accountancy: ["accountancy", "accounts", "accounting"],
  "Business Studies": ["business studies", "business"],
  History: ["history"],
  Geography: ["geography"],
  "Political Science": ["political science", "polity", "civics"],
  "Environmental Science": ["environmental science", "environmental", "evs"],
  Law: ["law", "legal", "constitution"],
  Event: ["fest", "event", "workshop", "seminar", "competition", "quiz", "hackathon", "sports", "cultural"],
  Administration: [
    "fees", "fee", "scholarship", "registration", "form", "hall ticket", "id card",
    "library", "hostel", "attendance",
  ],
};

const SUBJECT_LINE_RE = /(?:subject|sub)\s*[:\-]\s*([A-Za-z][A-Za-z &]{1,40})/i;
const BULLET_RE = /^[\s\-*\u2022\u25cf\u25aa\u25e6>]+/;
const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u2600-\u27BF\uFE0F\u200D]+/gu;

function codePoints(text: string): string[] {
  return Array.from(text);
}

function sliceCodePoints(text: string, maxLen: number): string {
  const chars = codePoints(text);
  return chars.length > maxLen ? chars.slice(0, maxLen).join("") : text;
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function cleanLine(line: string): string {
  let text = line.trim().replace(BULLET_RE, "");
  text = text.replace(EMOJI_RE, "");
  return normalizeWhitespace(text);
}

export function splitNoticeLines(text: string): Array<[number, string]> {
  const lines: Array<[number, string]> = [];
  const rawLines = text.split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/);
  for (const raw of rawLines) {
    if (raw.trim()) {
      lines.push([lines.length, raw.trim()]);
    }
  }
  return lines;
}

function titleCase(text: string): string {
  return text
    .toLowerCase()
    .replace(/(^|[^a-z])([a-z])/g, (_match, prefix: string, char: string) => prefix + char.toUpperCase());
}

export function detectSubject(line: string): string {
  const explicit = SUBJECT_LINE_RE.exec(line);
  if (explicit) {
    const candidate = explicit[1].replace(/\s+/g, " ").replace(/^[ -]+|[ -]+$/g, "");
    if (candidate) return titleCase(candidate);
  }
  const lowered = line.toLowerCase();
  let bestSubject = "General";
  let bestScore = 0;
  for (const [subject, keywords] of Object.entries(SUBJECT_KEYWORDS)) {
    let score = 0;
    for (const keyword of keywords) {
      const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`\\b${escaped}\\b`).test(lowered)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestSubject = subject;
    }
  }
  return bestSubject;
}

export function makeTitle(line: string, maxLen = 110): string {
  const title = cleanLine(line);
  if (codePoints(title).length > maxLen) {
    const truncated = codePoints(title).slice(0, maxLen - 1).join("").replace(/\s+$/, "");
    return truncated + "…";
  }
  return title || sliceCodePoints(line.trim(), maxLen);
}

export function draftFromLine(index: number, line: string, today: string): TaskDraft {
  const info = resolveDeadline(line, today);
  return {
    title: makeTitle(line),
    subject: detectSubject(line),
    deadline: info.deadline,
    deadline_time: info.deadline_time,
    deadline_text: info.deadline_text,
    deadline_status: info.status,
    ambiguity_reason: info.ambiguity_reason,
    needs_confirmation: info.needs_confirmation,
    source_index: index,
    source_line: line,
    merged_sources: [],
  };
}

export function extractOffline(text: string, today: string): TaskDraft[] {
  return splitNoticeLines(text).map(([i, line]) => draftFromLine(i, line, today));
}

// --------------------------------------------------------------------------
// Fireworks model mode
// --------------------------------------------------------------------------

export const SYSTEM_PROMPT = `You extract actionable deadlines from messy college notices (WhatsApp/Telegram/email forwards) for a student.
Today's date is {today}.

Return ONLY a JSON object of the form:
{"tasks": [{"title": "...", "subject": "...", "deadline": "YYYY-MM-DD or null", "deadline_text": "verbatim phrase or null", "deadline_status": "resolved|ambiguous|missing", "ambiguity_reason": "short reason or null", "source_index": 0, "source_line": "verbatim notice line"}]}

Rules:
- deadline must be a calendar date ONLY when the notice states an explicit calendar date (e.g. "20 Dec", "20/12/2026", "2026-12-20"). Otherwise deadline is null.
- NEVER convert vague or relative dates (tomorrow, today, kaal/kal, next week, next Friday, this weekend, ASAP, soon, end of month) into a calendar date. Mark them deadline_status "ambiguous", deadline null, and explain why in ambiguity_reason.
- If no deadline is mentioned at all, use deadline_status "missing", deadline null.
- One notice line can contain multiple tasks with distinct deadlines; split them. Otherwise emit one task per notice line.
- Copy source_line and deadline_text verbatim from the input. source_index must be the integer index shown next to that line.
- Ignore greetings, signatures, emojis-only lines, and lines with no actionable task.
- Do not invent tasks, subjects, dates, or source lines that are not in the input.
- title: short, specific action (<= 80 chars). subject: e.g. Mathematics, Physics, Computer Science, Administration, Event, General.`;

export function buildSystemPrompt(today: string): string {
  return SYSTEM_PROMPT.replace("{today}", today);
}

function stripCodeFences(text: string): string {
  let cleaned = text.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```[a-zA-Z0-9_-]*\s*/, "");
    cleaned = cleaned.replace(/\s*```$/, "");
  }
  return cleaned.trim();
}

export function parseJsonObject(text: string): Record<string, unknown> {
  const cleaned = stripCodeFences(text);
  let data: unknown;
  try {
    data = JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start === -1 || end <= start) {
      throw new ModelValueError("Model response did not contain a JSON object");
    }
    try {
      data = JSON.parse(cleaned.slice(start, end + 1));
    } catch (err) {
      throw new ModelValueError(`Model response was not valid JSON: ${(err as Error).message}`);
    }
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new ModelValueError("Model response JSON was not an object");
  }
  return data as Record<string, unknown>;
}

function normForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function excerptInSource(excerpt: string, source: string): boolean {
  const a = normForMatch(excerpt);
  const b = normForMatch(source);
  if (!a || !b) return false;
  return a.includes(b) || b.includes(a);
}

export function reconcileModelTask(
  raw: Record<string, unknown>,
  lines: Array<[number, string]>,
  today: string,
  warnings: string[],
): TaskDraft | null {
  const byIndex = new Map<number, string>(lines);
  const rawIndex = raw.source_index;
  let sourceIndex: number | null =
    typeof rawIndex === "number" && Number.isInteger(rawIndex) && byIndex.has(rawIndex)
      ? rawIndex
      : null;

  const rawSource = typeof raw.source_line === "string" ? raw.source_line.trim() : "";

  if (sourceIndex === null && rawSource) {
    for (const [idx, line] of lines) {
      if (excerptInSource(rawSource, line)) {
        sourceIndex = idx;
        break;
      }
    }
  }
  if (sourceIndex === null) {
    warnings.push(
      "Dropped a model task whose source_index/source_line did not match any notice line.",
    );
    return null;
  }

  const canonicalLine = byIndex.get(sourceIndex) as string;
  if (rawSource && !excerptInSource(rawSource, canonicalLine)) {
    warnings.push(
      `Dropped a model task for line ${sourceIndex}: its source_line excerpt did not match the input.`,
    );
    return null;
  }

  // Deterministic safety net: our own parser is authoritative for dates.
  let info = resolveDeadline(canonicalLine, today);

  const rawStatus = raw.deadline_status;
  const modelStatus = (rawStatus ? String(rawStatus) : "").trim().toLowerCase();
  const modelDeadline = raw.deadline;
  const modelReason = raw.ambiguity_reason;
  const rawDeadlineText = raw.deadline_text;
  const excerpt = typeof rawDeadlineText === "string" ? rawDeadlineText.trim() : "";
  const excerptGrounded = Boolean(excerpt) && excerptInSource(excerpt, canonicalLine);

  if (excerptGrounded) {
    const excerptInfo = resolveDeadline(excerpt, today);
    if (excerptInfo.status === "resolved" || excerptInfo.status === "past") {
      info = new DeadlineInfo({
        status: excerptInfo.status,
        deadline: excerptInfo.deadline,
        deadline_text: excerpt,
        deadline_time: info.deadline_time || excerptInfo.deadline_time,
        ambiguity_reason: excerptInfo.ambiguity_reason,
      });
    } else if (excerptInfo.status === "ambiguous") {
      info = new DeadlineInfo({
        status: "ambiguous",
        deadline: null,
        deadline_text: excerpt,
        deadline_time: info.deadline_time,
        ambiguity_reason:
          typeof modelReason === "string" && modelReason.trim()
            ? modelReason.trim()
            : excerptInfo.ambiguity_reason,
      });
    }
  }

  let status: DeadlineStatus = info.status;
  let deadline = info.deadline;
  let deadlineText = info.deadline_text;
  let ambiguityReason = info.ambiguity_reason;
  let needsConfirmation = info.needs_confirmation;

  if (status === "missing") {
    if (modelStatus === "resolved" && typeof modelDeadline === "string") {
      const parsed = parseIsoDate(modelDeadline);
      const todayParsed = parseIsoDate(today);
      if (parsed && excerptGrounded) {
        deadline = parsed.iso;
        deadlineText = excerpt;
        if (todayParsed && parsed.ms < todayParsed.ms) {
          status = "past";
          needsConfirmation = true;
          ambiguityReason =
            `Date ${deadline} has already passed relative to today (${todayParsed.iso}); ` +
            "verify with sender.";
        } else {
          status = "resolved";
          needsConfirmation = false;
          ambiguityReason = null;
        }
      } else {
        warnings.push(
          `Dropped a model task for line ${sourceIndex}: its resolved date was not grounded in the source text.`,
        );
        return null;
      }
    } else if (modelStatus === "ambiguous") {
      status = "ambiguous";
      deadline = null;
      deadlineText = excerpt || null;
      needsConfirmation = true;
      ambiguityReason =
        typeof modelReason === "string" && modelReason.trim()
          ? modelReason.trim()
          : "Deadline is vague/relative; confirm with sender.";
    }
  }

  let title = typeof raw.title === "string" ? normalizeWhitespace(raw.title) : "";
  if (!title) title = makeTitle(canonicalLine);
  title = sliceCodePoints(title, 120);

  let subject = typeof raw.subject === "string" ? normalizeWhitespace(raw.subject) : "";
  if (!subject) subject = detectSubject(canonicalLine);
  subject = sliceCodePoints(subject, 60);

  return {
    title,
    subject,
    deadline,
    deadline_time: info.deadline_time,
    deadline_text: deadlineText,
    deadline_status: status,
    ambiguity_reason: ambiguityReason,
    needs_confirmation: needsConfirmation,
    source_index: sourceIndex,
    source_line: canonicalLine,
    merged_sources: [],
  };
}

export async function extractWithModel(
  text: string,
  today: string,
  client?: FireworksClient,
  warnings?: string[],
): Promise<TaskDraft[]> {
  const warn = warnings ?? [];
  const fw = client ?? new FireworksClient();
  const lines = splitNoticeLines(text);
  if (lines.length === 0) return [];

  const numbered = lines.map(([idx, line]) => `[${idx}] ${line}`).join("\n");
  const content = await fw.completeJson(buildSystemPrompt(today), `Notices:\n${numbered}`);
  const data = parseJsonObject(content);
  const rawTasks = data.tasks;
  if (!Array.isArray(rawTasks)) {
    throw new ModelValueError("Model JSON did not contain a 'tasks' list");
  }
  if (rawTasks.length === 0) {
    throw new ModelValueError("Model returned zero tasks for non-empty input");
  }

  const drafts: TaskDraft[] = [];
  const seenKeys = new Set<string>();
  for (const raw of rawTasks) {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) continue;
    const draft = reconcileModelTask(raw as Record<string, unknown>, lines, today, warn);
    if (draft === null) continue;
    const key = `${draft.source_index}\u0000${draft.title.toLowerCase()}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    drafts.push(draft);
  }
  if (drafts.length === 0) {
    throw new ModelValueError("Model returned no valid tasks after validation");
  }
  return drafts;
}

export async function extract(
  text: string,
  today: string,
  mode: ExtractMode = "auto",
  client?: FireworksClient,
): Promise<[TaskDraft[], ActualMode, string | null, string[]]> {
  const warnings: string[] = [];
  const fw = client ?? new FireworksClient();

  if (mode === "offline") {
    return [extractOffline(text, today), "offline-heuristic", null, warnings];
  }

  if (mode === "model") {
    if (!fw.configured) {
      throw new FireworksError(
        "FIREWORKS_API_KEY is not set on the server; mode='model' requires it",
      );
    }
    try {
      const drafts = await extractWithModel(text, today, fw, warnings);
      return [drafts, "fireworks-auto", fw.model, warnings];
    } catch (exc) {
      if (exc instanceof FireworksError || exc instanceof ModelValueError) {
        throw new FireworksError(exc.message);
      }
      throw exc;
    }
  }

  // mode === "auto"
  if (!fw.configured) {
    warnings.push(
      "FIREWORKS_API_KEY is not set on the server; used offline heuristic extraction.",
    );
    return [extractOffline(text, today), "offline-heuristic", null, warnings];
  }

  try {
    const drafts = await extractWithModel(text, today, fw, warnings);
    return [drafts, "fireworks-auto", fw.model, warnings];
  } catch (exc) {
    if (exc instanceof FireworksError || exc instanceof ModelValueError) {
      warnings.push(
        `Fireworks model extraction failed (${exc.name}: ${exc.message}); fell back to offline heuristic extraction.`,
      );
      return [extractOffline(text, today), "offline-heuristic", null, warnings];
    }
    throw exc;
  }
}
