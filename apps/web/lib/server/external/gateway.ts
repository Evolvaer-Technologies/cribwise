import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { apiError, apiPagination, apiRentPage, apiRentRequest, apiRentResponse,
  apiRequestId, type ApiErrorCode } from "@evolvaer/contracts";
import { commerceServiceClient } from "../commerce/context";
import { licensedRent } from "./licensing";

const errors: Record<ApiErrorCode, number> = {
  invalid_request: 400, unauthorized: 401, forbidden: 403, not_found: 404, duplicate: 409,
  rate_limited: 429, concurrency_limit: 429, quota_exceeded: 429, unavailable: 503,
};
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization, Idempotency-Key" };
function fail(error: ApiErrorCode) {
  return Response.json(apiError.parse({ version: "v1", error }), { status: errors[error],
    headers: error === "unauthorized" ? { ...headers, "WWW-Authenticate": "Bearer" } : headers });
}
const reservation = z.strictObject({ lease: z.uuid(), units: z.int().positive(), rows: z.array(z.unknown()).max(21) });

// Bound unauthenticated database work per worker in addition to shared client limits.
let active = 0;
let windowStart = 0;
let attempts = 0;

export async function rents(request: Request, reference?: string) {
  if (process.env.KRIBWISE_EXTERNAL_API_ENABLED !== "true") return fail("not_found");
  if (request.method !== "GET" || request.body || request.url.length > 2048) return fail("invalid_request");
  const token = /^Bearer (kw_live_[a-f0-9]{64})$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return fail("unauthorized");
  const id = apiRequestId.safeParse(request.headers.get("idempotency-key"));
  const query = new URL(request.url).searchParams;
  const params = Object.fromEntries(query);
  const pagination = apiPagination.safeParse(params);
  if (!id.success || !pagination.success || query.size !== Object.keys(params).length ||
      (reference !== undefined && (query.size || !apiRentRequest.safeParse({ reference }).success)))
    return fail("invalid_request");
  const now = Date.now();
  if (now - windowStart >= 1000) { attempts = 0; windowStart = now; }
  if (active >= 32 || ++attempts > 200) return fail("rate_limited");
  active++;
  try {
    const service = commerceServiceClient();
    if (!service) return fail("unavailable");
    const { limit, after } = pagination.data;
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(8000)]);
    const { data, error } = await service.rpc("begin_cribwise_api_request", {
      p_digest: createHash("sha256").update(token).digest("hex"), p_request: id.data,
      p_reference: reference ?? null, p_after: after ?? null, p_size: reference ? 1 : limit,
    }).abortSignal(signal);
    if (error) return fail("unavailable");
    const rejected = apiError.shape.error.safeParse(
      data && typeof data === "object" && "error" in data ? data.error : null);
    if (rejected.success) return fail(rejected.data);
    const { lease, units, rows } = reservation.parse(data);
    let response: Response;
    try {
      signal.throwIfAborted();
      const items = rows.map(row => licensedRent(row));
      const envelope = { version: "v1", requestId: id.data, units };
      if (reference && (items.length !== 1 || items[0].reference !== reference.toLowerCase()))
        throw Error("Invalid reference");
      const body = reference ? apiRentResponse.parse({ ...envelope, data: items[0] }) :
        apiRentPage.parse({ ...envelope, data: items.slice(0, limit),
          next: items.length > limit ? items[limit - 1].reference : null });
      response = Response.json(body, { headers });
    } catch {
      await service.rpc("finish_cribwise_api_request", { p_lease: lease, p_success: false })
        .abortSignal(AbortSignal.timeout(2000));
      return fail("unavailable");
    }
    const finish = await service.rpc("finish_cribwise_api_request", { p_lease: lease, p_success: true })
      .abortSignal(signal);
    return !finish.error && finish.data === true ? response : fail("unavailable");
  } catch {
    return fail("unavailable");
  } finally { active--; }
}
