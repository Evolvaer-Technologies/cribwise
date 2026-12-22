import { boundedProviderJson } from "../ai/input";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type {
  CreateCheckoutInput,
  PaymentProvider,
  PaymentSubscription,
} from "./payment-provider";

const checkoutSessionSchema = z.object({
  id: z.string().regex(/^cs_test_[A-Za-z0-9]+$/),
  url: z.url({ protocol: /^https$/ }),
});
const subscriptionSchema = z.object({
  id: z.string().regex(/^sub_[A-Za-z0-9]+$/),
  customer: z.union([
    z.string().regex(/^cus_[A-Za-z0-9]+$/),
    z.object({ id: z.string().regex(/^cus_[A-Za-z0-9]+$/) }),
  ]),
  status: z.enum([
    "incomplete", "incomplete_expired", "trialing", "active", "past_due",
    "canceled", "unpaid", "paused",
  ]),
  current_period_start: z.number().int().nonnegative().nullable().optional(),
  current_period_end: z.number().int().nonnegative().nullable().optional(),
  items: z.object({
    data: z.array(z.object({
      current_period_start: z.number().int().nonnegative().nullable().optional(),
      current_period_end: z.number().int().nonnegative().nullable().optional(),
    })),
  }).optional(),
  cancel_at_period_end: z.boolean().default(false),
  metadata: z.record(z.string(), z.string()),
});
const priceSchema = z.object({
  id: z.string().regex(/^price_[A-Za-z0-9]+$/),
  active: z.boolean(),
  currency: z.string().regex(/^[a-z]{3}$/),
  unit_amount: z.number().int().nonnegative().nullable(),
  type: z.enum(["one_time", "recurring"]),
  recurring: z.object({
    interval: z.enum(["month", "year"]),
    interval_count: z.number().int().positive(),
  }).nullable(),
});
const eventSchema = z.object({
  id: z.string().regex(/^evt_[A-Za-z0-9]+$/),
  type: z.string().min(1).max(120),
  created: z.number().int().nonnegative(),
  data: z.object({ object: z.record(z.string(), z.unknown()) }),
});

export type StripeEvent = z.infer<typeof eventSchema>;
export type StripeSubscription = z.infer<typeof subscriptionSchema>;
export class StripeProviderError extends Error {
  constructor(message: string, readonly retryable = true) {
    super(message);
    this.name = "StripeProviderError";
  }
}

export function parseStripeEvent(value: unknown): StripeEvent {
  return eventSchema.parse(value);
}

export function verifyStripeSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
  now = Date.now(),
): boolean {
  if (!signatureHeader || !secret.startsWith("whsec_")) return false;
  const fields = signatureHeader.split(",").map((part) => part.trim().split("=", 2));
  const timestampText = fields.find(([key]) => key === "t")?.[1];
  const timestamp = Number(timestampText);
  const signatures = fields.filter(([key, value]) => key === "v1" && /^[a-f0-9]{64}$/i.test(value ?? ""))
    .map(([, value]) => Buffer.from(value!, "hex"));
  if (!Number.isSafeInteger(timestamp) || signatures.length === 0 ||
    Math.abs(Math.floor(now / 1000) - timestamp) > 300) return false;
  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest();
  return signatures.some((signature) =>
    signature.length === expected.length && timingSafeEqual(signature, expected));
}

export function createStripeProvider(
  secretKey = process.env.STRIPE_SECRET_KEY,
  fetcher: typeof fetch = fetch,
) {
  if (!secretKey?.startsWith("sk_test_"))
    throw new StripeProviderError("Stripe test-mode credentials are not configured", false);

  async function request(path: string, init: RequestInit) {
    const signal = AbortSignal.timeout(10000);
    let response: Response;
    try {
      response = await fetcher(`https://api.stripe.com/v1/${path}`, {
        ...init,
        signal,
        redirect: "error",
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          ...init.headers,
        },
      });
    } catch {
      throw new StripeProviderError("Stripe request failed");
    }
    let body: unknown;
    try {
      body = await boundedProviderJson(response,512_000,signal);
    } catch {
      throw new StripeProviderError("Stripe returned an invalid response", response.status >= 500);
    }
    if (!response.ok)
      throw new StripeProviderError("Stripe rejected the payment request",
        response.status === 429 || response.status >= 500);
    return body;
  }

  const provider: PaymentProvider = {
    async createCheckoutSession(input: CreateCheckoutInput) {
      const price = priceSchema.safeParse(await request(
        `prices/${encodeURIComponent(input.providerPriceId)}`,
        { method: "GET" },
      ));
      const expectedType = input.billingInterval === "one_time" ? "one_time" : "recurring";
      if (!price.success || price.data.id !== input.providerPriceId || !price.data.active ||
        price.data.unit_amount !== input.amountMinor ||
        price.data.currency !== input.currency.toLowerCase() ||
        price.data.type !== expectedType ||
        (expectedType === "one_time" && price.data.recurring !== null) ||
        (expectedType === "recurring" &&
          (price.data.recurring?.interval !== input.billingInterval ||
            price.data.recurring.interval_count !== input.intervalCount)))
        throw new StripeProviderError("Stripe price does not match the configured purchase", false);

      const form = new URLSearchParams({
        mode: input.billingInterval === "one_time" ? "payment" : "subscription",
        "line_items[0][price]": input.providerPriceId,
        "line_items[0][quantity]": "1",
        client_reference_id: input.purchaseId,
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        "metadata[purchase_id]": input.purchaseId,
        "metadata[account_id]": input.accountId,
        "metadata[price_id]": input.priceId,
      });
      if (input.organizationId)
        form.set("metadata[organization_id]", input.organizationId);
      if (input.customerEmail) form.set("customer_email", input.customerEmail);
      if (input.billingInterval === "one_time")
        form.set("payment_intent_data[metadata][purchase_id]", input.purchaseId);
      else
        form.set("subscription_data[metadata][purchase_id]", input.purchaseId);

      const result = checkoutSessionSchema.safeParse(await request("checkout/sessions", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Idempotency-Key": `kw1701-purchase-${input.purchaseId}`,
        },
        body: form,
      }));
      if (!result.success || !result.data.url.startsWith("https://checkout.stripe.com/"))
        throw new StripeProviderError("Stripe returned an invalid checkout session", false);
      return result.data;
    },
    async retrieveSubscription(subscriptionId: string) {
      if (!/^sub_[A-Za-z0-9]+$/.test(subscriptionId))
        throw new StripeProviderError("Invalid Stripe subscription reference", false);
      const result = subscriptionSchema.safeParse(await request(
        `subscriptions/${encodeURIComponent(subscriptionId)}`,
        { method: "GET" },
      ));
      if (!result.success)
        throw new StripeProviderError("Stripe returned an invalid subscription", false);
      const currentPeriodStart = result.data.current_period_start ??
        (result.data.items?.data.map((item) => item.current_period_start)
          .filter((value): value is number => Number.isSafeInteger(value) && !!value)
          .reduce<number | null>((earliest, value) =>
            earliest === null ? value : Math.min(earliest, value), null) ?? null);
      const currentPeriodEnd = result.data.current_period_end ??
        (result.data.items?.data.map((item) => item.current_period_end)
          .filter((value): value is number => Number.isSafeInteger(value) && !!value)
          .reduce<number | null>((earliest, value) =>
            earliest === null ? value : Math.min(earliest, value), null) ?? null);
      return {
        id: result.data.id,
        customerId: typeof result.data.customer === "string"
          ? result.data.customer
          : result.data.customer.id,
        status: result.data.status,
        currentPeriodStart,
        currentPeriodEnd,
        cancelAtPeriodEnd: result.data.cancel_at_period_end,
        metadata: result.data.metadata,
      } satisfies PaymentSubscription;
    },
  };
  return provider;
}
