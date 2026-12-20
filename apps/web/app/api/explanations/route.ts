import { z } from "zod";
import { explainHousing } from "../../../lib/server/ai/explanations";
import { boundedJson, InvalidInput } from "../../../lib/server/ai/input";
import { contextInput } from "../../../lib/server/context/topics";

export const runtime = "nodejs";
const body = z.strictObject({ context: contextInput, allowAI: z.boolean().default(false) });
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
const fail = (status: number) => Response.json({ code: "unavailable" }, { status, headers });

export async function POST(request: Request) {
  if (!request.headers.has("authorization")) return fail(401);
  try {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(6000)]);
    const parsed = body.safeParse(await boundedJson(request, 4096, signal));
    if (!parsed.success) return fail(400);
    const { context, allowAI } = parsed.data;
    const answer = await explainHousing(request, context, { allowAI });
    return answer ? Response.json(answer, { headers }) : fail(404);
  } catch (error) {
    return fail(error instanceof InvalidInput ? error.status : 503);
  }
}
