/**
 * DeadlineDesk API routes, validation and CORS for Cloudflare Workers.
 */
import { parseIsoDate } from "./dates";
import { finalizeTasks } from "./deduplication";
import { extract } from "./extractor";
import { FireworksClient, FireworksError } from "./fireworks";
import { SAMPLE_NOTICES } from "./samples";
import type { Env, ExtractMode, ExtractResponse } from "./types";

interface CorsInfo {
  headers: Record<string, string>;
  allowed: boolean;
}

interface ValidationIssue {
  loc: Array<string | number>;
  msg: string;
  type: string;
}

function resolveOrigins(env: Env): string[] {
  const raw = (env.FRONTEND_ORIGINS ?? "*").trim();
  const origins = raw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return origins.length > 0 ? origins : ["*"];
}

function buildCors(request: Request, env: Env): CorsInfo {
  const origins = resolveOrigins(env);
  const wildcard = origins.includes("*");
  const origin = request.headers.get("Origin");
  const headers: Record<string, string> = {};
  let allowed = wildcard;

  if (wildcard) {
    headers["Access-Control-Allow-Origin"] = "*";
  } else if (origin && origins.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Vary"] = "Origin";
    allowed = true;
  } else {
    headers["Vary"] = "Origin";
  }
  return { headers, allowed };
}

function jsonResponse(
  body: unknown,
  status: number,
  corsHeaders: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

export async function handleRequest(request: Request, env: Env = {}): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const cors = buildCors(request, env);

  const respondJson = (body: unknown, status = 200): Response =>
    jsonResponse(body, status, cors.headers);

  if (method === "OPTIONS") {
    if (!cors.allowed) {
      return new Response("Disallowed CORS origin", {
        status: 400,
        headers: { ...cors.headers, "Content-Type": "text/plain; charset=utf-8" },
      });
    }
    return new Response(null, {
      status: 200,
      headers: {
        ...cors.headers,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      },
    });
  }

  if (path === "/") {
    if (method !== "GET") return respondJson({ detail: "Method Not Allowed" }, 405);
    return respondJson({ name: "DeadlineDesk API", health: "/api/health", docs: "/docs" });
  }

  if (path === "/api/health") {
    if (method !== "GET") return respondJson({ detail: "Method Not Allowed" }, 405);
    const client = FireworksClient.fromEnv(env);
    return respondJson({
      status: "ok",
      model_configured: client.configured,
      model: client.model,
    });
  }

  if (path === "/api/samples") {
    if (method !== "GET") return respondJson({ detail: "Method Not Allowed" }, 405);
    return respondJson({ text: SAMPLE_NOTICES });
  }

  if (path === "/api/extract") {
    if (method !== "POST") return respondJson({ detail: "Method Not Allowed" }, 405);
    return handleExtract(request, env, respondJson);
  }

  return respondJson({ detail: "Not Found" }, 404);
}

async function handleExtract(
  request: Request,
  env: Env,
  respondJson: (body: unknown, status?: number) => Response,
): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return respondJson(
      {
        detail: [{ loc: ["body"], msg: "JSON decode error", type: "json_invalid" }],
      },
      422,
    );
  }

  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return respondJson(
      {
        detail: [
          {
            loc: ["body"],
            msg: "Input should be a valid dictionary or object to extract fields from",
            type: "model_attributes_type",
          },
        ],
      },
      422,
    );
  }

  const record = body as Record<string, unknown>;
  const errors: ValidationIssue[] = [];

  let text: string | undefined;
  if (!("text" in record)) {
    errors.push({ loc: ["body", "text"], msg: "Field required", type: "missing" });
  } else if (typeof record.text !== "string") {
    errors.push({
      loc: ["body", "text"],
      msg: "Input should be a valid string",
      type: "string_type",
    });
  } else {
    text = record.text;
    if (Array.from(text).length > 50_000) {
      errors.push({
        loc: ["body", "text"],
        msg: "String should have at most 50000 characters",
        type: "string_too_long",
      });
    } else if (!text.trim()) {
      errors.push({
        loc: ["body", "text"],
        msg: "Value error, text must contain at least one non-empty notice",
        type: "value_error",
      });
    }
  }

  let today: string | null = null;
  if (record.today !== undefined && record.today !== null) {
    if (typeof record.today !== "string") {
      errors.push({
        loc: ["body", "today"],
        msg: "Input should be a valid date",
        type: "date_type",
      });
    } else {
      const parsed = parseIsoDate(record.today);
      if (!parsed) {
        errors.push({
          loc: ["body", "today"],
          msg: "Input should be a valid date",
          type: "date_parsing",
        });
      } else {
        today = parsed.iso;
      }
    }
  }

  let mode: ExtractMode = "auto";
  if (record.mode !== undefined) {
    if (
      typeof record.mode !== "string" ||
      !["auto", "model", "offline"].includes(record.mode)
    ) {
      errors.push({
        loc: ["body", "mode"],
        msg: "Input should be 'auto', 'model' or 'offline'",
        type: "literal_error",
      });
    } else {
      mode = record.mode as ExtractMode;
    }
  }

  if (errors.length > 0) return respondJson({ detail: errors }, 422);

  const todayIso = today ?? new Date().toISOString().slice(0, 10);
  const client = FireworksClient.fromEnv(env);

  try {
    const [drafts, actualMode, modelId, warnings] = await extract(
      text as string,
      todayIso,
      mode,
      client,
    );
    const [tasks, duplicatesMerged, dedupeWarnings] = finalizeTasks(drafts, todayIso);
    warnings.push(...dedupeWarnings);
    const response: ExtractResponse = {
      mode: actualMode,
      model: modelId,
      today: todayIso,
      tasks,
      duplicates_merged: duplicatesMerged,
      warnings,
    };
    return respondJson(response, 200);
  } catch (err) {
    if (err instanceof FireworksError) {
      return respondJson({ detail: `Fireworks extraction failed: ${err.message}` }, 502);
    }
    throw err;
  }
}
