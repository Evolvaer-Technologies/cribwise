import { expect, it } from "vitest";
import { boundedJson, boundedProviderJson } from "@/lib/server/ai/input";

it("limits streamed bytes even when the upstream underreports length", async () => {
  for (const headers of [undefined, { "content-length": "1" }]) {
    const response = new Response('"éé"', { headers });
    await expect(boundedProviderJson(response, 5, new AbortController().signal))
      .rejects.toMatchObject({ status: 413 });
  }
});

it("cancels a stalled provider body when the deadline passes", async () => {
  const controller = new AbortController();
  let cancelled = false;
  const response = new Response(new ReadableStream({ cancel() { cancelled = true; } }));
  const pending = boundedProviderJson(response, 100, controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(cancelled).toBe(true);
});

it("tolerates missing upstream JSON headers only for provider responses", async () => {
  const signal = new AbortController().signal;
  await expect(boundedProviderJson(new Response("{}"), 2, signal)).resolves.toEqual({});
  await expect(boundedJson(new Response("{}"), 2, signal)).rejects.toMatchObject({ status: 400 });
});
