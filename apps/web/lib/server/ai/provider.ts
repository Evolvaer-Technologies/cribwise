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
type ProviderResponse = {
  status?: string;
  output?: Array<{ type: string; content?: Array<{ type: string; text?: string }> }>;
  usage?: { input_tokens: number; output_tokens: number };
};
export type AIStreamEvent =
  | { type: "delta"; text: string }
  | { type: "complete"; value: unknown; usage?: Usage };
export type AIProvider = {
  classify(
    job: ClassificationJob,
    config: AIConfig,
    signal: AbortSignal,
  ): Promise<{ value: unknown; usage?: Usage }>;
  stream(
    job: ClassificationJob,
    config: AIConfig,
    signal: AbortSignal,
  ): AsyncIterable<AIStreamEvent>;
};

export class TemporaryFailure extends Error {}
export class ProviderUnavailable extends Error {}

function usageFrom(result: {
  usage?: { input_tokens: number; output_tokens: number };
}): Usage | undefined {
  const tokens = result.usage;
  return tokens &&
    [tokens.input_tokens, tokens.output_tokens].every(
      (n) => Number.isSafeInteger(n) && n >= 0 && n <= 10000000,
    )
    ? { input: tokens.input_tokens, output: tokens.output_tokens }
    : undefined;
}

function outputText(result: {
  status?: string;
  output?: Array<{ type: string; content?: Array<{ type: string; text?: string }> }>;
}) {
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
  return content[0].text;
}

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
      const text = outputText(result);
      // Preserve metering for malformed JSON while rejecting it at the operation boundary.
      let value: unknown;
      try {
        value = JSON.parse(text);
      } catch {
        value = null;
      }
      return { value, usage: usageFrom(result) };
    },
    async *stream(job, config, signal) {
      const response = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        signal,
        cache: "no-store",
        redirect: "error",
        headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: config.model,
          store: false,
          stream: true,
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
      if (!response.body) throw Error("Missing provider stream");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let output = "";
      let bytes = 0;
      let completed: {
        response?: ProviderResponse;
      } | null = null;
      try {
        while (true) {
          signal.throwIfAborted();
          const part = await reader.read();
          if (part.done) break;
          bytes += part.value.byteLength;
          if (bytes > 65536) throw Error("Provider stream too large");
          buffer = (buffer + decoder.decode(part.value, { stream: true })).replace(/\r\n/g, "\n");
          let boundary = buffer.indexOf("\n\n");
          while (boundary >= 0) {
            const frame = buffer.slice(0, boundary).replaceAll("\r", "");
            buffer = buffer.slice(boundary + 2);
            const data = frame.split("\n").filter((line) => line.startsWith("data:"))
              .map((line) => line.slice(5).trimStart()).join("\n");
            if (data && data !== "[DONE]") {
              const event = JSON.parse(data) as {
                type?: string;
                delta?: string;
                response?: ProviderResponse;
              };
              if (event.type === "response.output_text.delta" && typeof event.delta === "string") {
                output += event.delta;
                yield { type: "delta", text: event.delta };
              } else if (event.type === "response.completed") {
                completed = { response: event.response };
              } else if (event.type === "response.failed" || event.type === "error") {
                throw Error("Provider stream failed");
              }
            }
            boundary = buffer.indexOf("\n\n");
          }
        }
      } catch (error) {
        await reader.cancel().catch(() => {});
        throw error;
      } finally {
        reader.releaseLock();
      }
      if (!completed?.response) throw Error("Incomplete stream");
      const text = outputText({
        status: completed.response.status,
        output: completed.response.output,
      });
      if (text !== output) throw Error("Inconsistent stream");
      let value: unknown;
      try {
        value = JSON.parse(text);
      } catch {
        value = null;
      }
      yield {
        type: "complete",
        value,
        usage: usageFrom(completed.response),
      };
    },
  };
}

export function createAIProvider(provider: string, key: string): AIProvider {
  if (provider === "openai") return openAI(key);
  throw new ProviderUnavailable("Configured AI provider is unavailable");
}
