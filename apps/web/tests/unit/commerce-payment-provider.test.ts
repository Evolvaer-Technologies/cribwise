import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  createStripeProvider,
  StripeProviderError,
  verifyStripeSignature,
} from "../../lib/server/commerce/stripe";

const secret = "whsec_commercial_test";

function signed(raw: string, timestamp: number) {
  const digest = createHmac("sha256", secret).update(`${timestamp}.${raw}`).digest("hex");
  return `t=${timestamp},v1=${digest}`;
}

describe("Stripe test-mode adapter", () => {
  it("verifies webhook signatures, age, and body integrity", () => {
    const now = Date.now();
    const timestamp = Math.floor(now / 1000);
    const body = '{"id":"evt_test","type":"test"}';
    const header = signed(body, timestamp);
    expect(verifyStripeSignature(body, header, secret, now)).toBe(true);
    expect(verifyStripeSignature(`${body} `, header, secret, now)).toBe(false);
    expect(verifyStripeSignature(body, signed(body, timestamp - 301), secret, now)).toBe(false);
    expect(verifyStripeSignature(body, "t=invalid,v1=bad", secret, now)).toBe(false);
  });

  it("refuses live credentials and creates an idempotent hosted one-time checkout", async () => {
    expect(() => createStripeProvider("sk_live_never-allowed")).toThrow(StripeProviderError);
    const fetcher = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      if (String(input).endsWith("/prices/price_test123")) {
        return new Response(JSON.stringify({
          id: "price_test123",
          active: true,
          currency: "gbp",
          unit_amount: 1250,
          type: "one_time",
          recurring: null,
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        id: "cs_test_checkout123",
        url: "https://checkout.stripe.com/c/pay/cs_test_checkout123",
      }), { status: 200 });
    });
    const provider = createStripeProvider("sk_test_fixture-key", fetcher);
    const result = await provider.createCheckoutSession({
      purchaseId: "00000000-0000-4000-8000-000000000001",
      accountId: "00000000-0000-4000-8000-000000000002",
      organizationId: null,
      priceId: "00000000-0000-4000-8000-000000000003",
      providerPriceId: "price_test123",
      amountMinor: 1250,
      currency: "GBP",
      billingInterval: "one_time",
      intervalCount: 1,
      successUrl: "https://kribwise.example/pricing/return",
      cancelUrl: "https://kribwise.example/pricing",
      customerEmail: "buyer@example.invalid",
    });
    expect(result.id).toBe("cs_test_checkout123");
    expect(fetcher.mock.calls[0][0]).toBe("https://api.stripe.com/v1/prices/price_test123");
    const [url, init] = fetcher.mock.calls[1];
    expect(url).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(new Headers(init?.headers).get("Idempotency-Key"))
      .toBe("kw1701-purchase-00000000-0000-4000-8000-000000000001");
    const body = new URLSearchParams(String(init?.body));
    expect(body.get("mode")).toBe("payment");
    expect(body.get("line_items[0][price]")).toBe("price_test123");
    expect(body.get("metadata[purchase_id]"))
      .toBe("00000000-0000-4000-8000-000000000001");
    expect(body.get("payment_intent_data[metadata][purchase_id]"))
      .toBe("00000000-0000-4000-8000-000000000001");
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer sk_test_fixture-key");

    const mismatched = createStripeProvider("sk_test_fixture-key", async () =>
      new Response(JSON.stringify({
        id: "price_test123",
        active: true,
        currency: "gbp",
        unit_amount: 999,
        type: "one_time",
        recurring: null,
      }), { status: 200 }));
    await expect(mismatched.createCheckoutSession({
      purchaseId: "00000000-0000-4000-8000-000000000001",
      accountId: "00000000-0000-4000-8000-000000000002",
      organizationId: null,
      priceId: "00000000-0000-4000-8000-000000000003",
      providerPriceId: "price_test123",
      amountMinor: 1250,
      currency: "GBP",
      billingInterval: "one_time",
      intervalCount: 1,
      successUrl: "https://kribwise.example/pricing/return",
      cancelUrl: "https://kribwise.example/pricing",
    })).rejects.toMatchObject({ retryable: false });
  });

  it("uses subscription mode and propagates provider errors without their body", async () => {
    let subscriptionBody = "";
    const subscriptionFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith("/prices/price_test123")) {
        return new Response(JSON.stringify({
          id: "price_test123",
          active: true,
          currency: "gbp",
          unit_amount: 1250,
          type: "recurring",
          recurring: { interval: "month", interval_count: 1 },
        }), { status: 200 });
      }
      subscriptionBody = String(init?.body);
      return new Response(JSON.stringify({
        id: "cs_test_sub123",
        url: "https://checkout.stripe.com/c/pay/cs_test_sub123",
      }), { status: 200 });
    });
    const accepted = createStripeProvider("sk_test_fixture-key", subscriptionFetch);
    await accepted.createCheckoutSession({
      purchaseId: "00000000-0000-4000-8000-000000000001",
      accountId: "00000000-0000-4000-8000-000000000002",
      organizationId: "00000000-0000-4000-8000-000000000004",
      priceId: "00000000-0000-4000-8000-000000000003",
      providerPriceId: "price_test123",
      amountMinor: 1250,
      currency: "GBP",
      billingInterval: "month",
      intervalCount: 1,
      successUrl: "https://kribwise.example/pricing/return",
      cancelUrl: "https://kribwise.example/pricing",
    });
    expect(subscriptionBody).toContain("mode=subscription");
    expect(subscriptionBody).toContain("subscription_data%5Bmetadata%5D%5Bpurchase_id%5D");

    const rejected = createStripeProvider("sk_test_fixture-key", async () =>
      new Response(JSON.stringify({ error: { message: "private account details" } }), { status: 401 }));
    await expect(rejected.createCheckoutSession({
      purchaseId: "00000000-0000-4000-8000-000000000001",
      accountId: "00000000-0000-4000-8000-000000000002",
      organizationId: null,
      priceId: "00000000-0000-4000-8000-000000000003",
      providerPriceId: "price_test123",
      amountMinor: 1250,
      currency: "GBP",
      billingInterval: "one_time",
      intervalCount: 1,
      successUrl: "https://kribwise.example/pricing/return",
      cancelUrl: "https://kribwise.example/pricing",
    })).rejects.toMatchObject({ retryable: false });
  });

  it("normalizes subscription snapshots from Stripe subscription-item periods", async () => {
    const provider = createStripeProvider("sk_test_fixture-key", async () =>
      new Response(JSON.stringify({
        id: "sub_test123",
        customer: { id: "cus_test123" },
        status: "active",
        cancel_at_period_end: false,
        metadata: { purchase_id: "00000000-0000-4000-8000-000000000001" },
        items: {
          data: [{
            current_period_start: 1_700_000_000,
            current_period_end: 1_702_592_000,
          }],
        },
      }), { status: 200 }));
    await expect(provider.retrieveSubscription("sub_test123")).resolves.toMatchObject({
      id: "sub_test123",
      customerId: "cus_test123",
      status: "active",
      currentPeriodStart: 1_700_000_000,
      currentPeriodEnd: 1_702_592_000,
      cancelAtPeriodEnd: false,
    });
  });
});
