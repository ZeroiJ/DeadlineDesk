import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { handleRequest } from "../src/app";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../");
const DATES = ["2026-12-14", "2026-12-18", "2026-12-19", "2027-01-01"];
const FIXTURE = JSON.parse(
  readFileSync(resolve(ROOT, "backend-ts/tests/parity_expected.json"), "utf-8"),
) as Record<string, unknown>;

function loadPythonReference(): Record<string, unknown> {
  const script = resolve(ROOT, "backend-ts/scripts/parity_reference.py");
  const candidates = [process.env.PYTHON, resolve(ROOT, ".venv/bin/python"), "python3"].filter(
    (value): value is string => Boolean(value),
  );
  for (const python of candidates) {
    const result = spawnSync(python, [script, ...DATES], { cwd: ROOT, encoding: "utf-8" });
    if (result.status === 0) {
      return JSON.parse(result.stdout) as Record<string, unknown>;
    }
  }
  // Fallback for environments without Python deps: fixture generated from
  // the Python reference via scripts/parity_reference.py.
  return FIXTURE;
}

const reference = loadPythonReference();
const sampleText = readFileSync(resolve(ROOT, "samples/notices.txt"), "utf-8");

describe("offline parity with Python reference on samples/notices.txt", () => {
  it.each(DATES)("matches for today=%s", async (today) => {
    const request = new Request("http://localhost/api/extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: sampleText, today, mode: "offline" }),
    });
    const response = await handleRequest(request, {});
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual(reference[today]);
  });
});
