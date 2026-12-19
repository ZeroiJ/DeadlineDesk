/**
 * Deterministic date parsing and ambiguity detection.
 *
 * Port of backend/dates.py: the only place that decides whether a date in a
 * notice is resolved, ambiguous, missing or past.
 */
import type { DeadlineStatus } from "./types";

export const MONTHS: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const MONTH_RE =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|" +
  "jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

const ISO_RE = /\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/g;
const DMY_RE = /\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2}|\d{2})\b/g;
const DM_RANGE_RE = new RegExp(
  `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:-|–|to)\\s*(\\d{1,2})(?:st|nd|rd|th)?\\s+` +
    `(?:of\\s+)?(${MONTH_RE})\\b\\.?,?\\s*(20\\d{2})?\\b`,
  "gi",
);
const MD_RANGE_RE = new RegExp(
  `\\b(${MONTH_RE})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:-|–|to)\\s*` +
    `(\\d{1,2})(?:st|nd|rd|th)?\\b\\.?,?\\s*(20\\d{2})?\\b`,
  "gi",
);
const DM_RE = new RegExp(
  `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_RE})\\b\\.?,?\\s*(20\\d{2})?\\b`,
  "gi",
);
const MD_RE = new RegExp(
  `\\b(${MONTH_RE})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b\\.?,?\\s*(20\\d{2})?\\b`,
  "gi",
);

const AMBIGUOUS_PATTERNS: Array<[RegExp, string]> = [
  [/\b(?:kaal|kal)\b/i, "Hindi 'kaal/kal' can mean yesterday or tomorrow"],
  [/\b(?:day\s+after\s+tomorrow|parso|parson)\b/i, "relative day phrase"],
  [/\b(?:tomorrow|today|tonight|yesterday)\b/i, "relative day phrase"],
  [
    /\b(?:next|this|coming|upcoming)\s+(?:week|month|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
    "relative week/day phrase",
  ],
  [
    /\b(?:end\s+of\s+(?:the\s+)?(?:week|month)|month[- ]end|eod|end\s+of\s+(?:the\s+)?day)\b/i,
    "vague end-of-period phrase",
  ],
  [
    /\b(?:asap|a\.s\.a\.p\.?|soon|shortly|immediately|at\s+the\s+earliest)\b/i,
    "urgency phrase with no date",
  ],
  [
    /\b(?:within|in|after)\s+(?:\d+|a|an|few|two|three|four|five|six|seven|couple\s+of)\s+(?:days?|weeks?|hours?|months?)\b/i,
    "relative duration phrase",
  ],
  [
    /\b(?:by|before)\s+(?:evening|morning|afternoon|night|noon|midnight)\b/i,
    "part-of-day phrase",
  ],
];

const TIME_12H_RE = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i;
const TIME_24H_RE = /\b(\d{1,2}):(\d{2})\b/;

export interface ParsedDate {
  y: number;
  m: number;
  d: number;
  iso: string;
  ms: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function parseYmd(y: number, m: number, d: number): ParsedDate | null {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (m < 1 || m > 12 || d < 1) return null;
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const monthLengths = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (d > monthLengths[m - 1]) return null;
  const iso = `${String(y).padStart(4, "0")}-${pad2(m)}-${pad2(d)}`;
  return { y, m, d, iso, ms: Date.UTC(y, m - 1, d) };
}

export function parseIsoDate(value: string): ParsedDate | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  return parseYmd(Number(m[1]), Number(m[2]), Number(m[3]));
}

export interface DeadlineInfoInit {
  status: DeadlineStatus;
  deadline?: string | null;
  deadline_text?: string | null;
  deadline_time?: string | null;
  ambiguity_reason?: string | null;
}

export class DeadlineInfo {
  readonly status: DeadlineStatus;
  readonly deadline: string | null;
  readonly deadline_text: string | null;
  readonly deadline_time: string | null;
  readonly ambiguity_reason: string | null;

  constructor(init: DeadlineInfoInit) {
    this.status = init.status;
    this.deadline = init.deadline ?? null;
    this.deadline_text = init.deadline_text ?? null;
    this.deadline_time = init.deadline_time ?? null;
    this.ambiguity_reason = init.ambiguity_reason ?? null;
  }

  get needs_confirmation(): boolean {
    return this.status !== "resolved";
  }
}

function yearFrom(raw: string | undefined | null, todayYear: number): number {
  if (!raw) return todayYear;
  let y = Number(raw);
  if (y < 100) y += 2000;
  return y;
}

function allMatches(line: string, re: RegExp): RegExpExecArray[] {
  const out: RegExpExecArray[] = [];
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    out.push(m);
    if (m[0].length === 0) re.lastIndex++;
  }
  return out;
}

interface Candidate {
  pos: number;
  parsed: ParsedDate;
  raw: string;
  yearMissing: boolean;
}

function explicitCandidates(line: string, todayParsed: ParsedDate): Candidate[] {
  const out: Candidate[] = [];
  const todayYear = todayParsed.y;

  for (const m of allMatches(line, ISO_RE)) {
    const parsed = parseYmd(Number(m[1]), Number(m[2]), Number(m[3]));
    if (parsed) out.push({ pos: m.index, parsed, raw: m[0], yearMissing: false });
  }

  for (const m of allMatches(line, DMY_RE)) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    const y = yearFrom(m[3], todayYear);
    const parsed = parseYmd(y, mo, d);
    if (parsed) out.push({ pos: m.index, parsed, raw: m[0], yearMissing: false });
  }

  for (const m of allMatches(line, DM_RANGE_RE)) {
    const d = Number(m[2]);
    const mo = MONTHS[m[3].toLowerCase()];
    const y = yearFrom(m[4], todayYear);
    const parsed = parseYmd(y, mo, d);
    if (parsed) out.push({ pos: m.index, parsed, raw: m[0], yearMissing: m[4] === undefined });
  }

  for (const m of allMatches(line, MD_RANGE_RE)) {
    const mo = MONTHS[m[1].toLowerCase()];
    const d = Number(m[3]);
    const y = yearFrom(m[4], todayYear);
    const parsed = parseYmd(y, mo, d);
    if (parsed) out.push({ pos: m.index, parsed, raw: m[0], yearMissing: m[4] === undefined });
  }

  for (const m of allMatches(line, DM_RE)) {
    const d = Number(m[1]);
    const mo = MONTHS[m[2].toLowerCase()];
    const y = yearFrom(m[3], todayYear);
    const parsed = parseYmd(y, mo, d);
    if (parsed) out.push({ pos: m.index, parsed, raw: m[0], yearMissing: m[3] === undefined });
  }

  for (const m of allMatches(line, MD_RE)) {
    const mo = MONTHS[m[1].toLowerCase()];
    const d = Number(m[2]);
    const y = yearFrom(m[3], todayYear);
    const parsed = parseYmd(y, mo, d);
    if (parsed) out.push({ pos: m.index, parsed, raw: m[0], yearMissing: m[3] === undefined });
  }

  out.sort((a, b) => a.pos - b.pos || b.raw.length - a.raw.length);
  return out;
}

export function extractTime(line: string): string | null {
  const m = TIME_12H_RE.exec(line);
  if (m) {
    let hour = Number(m[1]);
    const minute = Number(m[2] ?? 0);
    if (hour >= 1 && hour <= 12 && minute >= 0 && minute <= 59) {
      const suffix = m[3].toLowerCase();
      if (suffix === "am") {
        hour = hour === 12 ? 0 : hour;
      } else {
        hour = hour === 12 ? 12 : hour + 12;
      }
      return `${pad2(hour)}:${pad2(minute)}`;
    }
  }
  const m24 = TIME_24H_RE.exec(line);
  if (m24) {
    const hour = Number(m24[1]);
    const minute = Number(m24[2]);
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      return `${pad2(hour)}:${pad2(minute)}`;
    }
  }
  return null;
}

export function findAmbiguousPhrase(line: string): [string, string] | null {
  let best: [number, string, string] | null = null;
  for (const [pattern, explanation] of AMBIGUOUS_PATTERNS) {
    const m = pattern.exec(line);
    if (m && (best === null || m.index < best[0])) {
      best = [m.index, m[0], explanation];
    }
  }
  if (best === null) return null;
  return [best[1], best[2]];
}

export function resolveDeadline(line: string, today: string): DeadlineInfo {
  const todayParsed = parseIsoDate(today);
  if (!todayParsed) throw new RangeError(`Invalid today date: ${today}`);
  const timeStr = extractTime(line);
  const candidates = explicitCandidates(line, todayParsed);

  if (candidates.length > 0) {
    const { parsed, raw, yearMissing } = candidates[0];
    if (parsed.ms < todayParsed.ms) {
      const reason =
        `Date ${parsed.iso} has already passed relative to today (${todayParsed.iso})` +
        (yearMissing ? " and the year was not stated" : "") +
        "; verify with sender.";
      return new DeadlineInfo({
        status: "past",
        deadline: parsed.iso,
        deadline_text: raw,
        deadline_time: timeStr,
        ambiguity_reason: reason,
      });
    }
    return new DeadlineInfo({
      status: "resolved",
      deadline: parsed.iso,
      deadline_text: raw,
      deadline_time: timeStr,
    });
  }

  const vague = findAmbiguousPhrase(line);
  if (vague) {
    const [matched, explanation] = vague;
    return new DeadlineInfo({
      status: "ambiguous",
      deadline: null,
      deadline_text: matched,
      deadline_time: timeStr,
      ambiguity_reason:
        `Vague/relative date phrase '${matched}' (${explanation}) ` +
        "cannot be resolved without the notice date; confirm with sender.",
    });
  }

  return new DeadlineInfo({
    status: "missing",
    deadline: null,
    deadline_text: null,
    deadline_time: timeStr,
    ambiguity_reason: "No deadline date found in this notice; confirm with sender.",
  });
}
