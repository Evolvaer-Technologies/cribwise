import { afterEach, expect, test, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { http, HttpResponse } from "msw";
import { server } from "../setup";
import { capacity, checkQuota, diskQuota } from "@/lib/server/import-limit";

afterEach(() => vi.unstubAllEnvs());
test("shared filesystem grants at most one final slot across concurrent callers and resets", async () => {
  const dir = await mkdtemp(join(tmpdir(), "kw-quota-"));
  try {
    for (let i = 0; i < capacity - 1; i++) expect(await diskQuota(dir, 30)).toBe(true);
    const results = await Promise.all(Array.from({ length: 8 }, () => diskQuota(dir, 30)));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await diskQuota(dir, 31)).toBe(true);
    expect(await diskQuota(dir, 32)).toBe(true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("shared Redis quota sends only aggregate counter commands and refuses excess", async () => {
  const url = "https://store.invalid";
  vi.stubEnv("KRIBWISE_IMPORT_REDIS_URL", url);
  vi.stubEnv("KRIBWISE_IMPORT_REDIS_TOKEN", "test-only");
  let count = capacity - 1;
  const requests: unknown[] = [];
  server.use(
    http.post(url, async ({ request }) => {
      requests.push(await request.json());
      return HttpResponse.json({ result: ++count });
    }),
  );
  const signal = new AbortController().signal;
  await checkQuota(signal);
  await expect(checkQuota(signal)).rejects.toMatchObject({ code: "rate_limited" });
  expect(requests).toHaveLength(2);
  for (const body of requests)
    expect(body).toEqual([
      "EVAL",
      expect.stringContaining("EXPIRE"),
      1,
      expect.stringMatching(/^kw:imports:\d+$/),
    ]);
});
test("configured store failure is closed", async () => {
  const url = "https://store.invalid";
  vi.stubEnv("KRIBWISE_IMPORT_REDIS_URL", url);
  vi.stubEnv("KRIBWISE_IMPORT_REDIS_TOKEN", "test-only");
  server.use(http.post(url, () => new HttpResponse(null, { status: 503 })));
  await expect(checkQuota(new AbortController().signal)).rejects.toMatchObject({
    code: "import_unavailable",
  });
});
