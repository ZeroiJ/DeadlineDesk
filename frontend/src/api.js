export const API_BASE = (
  import.meta.env.VITE_API_BASE_URL || "https://deadlinedesk-api-ts.zeroij.workers.dev"
).replace(/\/+$/, "");

async function request(path, { timeoutMs = 60000, ...options } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...options, signal: controller.signal });
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error("The API took too long to respond. It may be waking up — try again.");
    }
    throw new Error("Can't reach the DeadlineDesk API. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    let detail = "";
    try {
      const body = await res.json();
      if (typeof body.detail === "string") detail = body.detail;
      else if (Array.isArray(body.detail)) detail = body.detail.map((d) => d.msg || "").join("; ");
    } catch {
      // non-JSON error body
    }
    throw new Error(detail ? `API error ${res.status}: ${detail}` : `API error ${res.status}`);
  }
  return res.json();
}

export function getHealth() {
  return request("/api/health", { timeoutMs: 20000 });
}

export function getSamples() {
  return request("/api/samples", { timeoutMs: 30000 });
}

export function extractNotices(text, today) {
  return request("/api/extract", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, today, mode: "auto" }),
    timeoutMs: 90000,
  });
}
