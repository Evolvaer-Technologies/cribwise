import "server-only";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  calculationVersion,
  trueCostInput,
  calculateTrueCost,
  costUncertaintySchema,
  evaluateCostScenarios,
} from "@evolvaer/contracts";
import { boundedJson, InvalidInput } from "./ai/input";

const body = z.strictObject({ version: z.literal(calculationVersion), input: trueCostInput });
const scenarios = body.extend({ drivers: z.array(costUncertaintySchema).max(128).default([]) });
function respond(status: number, data: unknown = { error: "Calculation unavailable" }) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Authorization" },
  });
}
export async function costRequest(request: Request, scenario: boolean) {
  if (process.env.TRUE_COST_API_ENABLED !== "true") return respond(404);
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return respond(401);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return respond(503);
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(6000)]);
  try {
    const client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => fetch(input, { ...init, signal, redirect: "error", cache: "no-store" }),
      },
    });
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user?.id || data.user.is_anonymous) return respond(401);
  } catch {
    return respond(503);
  }
  try {
    const raw = await boundedJson(request, 65536, signal);
    if (scenario) {
      const { input, drivers } = scenarios.parse(raw);
      const {
        version,
        calculationVersion,
        knownSubtotal,
        low,
        central,
        high,
        sensitivity,
        unknownExpenseCategories,
        evidence,
        pointEstimates,
      } = evaluateCostScenarios(input, drivers);
      return respond(200, {
        version,
        calculationVersion,
        knownSubtotal,
        low,
        central,
        high,
        sensitivity,
        unknownExpenseCategories,
        evidence,
        pointEstimates,
        conflicts: drivers.filter((d) => d.kind === "conflict").map((d) => d.id),
      });
    }
    const { input } = body.parse(raw);
    const {
      calculationVersion,
      monthlyCost,
      annualisedCost,
      contractCost,
      upfrontCashRequirement,
      refundableDeposit,
      unknownExpenseCategories,
      evidence,
      knownSubtotal,
    } = calculateTrueCost(input);
    return respond(200, {
      calculationVersion,
      monthlyCost,
      annualisedCost,
      contractCost,
      upfrontCashRequirement,
      refundableDeposit,
      unknownExpenseCategories,
      evidence,
      pricedSubtotal: knownSubtotal,
    });
  } catch (error) {
    return respond(signal.aborted ? 408 : error instanceof InvalidInput ? error.status : 400);
  }
}
