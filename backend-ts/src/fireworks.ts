/**
 * Minimal Fireworks (Nexus) chat-completions client.
 *
 * The API key is read from the Worker environment (FIREWORKS_API_KEY) and is
 * never returned to clients or written to logs.
 */
import type { Env } from "./types";

export const DEFAULT_BASE_URL = "https://api.fireworks.ai/inference/v1";
export const DEFAULT_MODEL = "auto";
export const DEFAULT_MAX_TOKENS = 16384;

export class FireworksError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FireworksError";
  }
}

export class ModelValueError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValueError";
  }
}

export class JSONDecodeError extends ModelValueError {
  constructor(message: string) {
    super(message);
    this.name = "JSONDecodeError";
  }
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface FireworksClientOptions {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  maxTokens?: number;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
}

function parseMaxTokens(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_MAX_TOKENS;
  const trimmed = raw.trim();
  if (!/^[+-]?\d+$/.test(trimmed)) return DEFAULT_MAX_TOKENS;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : DEFAULT_MAX_TOKENS;
}

export class FireworksClient {
  readonly apiKey: string;
  readonly model: string;
  readonly baseUrl: string;
  readonly maxTokens: number;
  readonly timeoutMs: number;
  private readonly fetchImpl: FetchLike;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: FireworksClientOptions = {}) {
    this.apiKey = (options.apiKey ?? "").trim();
    this.model = (options.model || DEFAULT_MODEL).trim();
    this.baseUrl = (options.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.maxTokens = options.maxTokens ?? DEFAULT_MAX_TOKENS;
    this.timeoutMs = options.timeoutMs ?? 45_000;
    this.fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init));
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  static fromEnv(env: Env = {}): FireworksClient {
    return new FireworksClient({
      apiKey: env.FIREWORKS_API_KEY ?? "",
      model: env.FIREWORKS_MODEL || DEFAULT_MODEL,
      baseUrl: env.FIREWORKS_BASE_URL || DEFAULT_BASE_URL,
      maxTokens: parseMaxTokens(env.FIREWORKS_MAX_TOKENS),
    });
  }

  get configured(): boolean {
    return Boolean(this.apiKey);
  }

  private async fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await this.fetchImpl(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async completeJson(systemPrompt: string, userPrompt: string): Promise<string> {
    if (!this.configured) {
      throw new FireworksError("FIREWORKS_API_KEY is not set on the server");
    }

    const url = `${this.baseUrl}/chat/completions`;
    const payload = {
      model: this.model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0,
      max_tokens: this.maxTokens,
      response_format: { type: "json_object" },
    };
    const headers = {
      Authorization: `Bearer ${this.apiKey}`,
      "Content-Type": "application/json",
    };

    let lastError: Error | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      let response: Response;
      try {
        response = await this.fetchWithTimeout(url, {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
        });
      } catch (err) {
        const name = (err as { name?: string } | null)?.name;
        const errorName =
          name === "AbortError" || name === "TimeoutError" ? "TimeoutException" : name || "Error";
        lastError = new FireworksError(`Fireworks request failed: ${errorName}`);
        if (attempt === 0) await this.sleep(500);
        continue;
      }

      if (response.status >= 400) {
        let text = "";
        try {
          text = await response.text();
        } catch {
          text = "";
        }
        const detail = text.slice(0, 300).replace(/\n/g, " ");
        lastError = new FireworksError(
          `Fireworks API returned HTTP ${response.status}: ${detail}`,
        );
        // Retry once on rate limits / server errors only.
        if (response.status === 429 || (response.status >= 500 && response.status <= 599)) {
          if (attempt === 0) await this.sleep(500);
          continue;
        }
        break;
      }

      let raw: string;
      try {
        raw = await response.text();
      } catch (err) {
        throw new ModelValueError(`Fireworks API response could not be read: ${(err as Error).message}`);
      }
      let data: unknown;
      try {
        data = JSON.parse(raw);
      } catch (err) {
        throw new JSONDecodeError(`Fireworks API returned invalid JSON: ${(err as Error).message}`);
      }
      const record =
        data !== null && typeof data === "object" && !Array.isArray(data)
          ? (data as Record<string, unknown>)
          : {};
      const choicesRaw = record.choices || [];
      const choices = Array.isArray(choicesRaw) ? choicesRaw : [];
      if (choices.length === 0) {
        lastError = new FireworksError("Fireworks API returned no choices");
        break;
      }
      const first = choices[0];
      const message =
        first !== null && typeof first === "object" && !Array.isArray(first)
          ? ((first as Record<string, unknown>).message as Record<string, unknown> | undefined) || {}
          : {};
      let content: unknown = message?.content;
      if (Array.isArray(content)) {
        content = content
          .map((part) => {
            if (part !== null && typeof part === "object" && !Array.isArray(part)) {
              const text = (part as Record<string, unknown>).text;
              return text === undefined || text === null ? "" : String(text);
            }
            return String(part);
          })
          .join("");
      }
      if (typeof content !== "string" || !content.trim()) {
        lastError = new FireworksError("Fireworks API returned empty content");
        break;
      }
      return content;
    }

    throw lastError ?? new FireworksError("Fireworks request failed");
  }
}
