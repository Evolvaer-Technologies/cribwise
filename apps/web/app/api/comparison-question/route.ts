import { createClient } from "@supabase/supabase-js";
import { isQuestion, topics } from "../../../lib/comparison-question";

const usage = new Map<string, number[]>();

export async function POST(request: Request) {
  const key = process.env.OPENAI_API_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const fail = (status: number) => Response.json({ error: "Question unavailable" }, { status });
  if (!key || !url || !publicKey) return fail(503);
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return fail(401);
  if (Number(request.headers.get("content-length")) > 4096) return fail(413);
  const body = await request.json().catch(() => null);
  if (typeof body?.question !== "string" || !body.question.trim() || body.question.length > 300) return fail(400);
  try {
    const client = createClient(url, publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) return fail(401);
    const now = Date.now();
    for (const [id, times] of usage) {
      if (times[times.length - 1] <= now - 60000) usage.delete(id);
    }
    const times = (usage.get(data.user.id) ?? []).filter(t => t > now - 60000);
    if (times.length >= 8) return fail(429);
    usage.set(data.user.id, [...times, now]);

    // Only classify the request. The browser ranks homes and supplies all figures.
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({
        model: "gpt-4.1-mini", store: false, max_output_tokens: 100,
        instructions: `Classify a question comparing the entire shortlist of rental homes.
weekly = lowest weekly rent plus bills or what fits a weekly budget.
contract = lowest rent plus bills over the contract. deposit = lowest deposit.
bills = which homes include bills. journey = compare listed journey times.
checks = questions to ask at a viewing or missing information.
weeklyLimit is null unless the user explicitly states an inclusive weekly limit in pounds.
Do not convert amounts or infer limits. Use unsupported for other currencies, specific homes,
monthly budgets, unrelated questions or constraints that cannot be represented exactly.`,
        input: body.question.trim(),
        text: { format: {
          type: "json_schema", name: "comparison_question", strict: true,
          schema: { type: "object", additionalProperties: false, required: ["topic", "weeklyLimit"],
            properties: { topic: { type: "string", enum: topics }, weeklyLimit: { type: ["number", "null"] } } },
        } },
      }),
    });
    if (!response.ok) return fail(502);
    const result = await response.json();
    if (result.status !== "completed") return fail(502);
    const message = result.output.find((part: { type: string }) => part.type === "message");
    const answer = JSON.parse(message.content.find((part: { type: string }) => part.type === "output_text").text);
    if (!isQuestion(answer)) return fail(502);
    return Response.json({ topic: answer.topic, weeklyLimit: answer.weeklyLimit }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return fail(502);
  }
}
