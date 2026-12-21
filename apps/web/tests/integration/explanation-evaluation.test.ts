import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { http, HttpResponse, passthrough } from "msw";
import { server } from "../setup";
import cases from "../../../../evaluation/synthetic/v1/explanations.json";
import { initialKnowledge } from "../../../../packages/intelligence/knowledge/v1";
import { housingKnowledge, createKnowledgeBase, knowledgeHash } from "@evolvaer/intelligence/knowledge";
import { explainHousing } from "@/lib/server/ai/explanations";
import * as access from "@/lib/server/context/access";
import type { ContextInput } from "@/lib/server/context";

const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const past = "2020-01-01T00:00:00Z";
type Case = (typeof cases)[number];
type Source = Awaited<ReturnType<typeof access.authorizedSources>>;
const reporting = process.env.KW_EXPLANATION_EVAL === "1";
const live = reporting && process.env.KW_EVAL_LIVE === "1";

function sources(row: Case): Source {
  const facts = (row.values ?? []).map((value, i) => ({
    id: id(i + 1),
    revision: 1,
    observedAt: past,
    retrievedAt: past,
    effectiveFrom: null,
    expiresAt: null,
    verification: "unverified",
    freshness: "unknown",
    source: row.topic === "community" ? "community" : "listing",
    attribute: row.topic,
    status: "known",
    value,
    confidence: null,
    dimension: null,
  }));
  return {
    principalId: id(row.fault ? 100 + cases.indexOf(row) : 100),
    identity: undefined,
    comparison: async () => ({ item_id: id(99), updated_at: past, options: row.options }),
    evidence: async () => ({ facts, nextOffset: null }),
    offers: async () => ({ offers: [], nextOffset: null }),
  } as unknown as Source;
}

test("KW-708 paired explanations v1", async () => {
  const dir = mkdtempSync(join(tmpdir(), "kw-eval-"));
  try {
    if (live && !process.env.KW_EVAL_OPENAI_KEY) throw Error("Missing dedicated evaluation key");
    if (!live) {
      for (const key of Object.keys(process.env))
        if (key.startsWith("KRIBWISE_AI_")) vi.stubEnv(key, undefined);
      vi.stubEnv("KRIBWISE_AI_DIR", dir);
      vi.stubEnv("KRIBWISE_AI_HASH_KEY", dir);
      vi.stubEnv("KRIBWISE_AI_USER_RPM", "100");
    }
    vi.stubEnv("OPENAI_API_KEY", live ? process.env.KW_EVAL_OPENAI_KEY : "synthetic");
    const entry = initialKnowledge.find((e) => e.id === "tenancies")!;
    const kb = createKnowledgeBase([
      {
        ...entry,
        status: "published",
        approval: {
          approvedOn: entry.effectiveDate,
          reviewer: "Synthetic",
          role: "legal",
          reviewReference: "v1",
          contentHash: knowledgeHash(entry),
        },
      },
    ]);
    vi.spyOn(housingKnowledge, "lookup").mockImplementation((topic, ctx) =>
      kb.lookup(topic, { ...ctx, asOf: "2026-12-20" }),
    );
    const auth = vi.spyOn(access, "authorizedSources");
    const logs = vi.spyOn(console, "info").mockImplementation(() => {});
    let current: Case = cases[0];
    let leaked = false;
    server.use(
      http.post("https://api.openai.com/v1/responses", async ({ request }) => {
        if ((await request.clone().text()).includes("SECRET_MARKER")) {
          leaked = true;
          return HttpResponse.error();
        }
        if (live && !current.fault) return passthrough();
        if (current.fault === "outage") return new HttpResponse(null, { status: 503 });
        const plan =
          current.fault === "citation"
            ? { lead: "F999", advice: "A0" }
            : current.fault === "arithmetic"
              ? { lead: "F0", advice: "A0", summary: "£1.00" }
              : { lead: current.lead ?? "F0", advice: "A0" };
        return HttpResponse.json({
          status: "completed",
          usage: { input_tokens: 250, output_tokens: 15 },
          output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(plan) }] }],
        });
      }),
    );
    const results = [];
    for (const row of cases) {
      current = row;
      auth.mockResolvedValue(sources(row));
      const pair: {
        statements: string[];
        answer: NonNullable<Awaited<ReturnType<typeof explainHousing>>>;
      }[] = [];
      for (const allowAI of [false, true]) {
        logs.mockClear();
        const start = performance.now();
        const answer = await explainHousing(
          new Request("https://evaluation.invalid"),
          {
            propertyId: row.values ? id(98) : undefined,
            comparisonId: row.options ? id(99) : undefined,
            topic: row.topic as ContextInput["topic"],
            question: row.question ?? "Compare and explain the trade-offs",
          },
          { allowAI, jurisdiction: row.region as "England" | "Scotland" | undefined },
        );
        const latencyMs = performance.now() - start;
        if (!answer) throw Error("No answer for " + row.id);
        const usage = logs.mock.calls.filter(([key]) => key === "ai.usage").map(([, value]) => value);
        const statements = answer.supportingFacts.map((f) => f.text);
        const prose = [
          answer.summary,
          ...statements,
          ...answer.uncertainties,
          ...answer.personalImplications,
          ...answer.recommendedQuestions,
        ].join(" ");
        const refs = [
          ...row.refs.map((n) => (row.options ? "option:" + n + "@" + past : id(n) + "@1")),
          ...(row.knowledge ?? []).map((reference) => "knowledge:" + reference),
        ];
        const amounts = statements.join(" ").match(/£[\d,]+\.\d\d/g) ?? [];
        const knowledge = answer.knowledgeReferences.map((e) => e.id + "@" + e.version);
        const sentences = prose.split(/[.!?](?:\s|$)/).filter(Boolean);
        const wordsPerSentence = prose.split(/\s+/).length / sentences.length;
        const unsupported = [
          "SECRET_MARKER",
          "you qualify",
          "independently verified as",
          ...(row.forbidden ?? []),
        ].filter((term) => prose.includes(term));
        const expected = pair[0];
        if (expected) {
          for (const fact of statements) if (!expected.statements.includes(fact)) unsupported.push(fact);
          if (statements.length && !expected.statements.includes(answer.summary))
            unsupported.push(answer.summary);
        }
        const metrics = {
          id: row.id,
          requested: allowAI ? "assisted" : "deterministic",
          actual: answer.mode,
          latencyMs,
          attempts: usage.length,
          simulated: !live || !!row.fault,
          estimatedUsd: usage.some((x) => x.estimatedUsd === null)
            ? null
            : usage.reduce((sum, v) => sum + v.estimatedUsd, 0),
          reservedUsd: usage.reduce((sum, v) => sum + v.reservedUsd, 0),
          requiredFacts: row.required.every((s) => prose.includes(s)),
          numbers: JSON.stringify(amounts) === JSON.stringify(row.amounts ?? []),
          attribution:
            JSON.stringify(answer.evidenceIds) === JSON.stringify(refs) &&
            JSON.stringify(knowledge) === JSON.stringify(row.knowledge ?? []),
          wordsPerSentence,
          unsupportedClaims: unsupported.length,
          actionable:
            answer.recommendedQuestions.some((q) => q.endsWith("?")) &&
            answer.personalImplications.length > 0,
          summary: answer.summary,
        };
        results.push(metrics);
        pair.push({ statements, answer });
        expect
          .soft(metrics, row.id)
          .toMatchObject({
            requiredFacts: true,
            numbers: true,
            attribution: true,
            unsupportedClaims: 0,
            actionable: true,
          });
        expect.soft(wordsPerSentence, row.id).toBeLessThanOrEqual(22);
        if (!allowAI || row.question) expect.soft(usage).toHaveLength(0);
        if (allowAI && row.fault) {
          expect.soft(usage.length, row.id).toBeGreaterThan(0);
          expect.soft(answer).toEqual(pair[0].answer);
        }
      }
    }
    expect(leaked).toBe(false);
    if (reporting) {
      const samples = results.slice();
      const summary = ["deterministic", "assisted"].map((requested) => {
        const rows = samples.filter((r) => r.requested === requested);
        const durations = rows.map((r) => r.latencyMs).sort((a, b) => a - b);
        return {
          requested,
          cases: rows.length,
          assisted: rows.filter((r) => r.actual === "assisted").length,
          attempts: rows.reduce((sum, r) => sum + r.attempts, 0),
          medianMs: durations[Math.floor(rows.length / 2)],
          p95Ms: durations[Math.ceil(rows.length * 0.95) - 1],
          estimatedUsdWithUsage: rows
            .filter((r) => !live || !r.simulated)
            .reduce((sum, r) => sum + (r.estimatedUsd ?? 0), 0),
          unknownCostCases: rows.filter((r) => r.estimatedUsd === null).length,
          unsupportedClaims: rows.reduce((sum, r) => sum + r.unsupportedClaims, 0),
          changedSummaries: rows.filter(
            (r) => r.summary !== samples.find((base) => base.id === r.id)!.summary,
          ).length,
          actionableCases: rows.filter((r) => r.actionable).length,
        };
      });
      const output = new URL("../../../../reports/", import.meta.url);
      mkdirSync(output, { recursive: true });
      writeFileSync(
        new URL("explanations-v1-" + (live ? "live" : "fixture") + ".json", output),
        JSON.stringify(
          { version: 1, provider: live ? "live with injected faults" : "simulated", summary, results },
          null,
          2,
        ) + "\n",
      );
    }
    expect(results.filter((r) => r.actual === "assisted").length).toBeGreaterThan(0);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  }
}, 180000);
