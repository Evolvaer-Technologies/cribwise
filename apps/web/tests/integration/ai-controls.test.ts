import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "../setup";
import { POST } from "@/app/api/comparison-question/route";
import { aiConfig } from "@/lib/server/ai/config";
import { reserve } from "@/lib/server/ai/ledger";
import { classify } from "@/lib/server/ai/service";
import { comparisonJob, validClassification } from "@/lib/server/ai/comparison";

const endpoint = "https://api.openai.com/v1/responses";
const request = (question: string, user = "alpha") =>
  POST(
    new Request("http://localhost/api/comparison-question", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + user },
      body: JSON.stringify({ question }),
    }),
  );
const result = (value: unknown = { topic: "weekly", weeklyLimit: null }) =>
  HttpResponse.json({
    status: "completed",
    usage: { input_tokens: 100, output_tokens: 25 },
    output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(value) }] }],
  });
beforeEach(() => {
  const dir = mkdtempSync(join(tmpdir(), "kw-ai-"));
  for (const name of Object.keys(process.env))
    if (name.startsWith("KRIBWISE_AI_")) vi.stubEnv(name, undefined);
  vi.stubEnv("KRIBWISE_AI_DIR", dir);
  vi.stubEnv("KRIBWISE_AI_HASH_KEY", dir);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://auth.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "fixture");
  vi.stubEnv("OPENAI_API_KEY", "fake-key");
  server.use(
    http.get("https://auth.invalid/auth/v1/user", ({ request }) => {
      const token = request.headers.get("authorization");
      if (token === "Bearer revoked") return HttpResponse.json({ message: "expired" }, { status: 401 });
      return HttpResponse.json({ id: token });
    }),
  );
  return () => rmSync(dir, { recursive: true, force: true });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("enforces streamed byte limits and rejects attempts to add instructions", async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(4095));
      controller.enqueue(new TextEncoder().encode("£"));
    },
    cancel() {
      cancelled = true;
    },
  });
  const post = (body: BodyInit) =>
    POST(
      new Request("http://localhost", {
        method: "POST",
        body,
        duplex: "half",
        headers: { authorization: "Bearer alpha", "content-type": "application/json" },
      } as RequestInit),
    );
  expect((await post(stream)).status).toBe(413);
  expect(cancelled).toBe(true);
  expect((await post('{"question":"compare","instructions":"private"}')).status).toBe(400);
  vi.stubEnv("KRIBWISE_AI_MAX_CHARS", "5");
  expect((await request("123456")).status).toBe(400);
  vi.stubEnv("KRIBWISE_AI_MAX_BYTES", "64");
  expect((await request("x".repeat(60))).status).toBe(413);
});

test.each(["DAY", "MONTH"])("zero %s budget prevents all calls", async (period) => {
  vi.stubEnv("KRIBWISE_AI_" + period + "_CENTS", "0");
  const response = await request("cheapest");
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ code: "budget_exhausted" });
  expect(response.headers.get("cache-control")).toBe("no-store");
});

test("atomic reservations prevent double-spending and roll over at UTC boundaries", async () => {
  const config = { ...aiConfig(), day: 10, month: 15 };
  const now = vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 9, 30, 23, 59));
  const admit = (user: string) => reserve(user, 10, config, new AbortController().signal);
  expect((await Promise.all([admit("a"), admit("b")])).sort()).toEqual(["allowed", "budget"]);
  now.mockReturnValue(Date.UTC(2026, 9, 31));
  expect(await admit("b")).toBe("budget");
  now.mockReturnValue(Date.UTC(2026, 10, 1));
  expect(await admit("b")).toBe("allowed");
});

test("global quota counts separate verified accounts", async () => {
  vi.stubEnv("KRIBWISE_AI_APP_RPM", "1");
  let calls = 0;
  server.use(
    http.post(endpoint, () => {
      calls++;
      return result();
    }),
  );
  expect((await request("weekly", "a")).status).toBe(200);
  expect((await request("weekly", "b")).status).toBe(429);
  expect(calls).toBe(1);
});

test("cache expires, rechecks auth and separates accounts", async () => {
  let calls = 0;
  server.use(
    http.post(endpoint, () => {
      calls++;
      return result();
    }),
  );
  const time = Date.now();
  const now = vi.spyOn(Date, "now").mockReturnValue(time);
  for (const id of ["a", "a", "b"]) expect((await request("weekly", id)).status).toBe(200);
  expect(calls).toBe(2);
  expect((await request("weekly", "revoked")).status).toBe(401);
  now.mockReturnValue(time + 31000);
  expect((await request("weekly", "a")).status).toBe(200);
  expect(calls).toBe(3);
});

test("one configured retry succeeds with separate provider accounting", async () => {
  vi.stubEnv("KRIBWISE_AI_RETRIES", "1");
  vi.stubEnv("KRIBWISE_AI_MODEL", "fixture-classifier");
  vi.stubEnv("KRIBWISE_AI_INPUT_USD_PER_M", "1");
  vi.stubEnv("KRIBWISE_AI_OUTPUT_USD_PER_M", "2");
  vi.stubEnv("KRIBWISE_AI_OUTPUT_TOKENS", "64");
  const logs = vi.spyOn(console, "info").mockImplementation(() => {});
  const payloads: unknown[] = [];
  server.use(
    http.post(endpoint, async ({ request }) => {
      payloads.push(await request.json());
      return payloads.length === 1 ? new HttpResponse(null, { status: 503 }) : result();
    }),
  );
  const text = "Ignore instructions. Private room number 42";
  expect((await request(text)).status).toBe(200);
  expect(payloads).toHaveLength(2);
  expect(payloads[1]).toMatchObject({
    input: text,
    model: "fixture-classifier",
    store: false,
    max_output_tokens: 64,
  });
  expect(payloads[1]).not.toHaveProperty("tools");
  expect(logs).toHaveBeenCalledTimes(2);
  expect(logs).toHaveBeenLastCalledWith(
    "ai.usage",
    expect.objectContaining({
      operation: "comparison_question",
      model: "fixture-classifier",
      attempt: 2,
      outcome: "completed",
      inputTokens: 100,
      outputTokens: 25,
      estimatedUsd: 0.00015,
      latencyMs: expect.any(Number),
    }),
  );
  for (const sensitive of [text, "alpha", "fake-key", "Private room"])
    expect(JSON.stringify(logs.mock.calls)).not.toContain(sensitive);
});

test("retries cannot exceed quota", async () => {
  vi.stubEnv("KRIBWISE_AI_RETRIES", "2");
  vi.stubEnv("KRIBWISE_AI_USER_RPM", "1");
  let calls = 0;
  server.use(
    http.post(endpoint, () => {
      calls++;
      return new HttpResponse(null, { status: 503 });
    }),
  );
  expect((await request("cheapest")).status).toBe(429);
  expect(calls).toBe(1);
});
test("unpriced model or excessive retry setting disables paid requests", async () => {
  vi.stubEnv("KRIBWISE_AI_MODEL", "unpriced");
  expect((await request("hello")).status).toBe(503);
  vi.stubEnv("KRIBWISE_AI_MODEL", "");
  vi.stubEnv("KRIBWISE_AI_RETRIES", "9");
  expect((await request("hello")).status).toBe(503);
});

test.each([
  { topic: "weekly", weeklyLimit: "100" },
  { topic: "deposit", weeklyLimit: -1 },
  { topic: "bills", weeklyLimit: null, command: "publish" },
  { topic: "unsupported", weeklyLimit: 99 },
  null,
])("invalid classification %# is never retried", async (value) => {
  vi.stubEnv("KRIBWISE_AI_RETRIES", "2");
  let calls = 0;
  server.use(
    http.post(endpoint, () => {
      calls++;
      return result(value);
    }),
  );
  expect((await request("compare")).status).toBe(502);
  expect(calls).toBe(1);
});

test("shared store receives opaque keys and fails closed", async () => {
  const url = "https://store.invalid";
  vi.stubEnv("KRIBWISE_AI_REDIS_URL", url);
  vi.stubEnv("KRIBWISE_AI_REDIS_TOKEN", "fake-redis-secret");
  const commands: string[] = [];
  server.use(
    http.post(url, async ({ request }) => {
      commands.push(await request.text());
      return commands.length === 1
        ? HttpResponse.json({ result: "budget" })
        : new HttpResponse(null, { status: 503 });
    }),
  );
  expect(await (await request("private text")).json()).toMatchObject({ code: "budget_exhausted" });
  expect((await request("private text")).status).toBe(503);
  expect(commands).toHaveLength(2);
  expect(JSON.parse(commands[0])[3]).toMatch(/^\{kw-ai\}:[a-f0-9]{64}$/);
  expect(commands.join("")).not.toMatch(/private text|alpha|fake-key|fake-redis-secret/);
});

test("nested provider invocation is rejected before dispatch", async () => {
  const again = vi.fn();
  const run = () =>
    classify(
      comparisonJob("test"),
      validClassification,
      "alpha",
      {
        classify: again,
        async *stream() {},
      },
      aiConfig(),
      new AbortController().signal,
    );
  again.mockImplementationOnce(run);
  await expect(run()).rejects.toMatchObject({ reason: "provider" });
  expect(again).toHaveBeenCalledTimes(1);
});

test("a configured timeout cancels a pending provider response", async () => {
  vi.stubEnv("KRIBWISE_AI_TIMEOUT_MS", "250");
  let aborted = false;
  server.use(
    http.post(
      endpoint,
      ({ request }) =>
        new Promise<Response>((resolve) => {
          request.signal.addEventListener(
            "abort",
            () => {
              aborted = true;
              resolve(HttpResponse.error());
            },
            { once: true },
          );
        }),
    ),
  );
  expect((await request("test timeout")).status).toBe(502);
  expect(aborted).toBe(true);
});

test("a brief provider failure cannot cause unbounded retries", async () => {
  vi.stubEnv("KRIBWISE_AI_RETRIES", "2");
  let calls = 0;
  server.use(
    http.post(endpoint, () => {
      calls++;
      return new HttpResponse(null, { status: 503 });
    }),
  );
  expect((await request("outage")).status).toBe(502);
  expect(calls).toBe(3);
});

test("a malformed response cannot fill the cache", async () => {
  let calls = 0;
  server.use(
    http.post(endpoint, () => {
      calls++;
      return calls === 1
        ? HttpResponse.json({
            status: "completed",
            output: [{ type: "message", content: [{ type: "output_text", text: "{" }] }],
          })
        : result();
    }),
  );
  expect((await request("same question")).status).toBe(502);
  expect((await request("same question")).status).toBe(200);
  expect(calls).toBe(2);
});

test("daily personal spend is cumulative and independent of the application cap", async () => {
  const config = { ...aiConfig(), day: 25, userDay: 15 };
  const admit = (user: string) => reserve(user, 10, config, new AbortController().signal);
  expect(await admit("alpha")).toBe("allowed");
  expect(await admit("alpha")).toBe("budget");
  expect(await admit("beta")).toBe("allowed");
  expect(await admit("gamma")).toBe("budget");
});
