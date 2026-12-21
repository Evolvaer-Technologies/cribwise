import { createClient } from "@supabase/supabase-js";
import { aiConfig } from "../../../lib/server/ai/config";
import { boundedJson, InvalidInput } from "../../../lib/server/ai/input";
import { comparisonJob, validClassification } from "../../../lib/server/ai/comparison";
import { createAIProvider } from "../../../lib/server/ai/provider";
import { classify, Unavailable } from "../../../lib/server/ai/service";

export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
function fail(status: number, code = "unavailable") {
  return Response.json(
    { error: "Question unavailable", code },
    { status, headers: { ...headers, ...(status === 429 ? { "Retry-After": "60" } : {}) } },
  );
}
export async function POST(request: Request) {
  const key = process.env.OPENAI_API_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!key || !url || !publicKey) return fail(503);
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return fail(401);
  let config;
  try {
    config = aiConfig();
  } catch {
    return fail(503);
  }
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(config.timeout)]);
  try {
    const body = await boundedJson(request, config.maxBytes, signal);
    if (
      !body ||
      typeof body !== "object" ||
      !("question" in body) ||
      Object.keys(body).length !== 1 ||
      typeof body.question !== "string" ||
      !body.question.trim() ||
      body.question.length > config.maxChars
    )
      return fail(400);
    const client = createClient(url, publicKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => fetch(input, { ...init, signal, redirect: "error", cache: "no-store" }),
      },
    });
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user?.id) return fail(401);
    const result = await classify(
      comparisonJob(body.question.trim()),
      validClassification,
      data.user.id,
      createAIProvider(config.provider, key),
      config,
      signal,
    );
    return Response.json(result, { headers });
  } catch (error) {
    if (error instanceof InvalidInput) return fail(error.status);
    if (error instanceof Unavailable) {
      if (error.reason === "rate") return fail(429, "rate_limited");
      if (error.reason === "budget") return fail(503, "budget_exhausted");
      if (error.reason === "store") return fail(503);
    }
    return fail(502);
  }
}
