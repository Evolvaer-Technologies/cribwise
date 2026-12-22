import { createClient } from "@supabase/supabase-js";
import { tenancyEvidence, tenancyDocument, tenancyDocumentUpload } from "@evolvaer/contracts";
import { z } from "zod";
import { boundedJson, InvalidInput } from "../../../lib/server/ai/input";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
const fail = (status: number) => Response.json({ code: "unavailable" }, { status, headers });

export async function POST(request: Request) {
  const authorization = request.headers.get("authorization");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!authorization) return fail(401);
  if (!url || !key) return fail(503);
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10000)]);
  try {
    const body = tenancyDocumentUpload.parse(await boundedJson(request, 220000, signal));
    const evidence = tenancyEvidence("GB",body);
    if (evidence.status === "unavailable") return fail(422);
    const clauses = evidence.value;
    const client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { authorization } },
    });
    const token = authorization.match(/^Bearer ([^\s]+)$/)?.[1];
    if (!token) return fail(401);
    const { data: user, error: authError } = await client.auth.getUser(token);
    if (authError || !user.user?.id) return fail(401);
    const { data, error } = await client.from("cribwise_tenancy_documents").insert({
      user_id: user.user.id,
      filename: body.filename,
      content: body.content,
      clauses,
    }).select("id,filename,clauses,expires_at").single();
    if (error || !data) return fail(503);
    return Response.json(tenancyDocument.parse(data), { status: 201, headers });
  } catch (error) {
    if (error instanceof InvalidInput) return fail(error.status);
    if (error instanceof z.ZodError) return fail(400);
    return fail(503);
  }
}
