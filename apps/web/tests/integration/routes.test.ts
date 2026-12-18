import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "../setup";
import { html, url } from "../fixtures";
import { POST as extract } from "@/app/api/extract/route";
import { POST as question } from "@/app/api/comparison-question/route";
import { GET } from "@/app/api/public/comparisons/[publicId]/route";
import { fetchListingHtml } from "@/lib/server/safe-listing-fetch";

vi.mock("@/lib/server/import-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/import-limit")>()),
  checkQuota: vi.fn(),
}));
vi.mock("@/lib/server/safe-listing-fetch", () => ({ fetchListingHtml: vi.fn() }));
const post = (body: string, headers = {}) =>
  new Request("http://localhost/api/test", {
    method: "POST",
    body,
    headers: { "content-type": "application/json", ...headers },
  });
const listing = () => extract(post(JSON.stringify({ url })));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/extract", () => {
  test("parses controlled HTML without DNS", async () => {
    vi.mocked(fetchListingHtml).mockResolvedValueOnce({ html, sourceUrl: url });
    const response = await listing();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      sourceUrl: url,
      fields: { weeklyRent: 142, bills: "included" },
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
  test.each(["{", "{}", '{"url":false}'])("rejects invalid input %#", async (body) => {
    vi.mocked(fetchListingHtml).mockClear();
    expect((await extract(post(body))).status).toBe(400);
    expect(fetchListingHtml).not.toHaveBeenCalled();
  });
  test("provider exceptions never disclose upstream context", async () => {
    vi.mocked(fetchListingHtml).mockRejectedValueOnce(Error("internal secret query parameter"));
    const result = await listing();
    expect(result.status).toBe(502);
    const body = await result.json();
    expect(body.code).toBe("provider_unavailable");
    expect(body.error).not.toContain("secret");
  });
  test("streamed bytes, including multi-byte characters, are capped without content-length", async () => {
    const encoder = new TextEncoder();
    let cancelled = false;
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode("a".repeat(1999)));
        controller.enqueue(encoder.encode("£"));
      },
      cancel() {
        cancelled = true;
      },
    });
    const req = new Request("http://localhost", {
      method: "POST",
      body: stream,
      headers: { "content-type": "application/json" },
      duplex: "half",
    } as RequestInit);
    expect((await extract(req)).status).toBe(413);
    expect(cancelled).toBe(true);
  });
  test.each([
    ['{"url":"file:///room"}', "invalid_url"],
    ['{"url":"https://localhost/"}', "unsupported_destination"],
    ['{"url":"https://fixture.example/","extra":1}', "invalid_request"],
    ['{"url":""}', "invalid_url"],
  ])("reject invalid schema or URL %#", async (body, code) => {
    expect(await (await extract(post(body))).json()).toMatchObject({ code });
  });
  test.each([
    ["<title>App</title><script>render()</script>", 422, "missing_information"],
    ["<title>Access denied</title>", 502, "provider_unavailable"],
    ["<main>£140 pw or £180 pw</main>", 422, "ambiguous_extraction"],
  ] as const)("unreadable content %#", async (html, status, code) => {
    vi.mocked(fetchListingHtml).mockResolvedValueOnce({ html, sourceUrl: url });
    const response = await listing();
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ code });
  });
});

describe("POST /api/comparison-question", () => {
  const auth = "https://auth.invalid/auth/v1/user";
  const provider = "https://api.openai.com/v1/responses";
  const ask = (body = '{"question":"Compare these"}', extra = {}) =>
    question(post(body, { authorization: "Bearer fixture", ...extra }));
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://auth.invalid");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "fixture");
    const dir = mkdtempSync(join(tmpdir(), "kw-ai-"));
    for (const name of Object.keys(process.env))
      if (name.startsWith("KRIBWISE_AI_")) vi.stubEnv(name, undefined);
    vi.stubEnv("KRIBWISE_AI_DIR", dir);
    vi.stubEnv("OPENAI_API_KEY", "fixture");
    server.use(
      http.get(auth, () => HttpResponse.json({ id: "user-" + expect.getState().currentTestName })),
    );
    return () => rmSync(dir, { recursive: true, force: true });
  });
  test("disabled without key", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    expect((await ask()).status).toBe(503);
  });
  test("requires a verified bearer", async () => {
    expect((await question(post("{}"))).status).toBe(401);
    server.use(http.get(auth, () => HttpResponse.json({ message: "invalid" }, { status: 401 })));
    expect((await ask()).status).toBe(401);
  });
  test.each(["{", "{}", '{"question":"  "}', JSON.stringify({ question: "x".repeat(301) })])(
    "invalid question %#",
    async (body) => {
      expect((await ask(body)).status).toBe(400);
    },
  );
  test("declared body size", async () => {
    expect((await ask(undefined, { "content-length": "4097" })).status).toBe(413);
  });
  test.each(["weekly", "unsupported", "invented"])("structured output %s", async (topic) => {
    const output = { topic, weeklyLimit: topic === "weekly" ? 145 : null };
    let payload: unknown;
    server.use(
      http.post(provider, async ({ request }) => {
        payload = await request.json();
        return HttpResponse.json({
          status: "completed",
          output: [
            { type: "message", content: [{ type: "output_text", text: JSON.stringify(output) }] },
          ],
        });
      }),
    );
    const result = await ask();
    expect(payload).toMatchObject({ store: false, input: "Compare these" });
    expect(JSON.stringify(payload)).not.toContain('"private"');
    expect(result.status).toBe(topic === "invented" ? 502 : 200);
    if (result.ok) expect(await result.json()).toEqual(output);
  });
  test("the ninth question for one account in a minute is throttled", async () => {
    let calls = 0;
    server.use(
      http.post(provider, () => {
        calls++;
        return new HttpResponse(null, { status: 503 });
      }),
    );
    for (let i = 0; i < 8; i++) expect((await ask()).status).toBe(502);
    expect((await ask()).status).toBe(429);
    expect(calls).toBe(8);
  });
  test("upstream failure", async () => {
    server.use(http.post(provider, () => new HttpResponse(null, { status: 503 })));
    expect((await ask()).status).toBe(502);
  });
  test("aborted model request", async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    server.use(
      http.post(provider, () => {
        controller.abort();
        return HttpResponse.error();
      }),
    );
    expect((await ask()).status).toBe(502);
    expect(timeout).toHaveBeenCalledWith(12000);
  });
});

describe("GET /api/public/comparisons/[publicId]", () => {
  const get = (publicId: string) =>
    GET(new Request("http://localhost"), { params: Promise.resolve({ publicId }) });
  test("returns public sample", async () => {
    const result = await get("demo");
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toContain("max-age=60");
    expect(await result.json()).toMatchObject({ publicId: "demo" });
  });
  test("private fixture is absent", async () => expect((await get("fixture")).status).toBe(404));
});
