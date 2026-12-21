import { assistantRequest, assistantResponse } from "@evolvaer/contracts";
import { z } from "zod";
import { boundedJson, InvalidInput } from "../../../lib/server/ai/input";
import { InvalidFinancialInput, invokeHousingTool } from "../../../lib/server/ai/tools";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
const fail = (status: number) => Response.json({ code: "unavailable" }, { status, headers });

export async function POST(request: Request) {
  if (!request.headers.has("authorization")) return fail(401);
  try {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15000)]);
    const raw = await boundedJson(request, 32768, signal);
    if (!assistantRequest.safeParse(raw).success) return fail(400);
    const result = await invokeHousingTool(request, raw);
    if (!result) return fail(404);
    return Response.json(assistantResponse.parse(result), { headers });
  } catch (error) {
    return fail(
      error instanceof InvalidInput
        ? error.status
        : error instanceof z.ZodError || error instanceof InvalidFinancialInput
          ? 400
          : 503,
    );
  }
}
