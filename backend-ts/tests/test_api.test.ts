import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { handleRequest } from "../src/app";
import { SAMPLE_NOTICES } from "../src/samples";
import type { Env } from "../src/types";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../");

async function readJson(response: Response): Promise<any> {
  return response.json();
}

async function call(
  method: string,
  path: string,
  body?: unknown,
  env: Env = {},
  headers: Record<string, string> = {},
): Promise<Response> {
  const init: RequestInit = { method, headers: { ...headers } };
  if (body !== undefined) {
    init.body = typeof body === "string" ? body : JSON.stringify(body);
    if (!("Content-Type" in headers) && !("content-type" in headers)) {
      (init.headers as Record<string, string>)["Content-Type"] = "application/json";
    }
  }
  return handleRequest(new Request(`http://localhost${path}`, init), env);
}

it("health", async () => {
  const r = await call("GET", "/api/health");
  expect(r.status).toBe(200);
  const body = await readJson(r);
  expect(body.status).toBe("ok");
  expect(body.model === "auto" || typeof body.model === "string").toBe(true);
  expect(typeof body.model_configured).toBe("boolean");
});

it("samples endpoint returns demo text", async () => {
  const r = await call("GET", "/api/samples");
  expect(r.status).toBe(200);
  const body = await readJson(r);
  expect(body.text).toContain("Maths assignment");
});

it("samples.ts matches samples/notices.txt byte-for-byte", () => {
  const reference = readFileSync(resolve(ROOT, "samples/notices.txt"), "utf-8");
  expect(SAMPLE_NOTICES).toBe(reference);
});

it("extracts offline on samples", async () => {
  const text = readFileSync(resolve(ROOT, "samples/notices.txt"), "utf-8");
  const r = await call("POST", "/api/extract", { text, today: "2026-12-18", mode: "offline" });
  expect(r.status).toBe(200);
  const body = await readJson(r);
  expect(body.mode).toBe("offline-heuristic");
  expect(body.model).toBeNull();
  expect(body.today).toBe("2026-12-18");
  expect(body.duplicates_merged).toBeGreaterThanOrEqual(2);

  const tasks = body.tasks;
  for (const t of tasks) {
    for (const key of ["id", "title", "subject", "deadline_status", "source_line", "source_index"]) {
      expect(Object.keys(t)).toContain(key);
    }
  }

  // Ambiguous relative dates must never be resolved.
  for (const t of tasks) {
    const line = t.source_line.toLowerCase();
    if (["tomorrow", "kaal", "next week", "asap", "asap", "day after tomorrow"].some((w) => line.includes(w))) {
      expect(t.deadline_status).toBe("ambiguous");
      expect(t.deadline).toBeNull();
      expect(t.needs_confirmation).toBe(true);
    }
  }

  // Resolved tasks are sorted by deadline ascending and come first.
  const resolved = tasks.filter((t: { deadline_status: string }) => t.deadline_status === "resolved");
  const deadlines = resolved.map((t: { deadline: string }) => t.deadline);
  expect(deadlines).toEqual([...deadlines].sort());
  expect(tasks.slice(0, resolved.length)).toEqual(resolved);
});

it("auto without key uses offline", async () => {
  const r = await call("POST", "/api/extract", {
    text: "Maths assignment due 20 Dec",
    today: "2026-12-18",
  });
  expect(r.status).toBe(200);
  const body = await readJson(r);
  expect(body.mode).toBe("offline-heuristic");
  expect(body.warnings.some((w: string) => w.includes("FIREWORKS_API_KEY"))).toBe(true);
});

it("strict model without key returns 502", async () => {
  const r = await call("POST", "/api/extract", {
    text: "Maths assignment due 20 Dec",
    today: "2026-12-18",
    mode: "model",
  });
  expect(r.status).toBe(502);
  const body = await readJson(r);
  expect(body.detail).toContain("FIREWORKS_API_KEY");
});

describe("validation errors return 422", () => {
  it.each([
    { text: "" },
    { text: "   \n  " },
    { text: "x".repeat(50_001) },
    { today: "not-a-date", text: "valid" },
    { text: "valid", mode: "bogus" },
    {},
  ])("%o", async (payload) => {
    const r = await call("POST", "/api/extract", payload);
    expect(r.status).toBe(422);
    const body = await readJson(r);
    expect(Array.isArray(body.detail) || typeof body.detail === "string").toBe(true);
  });
});

it("malformed JSON returns 422", async () => {
  const r = await call("POST", "/api/extract", "{not json");
  expect(r.status).toBe(422);
  const body = await readJson(r);
  expect(Array.isArray(body.detail)).toBe(true);
});

it("default today is server date", async () => {
  const r = await call("POST", "/api/extract", {
    text: "Maths assignment due 20 Dec",
    mode: "offline",
  });
  expect(r.status).toBe(200);
  const body = await readJson(r);
  expect(body.today).toHaveLength(10);
});

it("handles CORS preflight and configured origins", async () => {
  const r = await call(
    "OPTIONS",
    "/api/extract",
    undefined,
    { FRONTEND_ORIGINS: "*" },
    {
      Origin: "https://example.com",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type",
    },
  );
  expect(r.status).toBe(200);
  expect(r.headers.get("Access-Control-Allow-Origin")).toBe("*");
  expect(r.headers.get("Access-Control-Allow-Methods")).toContain("POST");
  expect(r.headers.get("Access-Control-Allow-Headers")).toContain("Content-Type");

  const specific = await call(
    "GET",
    "/api/health",
    undefined,
    { FRONTEND_ORIGINS: "https://app.example.com" },
    { Origin: "https://app.example.com" },
  );
  expect(specific.headers.get("Access-Control-Allow-Origin")).toBe("https://app.example.com");
});

it("root and health expose configured model", async () => {
  const root = await call("GET", "/");
  expect(await readJson(root)).toEqual({
    name: "DeadlineDesk API",
    health: "/api/health",
    docs: "/docs",
  });
  const health = await call("GET", "/api/health", undefined, {
    FIREWORKS_API_KEY: "test-key",
    FIREWORKS_MODEL: "custom-model",
  });
  const body = await readJson(health);
  expect(body).toEqual({ status: "ok", model_configured: true, model: "custom-model" });
});
