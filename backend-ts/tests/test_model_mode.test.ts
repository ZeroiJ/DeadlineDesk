import { describe, expect, it } from "vitest";
import { finalizeTasks } from "../src/deduplication";
import { extract } from "../src/extractor";
import { FireworksClient, FireworksError } from "../src/fireworks";

const TODAY = "2026-12-18";

function makeClient(
  tasksPayload: unknown[] = [],
  statusCode = 200,
  rawContent: string | null = null,
): FireworksClient {
  const handler = async (): Promise<Response> => {
    if (statusCode >= 400) {
      return new Response("upstream exploded", { status: statusCode });
    }
    const content = rawContent !== null ? rawContent : JSON.stringify({ tasks: tasksPayload });
    return new Response(
      JSON.stringify({
        choices: [{ message: { role: "assistant", content } }],
        usage: { total_tokens: 100 },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };
  return new FireworksClient({
    apiKey: "test-key",
    model: "auto",
    fetchImpl: handler,
    sleep: async () => {},
  });
}

describe("model mode", () => {
  it("extracts and validates", async () => {
    const text = "Maths assignment due 20 Dec\nPhysics record due tomorrow\nChemistry exam on 22/12/2026";
    const client = makeClient([
      {
        title: "Submit Maths assignment",
        subject: "Mathematics",
        deadline: "2026-12-20",
        deadline_text: "20 Dec",
        deadline_status: "resolved",
        source_index: 0,
        source_line: "Maths assignment due 20 Dec",
      },
      {
        title: "Submit Physics record",
        subject: "Physics",
        // Model tries to guess tomorrow -> must be forced ambiguous.
        deadline: "2026-12-19",
        deadline_text: "tomorrow",
        deadline_status: "resolved",
        ambiguity_reason: null,
        source_index: 1,
        source_line: "Physics record due tomorrow",
      },
      {
        title: "Chemistry exam",
        subject: "Chemistry",
        deadline: "2026-12-22",
        deadline_text: "22/12/2026",
        deadline_status: "resolved",
        source_index: 2,
        source_line: "Chemistry exam on 22/12/2026",
      },
    ]);
    const [drafts, mode, modelId] = await extract(text, TODAY, "model", client);
    expect(mode).toBe("fireworks-auto");
    expect(modelId).toBe("auto");
    const [tasks] = finalizeTasks(drafts, TODAY);

    const physics = tasks.find((t) => t.subject === "Physics")!;
    expect(physics.deadline_status).toBe("ambiguous");
    expect(physics.deadline).toBeNull();
    expect(physics.needs_confirmation).toBe(true);
    expect(physics.deadline_text).toBe("tomorrow");

    const maths = tasks.find((t) => t.subject === "Mathematics")!;
    expect(maths.title).toBe("Submit Maths assignment");
    expect(maths.deadline).toBe("2026-12-20");
  });

  it("drops a hallucinated excerpt", async () => {
    const text = "Maths assignment due 20 Dec";
    const client = makeClient([
      {
        title: "Submit Maths assignment",
        subject: "Mathematics",
        deadline: "2026-12-20",
        deadline_text: "20 Dec",
        deadline_status: "resolved",
        source_index: 0,
        source_line: "Maths assignment due 25 Dec", // does not match input
      },
    ]);
    await expect(extract(text, TODAY, "model", client)).rejects.toBeInstanceOf(FireworksError);
  });

  it("accepts an uncovered date format when grounded", async () => {
    // "12/22" (US order, no year) is a format the offline parser does not
    // cover; the model may resolve it only because the phrase is verbatim
    // in the source and the ISO date is valid.
    const text = "Submit assignment by 12/22";
    const client = makeClient([
      {
        title: "Submit assignment",
        subject: "Mathematics",
        deadline: "2026-12-22",
        deadline_text: "12/22",
        deadline_status: "resolved",
        source_index: 0,
        source_line: "Submit assignment by 12/22",
      },
    ]);
    const [drafts, mode, , warnings] = await extract(text, TODAY, "model", client);
    expect(mode).toBe("fireworks-auto");
    expect(drafts).toHaveLength(1);
    expect(drafts[0].deadline).toBe("2026-12-22");
    expect(drafts[0].deadline_status).toBe("resolved");
    expect(drafts[0].deadline_text).toBe("12/22");
    expect(warnings).toEqual([]);
  });

  it("drops an ungrounded date phrase", async () => {
    const text = "Bring your notebooks to class"; // no date anywhere
    const client = makeClient([
      {
        title: "Bogus dated task",
        subject: "General",
        deadline: "2026-12-21",
        deadline_text: "21 Dec", // not in source -> hallucination
        deadline_status: "resolved",
        source_index: 0,
        source_line: "Bring your notebooks to class",
      },
    ]);
    await expect(extract(text, TODAY, "model", client)).rejects.toBeInstanceOf(FireworksError);
  });

  it("gives split tasks on one line their own dates", async () => {
    const text = "Chemistry exam on 20 Dec and lab report due 22 Dec, both compulsory";
    const client = makeClient([
      {
        title: "Chemistry exam",
        subject: "Chemistry",
        deadline: "2026-12-20",
        deadline_text: "20 Dec",
        deadline_status: "resolved",
        source_index: 0,
        source_line: text,
      },
      {
        title: "Chemistry lab report",
        subject: "Chemistry",
        deadline: "2026-12-22",
        deadline_text: "22 Dec",
        deadline_status: "resolved",
        source_index: 0,
        source_line: text,
      },
    ]);
    const [drafts, mode, , warnings] = await extract(text, TODAY, "model", client);
    expect(mode).toBe("fireworks-auto");
    expect(warnings).toEqual([]);
    const byTitle = Object.fromEntries(drafts.map((d) => [d.title, d]));
    expect(byTitle["Chemistry exam"].deadline).toBe("2026-12-20");
    expect(byTitle["Chemistry lab report"].deadline).toBe("2026-12-22");
  });

  it("lets a vague task phrase beat another explicit date on the same line", async () => {
    // One line, two tasks: one dated, one vague. The model's verbatim
    // deadline_text decides per task; the vague one must stay unresolved.
    const text = "Physics record due tomorrow; Physics seminar on 20 Dec";
    const client = makeClient([
      {
        title: "Submit Physics record",
        subject: "Physics",
        deadline: null,
        deadline_text: "tomorrow",
        deadline_status: "ambiguous",
        source_index: 0,
        source_line: text,
      },
      {
        title: "Attend Physics seminar",
        subject: "Physics",
        deadline: "2026-12-20",
        deadline_text: "20 Dec",
        deadline_status: "resolved",
        source_index: 0,
        source_line: text,
      },
    ]);
    const [drafts] = await extract(text, TODAY, "model", client);
    const byTitle = Object.fromEntries(drafts.map((d) => [d.title, d]));
    expect(byTitle["Submit Physics record"].deadline_status).toBe("ambiguous");
    expect(byTitle["Submit Physics record"].deadline).toBeNull();
    expect(byTitle["Attend Physics seminar"].deadline).toBe("2026-12-20");
  });

  it("auto mode falls back to offline on API error", async () => {
    const text = "Maths assignment due 20 Dec";
    const client = makeClient([], 500);
    const [drafts, mode, modelId, warnings] = await extract(text, TODAY, "auto", client);
    expect(mode).toBe("offline-heuristic");
    expect(modelId).toBeNull();
    expect(drafts).toHaveLength(1);
    expect(warnings.some((w) => w.includes("fell back to offline"))).toBe(true);
  });

  it("auto mode falls back on invalid JSON", async () => {
    const text = "Maths assignment due 20 Dec";
    const client = makeClient([], 200, "not json at all");
    const [drafts, mode, , warnings] = await extract(text, TODAY, "auto", client);
    expect(mode).toBe("offline-heuristic");
    expect(drafts).toHaveLength(1);
    expect(warnings.some((w) => w.includes("fell back to offline"))).toBe(true);
  });

  it("strict model mode raises without key", async () => {
    const client = new FireworksClient();
    await expect(extract("Maths assignment due 20 Dec", TODAY, "model", client)).rejects.toBeInstanceOf(
      FireworksError,
    );
  });
});

describe("Fireworks client request contract", () => {
  it("sends the exact payload and parses code-fenced array content", async () => {
    let capturedUrl = "";
    let capturedInit: RequestInit | undefined;
    const client = new FireworksClient({
      apiKey: "secret-key",
      model: "auto",
      baseUrl: "https://api.fireworks.ai/inference/v1/",
      maxTokens: 16384,
      fetchImpl: async (url, init) => {
        capturedUrl = url;
        capturedInit = init;
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: [{ text: "```json\n" }, { text: '{"tasks": []}\n```' }],
                },
              },
            ],
          }),
          { status: 200 },
        );
      },
    });
    const content = await client.completeJson("sys", "user");
    expect(capturedUrl).toBe("https://api.fireworks.ai/inference/v1/chat/completions");
    expect(capturedInit?.method).toBe("POST");
    expect((capturedInit?.headers as Record<string, string>).Authorization).toBe("Bearer secret-key");
    const payload = JSON.parse(String(capturedInit?.body));
    expect(payload).toEqual({
      model: "auto",
      messages: [
        { role: "system", content: "sys" },
        { role: "user", content: "user" },
      ],
      temperature: 0,
      max_tokens: 16384,
      response_format: { type: "json_object" },
    });
    expect(content).toBe('```json\n{"tasks": []}\n```');
  });
});
