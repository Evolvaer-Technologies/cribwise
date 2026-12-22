import { observe } from "../operations";
import "server-only";
import { createHmac } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { reserve } from "./ledger";
import type { AIConfig } from "./config";
import { TemporaryFailure, type AIProvider, type ClassificationJob, type Usage } from "./provider";

const inAI = new AsyncLocalStorage<boolean>();
const cache = new Map<string, { until: number; value: unknown }>();
export class Unavailable extends Error {
  constructor(readonly reason: "rate" | "budget" | "store" | "provider") {
    super(reason);
  }
}

export async function classify<T>(
  job: ClassificationJob,
  validate: (value: unknown) => T | null,
  userId: string,
  provider: AIProvider,
  config: AIConfig,
  signal: AbortSignal,
): Promise<T> {
  if (inAI.getStore()) throw new Unavailable("provider");
  return inAI.run(true, async () => {
    const secret = process.env.KRIBWISE_AI_HASH_KEY || process.env.OPENAI_API_KEY;
    if (!secret) throw new Unavailable("store");
    const digest = (data: string) => createHmac("sha256", secret).update(data).digest("hex");
    const user = digest("user:" + userId);
    const key = digest(JSON.stringify([user, config, job]));
    const cached = cache.get(key);
    if (cached && cached.until > Date.now()) {
      const result = validate(cached.value);
      if (result !== null) return result;
    }

    // Conservative pre-charge based on UTF-8 bytes, framing allowance and maximum output.
    const reserved =
      (Buffer.byteLength(JSON.stringify(job)) + 512) * config.inputPrice +
      config.output * config.outputPrice;
    for (let attempt = 0; attempt <= config.retries; attempt++) {
      signal.throwIfAborted();
      const decision = await reserve(user, reserved, config, signal).catch(() => {
        throw new Unavailable("store");
      });
      if (decision !== "allowed") throw new Unavailable(decision);
      signal.throwIfAborted();
      const start = performance.now();
      let usage: Usage | undefined;
      let outcome = "failed";
      try {
        const response = await provider.classify(job, config, signal);
        usage = response.usage;
        signal.throwIfAborted();
        const result = validate(response.value);
        if (result === null) throw new Unavailable("provider");
        outcome = "completed";
        if (cache.size >= 128) cache.delete(cache.keys().next().value!);
        cache.set(key, { until: Date.now() + 30000, value: result });
        return result;
      } catch (error) {
        if (signal.aborted) outcome = "timeout";
        if (signal.aborted || !(error instanceof TemporaryFailure) || attempt === config.retries)
          throw new Unavailable("provider");
      } finally {
        if (process.env.NODE_ENV !== "test") observe("ai", outcome === "completed" ? 200 : 502, performance.now() - start, reserved,
          usage ? usage.input * config.inputPrice + usage.output * config.outputPrice : undefined);
        if (process.env.NODE_ENV === "test") console.info("ai.usage", {
          operation: job.operation,
          model: config.model,
          attempt: attempt + 1,
          outcome,
          latencyMs: Math.round(performance.now() - start),
          inputTokens: usage?.input ?? null,
          outputTokens: usage?.output ?? null,
          estimatedUsd: usage
            ? (usage.input * config.inputPrice + usage.output * config.outputPrice) / 1e9
            : null,
          reservedUsd: reserved / 1e9,
        });
      }
      await delay(100 * 2 ** attempt, undefined, { signal });
    }
    throw new Unavailable("provider");
  });
}
