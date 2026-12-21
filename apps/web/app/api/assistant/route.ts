import { assistantRequest, assistantResponse } from "@evolvaer/contracts";
import { z } from "zod";
import { boundedJson, InvalidInput } from "../../../lib/server/ai/input";
import { InvalidFinancialInput, invokeHousingTool } from "../../../lib/server/ai/tools";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store",
  Connection: "keep-alive",
  "Content-Type": "text/event-stream; charset=utf-8",
  Vary: "Authorization",
  "X-Accel-Buffering": "no",
};
const fail = (status: number) => Response.json({ code: "unavailable" }, { status, headers });

export async function POST(request: Request) {
  if (!request.headers.has("authorization")) return fail(401);
  try {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15000)]);
    const raw = await boundedJson(request, 32768, signal);
    const parsed = assistantRequest.safeParse(raw);
    if (!parsed.success) return fail(400);
    const authorizedRequest = new Request(request.url, { headers: request.headers, signal });
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const emit = (event: string, value: unknown) =>
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(value)}\n\n`));
        emit("status", { status: "retrieving_authorized_evidence" });
        try {
          const result = await invokeHousingTool(authorizedRequest, parsed.data);
          if (!result) {
            emit("error", { code: "unavailable" });
          } else {
            emit("result", assistantResponse.parse(result));
          }
        } catch (error) {
          emit("error", {
            code: error instanceof InvalidInput
              ? "invalid_input"
              : error instanceof z.ZodError || error instanceof InvalidFinancialInput
                ? "invalid_input"
                : "unavailable",
          });
        } finally {
          controller.close();
        }
      },
    });
    return new Response(stream, { headers });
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
