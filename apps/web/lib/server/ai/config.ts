import "server-only";

function setting(name: string, fallback: number, min: number, max: number) {
  const raw = process.env["KRIBWISE_AI_" + name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(n) || n < min || n > max)
    throw Error("Invalid AI configuration");
  return n;
}

// USD per million tokens equals micro-USD per token. Store costs in integer nano-USD.
function price(name: string, fallback?: number) {
  const raw = process.env["KRIBWISE_AI_" + name];
  const value = raw || String(fallback);
  if (!/^\d{1,4}(\.\d{1,3})?$/.test(value) || Number(value) <= 0) throw Error("Invalid AI pricing");
  return Math.round(Number(value) * 1000);
}

export function aiConfig() {
  const provider = process.env.KRIBWISE_AI_PROVIDER || "openai";
  if (provider !== "openai") throw Error("Invalid AI provider");
  const model = process.env.KRIBWISE_AI_MODEL || "gpt-4.1-mini";
  if (!/^[a-zA-Z0-9._:-]{1,100}$/.test(model)) throw Error("Invalid model");
  const standard = model === "gpt-4.1-mini";
  return {
    provider,
    model,
    maxChars: setting("MAX_CHARS", 300, 1, 300),
    maxBytes: setting("MAX_BYTES", 4096, 64, 4096),
    output: setting("OUTPUT_TOKENS", 100, 32, 512),
    timeout: setting("TIMEOUT_MS", 12000, 250, 12000),
    retries: setting("RETRIES", 0, 0, 2),
    perUser: setting("USER_RPM", 8, 1, 1000),
    perApp: setting("APP_RPM", 120, 1, 10000),
    userDay: setting("USER_DAY_CENTS", 100, 0, 1000000) * 10000000,
    day: setting("DAY_CENTS", 500, 0, 1000000) * 10000000,
    month: setting("MONTH_CENTS", 5000, 0, 1000000) * 10000000,
    inputPrice: price("INPUT_USD_PER_M", standard ? 0.4 : undefined),
    outputPrice: price("OUTPUT_USD_PER_M", standard ? 1.6 : undefined),
  };
}
export type AIConfig = ReturnType<typeof aiConfig>;
