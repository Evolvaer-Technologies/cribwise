import { z } from "zod";
import { interpretHousingSearch } from "@evolvaer/contracts";
import { boundedJson, InvalidInput } from "../../../../lib/server/ai/input";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const requestSchema = z.strictObject({
  question: z.string().trim().min(1).max(300),
});
const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  try {
    const raw = await boundedJson(
      request,
      4096,
      AbortSignal.any([request.signal, AbortSignal.timeout(3000)]),
    );
    const parsed = requestSchema.parse(raw);
    return Response.json(interpretHousingSearch(parsed.question), { headers });
  } catch (error) {
    const status = error instanceof InvalidInput ? error.status : error instanceof z.ZodError ? 400 : 503;
    return Response.json({ code: "invalid_input" }, { status, headers });
  }
}
