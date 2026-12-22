import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  calculationVersion,
  trueCostInput,
  calculateTrueCost,
  costUncertaintySchema,
  evaluateCostScenarios,
  type Database,
} from "@evolvaer/contracts";
import { boundedJson, InvalidInput } from "./ai/input";

const monitoring = z.strictObject({
  profileId: z.uuid(),
  scenarioId: z.uuid(),
  propertyId: z.uuid().nullable().default(null),
});
const body = z.strictObject({
  version: z.literal(calculationVersion),
  input: trueCostInput,
  monitoring: monitoring.optional(),
});
const scenarios = body.extend({ drivers: z.array(costUncertaintySchema).max(128).default([]) });
type MonitoringRequest = z.infer<typeof monitoring>;

async function saveFinancialSnapshot(
  client: SupabaseClient<Database>,
  request: MonitoringRequest | undefined,
  calculation: {
    currency: string;
    monthlyTotalMinor: number | null;
    costInputs: Record<string, string | number | null>;
    calculationVersion: string;
  },
) {
  if (!request || calculation.monthlyTotalMinor === null) return null;
  try {
    const { error } = await client.rpc("record_cribwise_monitor_financial_snapshot", {
      p_profile_id: request.profileId,
      p_scenario_id: request.scenarioId,
      p_property_id: request.propertyId,
      p_currency: calculation.currency,
      p_monthly_total_minor: calculation.monthlyTotalMinor,
      p_cost_inputs: calculation.costInputs,
      p_calculation_version: calculation.calculationVersion,
      p_observed_at: new Date().toISOString(),
      p_valid_until: null,
    });
    if (error) return respond(503, { error: "Could not save the requested financial monitoring snapshot" });
  } catch {
    return respond(503, { error: "Could not save the requested financial monitoring snapshot" });
  }
  return null;
}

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
  let client: SupabaseClient<Database>;
  try {
    client = createClient<Database>(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        headers: { Authorization: `Bearer ${token}` },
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
      const { input, drivers, monitoring: monitoringRequest } = scenarios.parse(raw);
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
      const monitoringResponse = await saveFinancialSnapshot(client, monitoringRequest, {
        currency: input.currency,
        monthlyTotalMinor: central.estimatedTotal?.monthly.minorUnits ?? null,
        costInputs: {
          knownSubtotalMinor: central.pricedSubtotal?.monthly.minorUnits ?? null,
          unknownExpenseCategories: unknownExpenseCategories.join(","),
          inputExpenseCount: input.expenses.length,
          lowMinor: low.estimatedTotal?.monthly.minorUnits ?? null,
          highMinor: high.estimatedTotal?.monthly.minorUnits ?? null,
          scenarioDriverCount: drivers.length,
          pointEstimateCount: pointEstimates.length,
          rentAmountMinor: input.rent.amount.status === "known"
            ? input.rent.amount.value.minorUnits
            : null,
          rentStatus: input.rent.amount.status,
          billsStatus: input.rent.bills.status,
          rentPeriod: input.rent.period,
        },
        calculationVersion,
      });
      if (monitoringResponse) return monitoringResponse;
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
    const { input, monitoring: monitoringRequest } = body.parse(raw);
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
    const monitoringResponse = await saveFinancialSnapshot(client, monitoringRequest, {
      currency: input.currency,
      monthlyTotalMinor: monthlyCost?.minorUnits ?? null,
      costInputs: {
        knownSubtotalMinor: knownSubtotal?.monthly.minorUnits ?? null,
        unknownExpenseCategories: unknownExpenseCategories.join(","),
        inputExpenseCount: input.expenses.length,
        rentAmountMinor: input.rent.amount.status === "known"
          ? input.rent.amount.value.minorUnits
          : null,
        rentStatus: input.rent.amount.status,
        billsStatus: input.rent.bills.status,
        rentPeriod: input.rent.period,
      },
      calculationVersion,
    });
    if (monitoringResponse) return monitoringResponse;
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
