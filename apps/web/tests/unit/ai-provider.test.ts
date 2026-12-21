import { afterEach, describe, expect, it, vi } from "vitest";
import { aiConfig } from "@/lib/server/ai/config";
import { createAIProvider, type AIStreamEvent } from "@/lib/server/ai/provider";

const job = {
  operation: "fixture",
  instructions: "Return the required structure.",
  input: "fixture",
  schema: { type: "object" },
};

describe("provider-independent structured AI interface", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("streams preview deltas and validates the completed structured response", async () => {
    const value = { topic: "weekly", weeklyLimit: null };
    const text = JSON.stringify(value);
    const result = {
      status: "completed",
      output: [{ type: "message", content: [{ type: "output_text", text }] }],
      usage: { input_tokens: 10, output_tokens: 5 },
    };
    const frames = [
      { type: "response.output_text.delta", delta: text.slice(0, 12) },
      { type: "response.output_text.delta", delta: text.slice(12) },
      { type: "response.completed", response: result },
    ].map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
    const encoder = new TextEncoder();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(frames.slice(0, 35)));
          controller.enqueue(encoder.encode(frames.slice(35)));
          controller.close();
        },
      }),
      { headers: { "content-type": "text/event-stream" } },
    )));

    const provider = createAIProvider("openai", "test-key");
    const events: AIStreamEvent[] = [];
    for await (const event of provider.stream(job, aiConfig(), new AbortController().signal))
      events.push(event);

    expect(events.filter((event) => event.type === "delta").map((event) => event.text).join(""))
      .toBe(text);
    expect(events.at(-1)).toEqual({
      type: "complete",
      value,
      usage: { input: 10, output: 5 },
    });
    expect(fetch).toHaveBeenCalledWith(
      "https://api.openai.com/v1/responses",
      expect.objectContaining({ body: expect.stringContaining('"stream":true') }),
    );
  });

  it("fails closed for unconfigured providers instead of silently switching providers", () => {
    expect(() => createAIProvider("unknown", "test-key")).toThrow(
      "Configured AI provider is unavailable",
    );
  });
});
