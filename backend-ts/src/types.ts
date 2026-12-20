export type DeadlineStatus = "resolved" | "ambiguous" | "missing" | "past";
export type Priority = "high" | "medium" | "low" | "unknown";
export type ExtractMode = "auto" | "model" | "offline";
export type ActualMode = "fireworks-auto" | "offline-heuristic";

export interface SourceRef {
  index: number;
  line: string;
}

export interface TaskDraft {
  title: string;
  subject: string;
  deadline: string | null;
  deadline_time: string | null;
  deadline_text: string | null;
  deadline_status: DeadlineStatus;
  ambiguity_reason: string | null;
  needs_confirmation: boolean;
  source_index: number;
  source_line: string;
  merged_sources: SourceRef[];
}

export interface Task {
  id: string;
  title: string;
  subject: string;
  deadline: string | null;
  deadline_time: string | null;
  deadline_text: string | null;
  deadline_status: DeadlineStatus;
  ambiguity_reason: string | null;
  needs_confirmation: boolean;
  priority: Priority;
  source_index: number;
  source_line: string;
  merged_sources: SourceRef[];
}

export interface ExtractResponse {
  mode: ActualMode;
  model: string | null;
  today: string;
  tasks: Task[];
  duplicates_merged: number;
  warnings: string[];
}

export interface Env {
  FIREWORKS_API_KEY?: string;
  FIREWORKS_MODEL?: string;
  FIREWORKS_BASE_URL?: string;
  FIREWORKS_MAX_TOKENS?: string;
  FRONTEND_ORIGINS?: string;
}
