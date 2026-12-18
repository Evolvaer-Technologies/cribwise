import "server-only";
import type { AIConfig } from "./config";
import { boundedJson } from "./input";

export type ClassificationJob = {
  operation: string;
  instructions: string;
  input: string;
  schema: Record<string, unknown>;
};
export type Usage = { input: number; output: number };
export type AIProvider = {
  classify(
    job: ClassificationJob,
    config: AIConfig,
    signal: AbortSignal,
  ): Promise<{ value: unknown; usage?: Usage }>;
};

export class TemporaryFailure extends Error {}

export function openAI(key: string): AIProvider {
  return {
    async classify(job, config, signal) {
      const response = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        signal,
        cache: "no-store",
        redirect: "error",
        headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: config.model,
          store: false,
          max_output_tokens: config.output,
          instructions: job.instructions,
          input: job.input,
          text: {
            format: { type: "json_schema", name: job.operation, strict: true, schema: job.schema },
          },
        }),
      });
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        if ([502, 503, 504].includes(response.status)) throw new TemporaryFailure();
        throw Error("Provider rejected request");
      }
      const result = (await boundedJson(response, 65536, signal)) as {
        status?: string;
        output?: Array<{ type: string; content?: Array<{ type: string; text?: string }> }>;
        usage?: { input_tokens: number; output_tokens: number };
      };
      if (result?.status !== "completed" || !Array.isArray(result.output))
        throw Error("Incomplete response");
      const messages = result.output.filter((part) => part.type === "message");
      const content = messages[0]?.content;
      if (
        messages.length !== 1 ||
        !Array.isArray(content) ||
        content.length !== 1 ||
        content[0].type !== "output_text" ||
        typeof content[0].text !== "string"
      )
        throw Error("Invalid message");
      const tokens = result.usage;
      const usage =
        tokens &&
        [tokens.input_tokens, tokens.output_tokens].every(
          (n) => Number.isSafeInteger(n) && n >= 0 && n <= 10000000,
        )
          ? { input: tokens.input_tokens, output: tokens.output_tokens }
          : undefined;
      // Preserve metering for malformed JSON while rejecting it at the operation boundary.
      let value: unknown;
      try {
        value = JSON.parse(content[0].text);
      } catch {
        value = null;
      }
      return { value, usage };
    },
  };
}
