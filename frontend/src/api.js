export const API_BASE = (import.meta.env.VITE_API_BASE_URL || "https://deadlinedesk-api-ts.zeroij.workers.dev").replace(/\/+$/, "");

async function readJson(response) {
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  return { data, text };
}

function messageFrom(response, data, text) {
  if (data && typeof data.detail === "string") return data.detail;
  if (data && Array.isArray(data.detail)) {
    const parts = data.detail.map((item) => item.msg || item.message).filter(Boolean);
    if (parts.length) return parts.join("; ");
  }
  if (data && typeof data.message === "string") return data.message;
  if (text && text.trim()) return text.trim().slice(0, 200);
  return `Request failed (${response.status})`;
}

async function request(path, options = {}, timeoutMs = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(options.headers || {}),
      },
    });
    const { data, text } = await readJson(response);
    if (!response.ok) {
      const error = new Error(messageFrom(response, data, text));
      error.status = response.status;
      throw error;
    }
    return data;
  } catch (error) {
    if (error.name === "AbortError") {
      const timeoutError = new Error("The API took too long to respond.");
      timeoutError.code = "TIMEOUT";
      throw timeoutError;
    }
    if (error instanceof TypeError) {
      const networkError = new Error("Could not reach the API.");
      networkError.code = "NETWORK";
      throw networkError;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export function getHealth() {
  return request("/api/health", { method: "GET" }, 10000);
}

export function getSamples() {
  return request("/api/samples", { method: "GET" }, 10000);
}

export function extractDeadlines(text, today) {
  const body = { text, mode: "auto" };
  if (today) body.today = today;
  return request(
    "/api/extract",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    60000
  );
}
