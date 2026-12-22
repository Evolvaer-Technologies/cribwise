import {
  checkoutRequest, regionalCommerce,
  commerceContractVersion,
} from "@evolvaer/contracts";
import { z } from "zod";
import { boundedJson, InvalidInput } from "../../../../lib/server/ai/input";
import { commerceUser } from "../../../../lib/server/commerce/context";
import { createStripeProvider, StripeProviderError } from "../../../../lib/server/commerce/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const purchaseSchema = z.object({
  purchaseId: z.uuid(),
  priceId: z.uuid(),
  providerPriceId: z.string().regex(/^price_[A-Za-z0-9]+$/),
  billingInterval: z.enum(["one_time", "month", "year"]),
  intervalCount: z.number().int().min(1).max(12),
  amountMinor: z.number().int().positive(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  status: z.string(),
});
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
const failure = (status: number, code: string) => Response.json({ code }, { status, headers });

function commerceBaseUrl() {
  const configured = process.env.COMMERCE_BASE_URL;
  if (!configured) return null;
  try {
    const url = new URL(configured);
    if (url.username || url.password || url.search || url.hash ||
      (url.protocol !== "https:" &&
        !(process.env.NODE_ENV !== "production" && ["localhost", "127.0.0.1"].includes(url.hostname))))
      return null;
    return url.origin;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  let actor;
  try {
    actor = await commerceUser(request);
  } catch {
    return failure(503, "checkout_unavailable");
  }
  if (!actor) return failure(401, "authentication_required");
  let input;
  try {
    input = checkoutRequest.parse(await boundedJson(
      request,
      8192,
      AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
    ));
  } catch (error) {
    return failure(error instanceof InvalidInput && error.status === 413 ? 413 : 400, "invalid_checkout");
  }
  const baseUrl = commerceBaseUrl();
  if (!baseUrl) return failure(503, "checkout_unavailable");

  const { data: purchaseData, error: purchaseError } = await actor.client.rpc(
    "create_cribwise_commerce_purchase",
    {
      p_price_id: input.priceId,
      p_request_key: input.requestKey,
      p_terms_version: input.termsVersion,
      p_terms_accepted: input.termsAccepted,
      p_organization_id: input.organizationId,
    },
  );
  const purchase = purchaseSchema.safeParse(purchaseData);
  if (purchaseError || !purchase.success) return failure(409, "purchase_unavailable");

  const market = regionalCommerce("GB");
  if (!market || purchase.data.currency !== market.currency || !market.intervals.includes(purchase.data.billingInterval))
    return failure(409, "market_unavailable");

  let provider;
  try {
    provider = createStripeProvider();
  } catch (error) {
    return failure(error instanceof StripeProviderError ? 503 : 503, "checkout_unavailable");
  }
  const successUrl = new URL("/pricing/return", baseUrl);
  successUrl.searchParams.set("purchase", purchase.data.purchaseId);
  const cancelUrl = new URL("/pricing", baseUrl);
  cancelUrl.searchParams.set("checkout", "cancelled");
  try {
    const session = await provider.createCheckoutSession({
      purchaseId: purchase.data.purchaseId,
      accountId: actor.user.id,
      organizationId: input.organizationId,
      priceId: purchase.data.priceId,
      providerPriceId: purchase.data.providerPriceId,
      amountMinor: purchase.data.amountMinor,
      currency: purchase.data.currency,
      billingInterval: purchase.data.billingInterval,
      intervalCount: purchase.data.intervalCount,
      successUrl: successUrl.toString(),
      cancelUrl: cancelUrl.toString(),
      customerEmail: actor.user.email ?? undefined,
    });
    const { error: attachError } = await actor.client.rpc("attach_cribwise_checkout_session", {
      p_purchase_id: purchase.data.purchaseId,
      p_session_id: session.id,
    });
    if (attachError) return failure(503, "checkout_unavailable");
    return Response.json({
      contractVersion: commerceContractVersion,
      purchaseId: purchase.data.purchaseId,
      checkoutUrl: session.url,
    }, { status: 201, headers });
  } catch (error) {
    return failure(error instanceof StripeProviderError ? 503 : 503, "checkout_unavailable");
  }
}
