import { afterEach, expect, it, vi } from "vitest";
import { observe } from "@/lib/server/operations";
import { includedInRollout } from "@/lib/server/external/rollout";
import { GET } from "@/app/api/staging/revision/route";
import { onRequestError } from "../../instrumentation";
import { GET as healthGET } from "@/app/api/health/route";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it("drops arbitrary dimensions and records missing costs separately from zero", async () => {
  const sink = vi.spyOn(console, "error").mockImplementation(() => {});
  observe("private@example.org" as "api", 500);
  observe("ai", 502, 15.4, 1234, NaN);
  await onRequestError();
  expect(sink).toHaveBeenCalledTimes(2);
  const lines = sink.mock.calls.map(([line]) => JSON.parse(line));
  expect(lines[0]).toEqual({ event: "kw.operation.v1", service: "ai", time: expect.any(Number),
    latencyMs: 15, status: 502, reservedNanoUsd: 1234, estimatedNanoUsd: null });
  expect(lines[1].service).toBe("framework");
  expect(JSON.stringify(lines)).not.toContain("private");
  sink.mockImplementation(() => { throw Error("offline"); });
  expect(() => observe("framework", 500)).not.toThrow();
});

it("rolls back stable cohorts without changing the default", () => {
  const keys = Array.from({ length: 100 }, (_, i) => "fixture-" + i);
  const members = (percent: string) => keys.filter(key => includedInRollout(key, percent));
  expect(members("")).toEqual(keys);
  expect(members("0")).toEqual([]);
  expect(members("101")).toEqual([]);
  expect(members("100")).toEqual(keys);
  const canary = members("10");
  expect(canary.length).toBeGreaterThan(0);
  expect(canary.length).toBeLessThan(keys.length);
  expect(members("50")).toEqual(expect.arrayContaining(canary));
  expect(members("10")).toEqual(canary);
});

it("revision verification is only available in staging", () => {
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "a".repeat(40));
  vi.stubEnv("KRIBWISE_ENV", "production");
  expect(GET().status).toBe(404);
  vi.stubEnv("KRIBWISE_ENV", "staging");
  expect(GET().headers.get("x-kribwise-revision")).toBe("a".repeat(40));
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "bad");
  expect(GET().status).toBe(404);
});

it("health endpoint is bounded and exposes only deployment identity", async () => {
  vi.stubEnv("KRIBWISE_ENV","staging");
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA","b".repeat(40));
  const response=await healthGET();
  const body=await response.json();
  expect(response.status).toBe(200);
  expect(body).toEqual({status:"ok",environment:"staging",revision:"b".repeat(40)});
  expect(JSON.stringify(body)).not.toContain("SUPABASE");
});
