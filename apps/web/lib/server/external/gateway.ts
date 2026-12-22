import "server-only";
import { observe } from "../operations";
import { includedInRollout } from "./rollout";
import { after } from "next/server";
import { productNames, productResponse, costAssumptions, decisionPreferences, type ProductName } from "@evolvaer/contracts";
import { boundedJson } from "../ai/input";
import { productData } from "./products";
import { synthetic } from "./sandbox";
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
let metricsInFlight = 0;
let metricWindow = 0;
let metricsSent = 0;

export function rents(request: Request, reference?: string) {
  return gateway(request, ["rents", ...(reference ? [reference] : [])]);
}

export async function gateway(request: Request, parts: string[], sandbox = false) {
  const [product, reference] = parts;
  if ((sandbox ? process.env.KRIBWISE_API_SANDBOX_ENABLED : process.env.KRIBWISE_EXTERNAL_API_ENABLED) !== "true")
    return fail("not_found");
  const parsed = z.enum(productNames).safeParse(product);
  if (parts.length > 2 || (product !== "rents" && (!parsed.success || !reference))) return fail("not_found");
  const start = performance.now();
  const response = await serve(request, reference, parsed.data, sandbox);
  const elapsed = Math.round(performance.now() - start);
  observe(sandbox ? "sandbox" : "api", response.status, elapsed);
  // Keep untrusted error traffic from generating unbounded background work.
  const second = Math.floor(Date.now() / 1000);
  if (metricWindow !== second) { metricWindow = second; metricsSent = 0; }
  if (metricsInFlight >= 16 || ++metricsSent > 200) return response;
  metricsInFlight++;
  // Run outside the delivery path. Telemetry failure must never change settlement.
  try {
    after(async () => {
      try {
        await commerceServiceClient("api")?.rpc("record_cribwise_api_health", {
          p_product: product, p_sandbox: sandbox, p_status: response.status,
          p_ms: elapsed,
        }).abortSignal(AbortSignal.timeout(1500));
      } catch { /* discard transient telemetry failure */ } finally { metricsInFlight--; }
    });
  } catch { metricsInFlight--; }
  return response;
}

async function serve(request: Request, reference: string | undefined, name: ProductName | undefined, sandbox: boolean) {
  const bodySchema = name === "decisions" ? decisionPreferences : name === "true-cost" ? costAssumptions : null;
  if (request.method !== (bodySchema ? "POST" : "GET") || (!bodySchema && request.body) || request.url.length > 2048)
    return fail("invalid_request");
  const token = /^Bearer (kw_(?:live|test)_[a-f0-9]{64})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token?.startsWith(sandbox ? "kw_test_" : "kw_live_")) return fail("unauthorized");
  if (!sandbox && !includedInRollout(token)) return fail("not_found");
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
    const service = commerceServiceClient("api");
    if (!service) return fail("unavailable");
    const { limit, after } = pagination.data;
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(8000)]);
    let input: unknown;
    if (bodySchema) {
      try { input = bodySchema.parse(await boundedJson(request, 2048, signal)); }
      catch { return fail("invalid_request"); }
    }
    const auth = { p_digest: createHash("sha256").update(token).digest("hex"), p_request: id.data };
    function render(rows: unknown[], units: number) {
      const envelope = { version: "v1", requestId: id.data, units };
      if (name) {
        const value = productData(name, rows[0], input);
        if (rows.length !== 1 || value.reference !== reference?.toLowerCase()) throw Error("Invalid reference");
        return productResponse(name).parse({ ...envelope, data: value });
      }
      const items = rows.map(row => licensedRent(row));
      if (reference && (items.length !== 1 || items[0].reference !== reference.toLowerCase()))
        throw Error("Invalid reference");
      return reference ? apiRentResponse.parse({ ...envelope, data: items[0] }) :
        apiRentPage.parse({ ...envelope, data: items.slice(0, limit),
          next: items.length > limit ? items[limit - 1].reference : null });
    }
    if (sandbox) {
      const admission = await service.rpc("admit_cribwise_sandbox", auth).abortSignal(signal);
      if (admission.error) return fail("unavailable");
      if (admission.data !== "ok") return fail(apiError.shape.error.parse(admission.data));
      const rows = synthetic(name, reference, after);
      if (reference && !rows.length) return fail("not_found");
      return Response.json(render(rows, 0), { headers: { ...headers, "X-Kribwise-Sandbox": "true" } });
    }
    const args = { ...auth, p_reference: reference ?? null, p_after: after ?? null, p_size: reference ? 1 : limit };
    const { data, error } = await (name ?
      service.rpc("begin_cribwise_product_request", { ...args, p_operation: name + ":read" }) :
      service.rpc("begin_cribwise_api_request", args)).abortSignal(signal);
    if (error) return fail("unavailable");
    const rejected = apiError.shape.error.safeParse(
      data && typeof data === "object" && "error" in data ? data.error : null);
    if (rejected.success) return fail(rejected.data);
    const { lease, units, rows } = reservation.parse(data);
    let response: Response;
    try {
      signal.throwIfAborted();
      const body = render(rows, units);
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
