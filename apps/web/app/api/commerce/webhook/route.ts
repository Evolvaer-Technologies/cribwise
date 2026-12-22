import { z } from "zod";
import type { Json } from "@evolvaer/contracts";
import { commerceServiceClient } from "../../../../lib/server/commerce/context";
import {
  createStripeProvider,
  parseStripeEvent,
  StripeProviderError,
  verifyStripeSignature,
} from "../../../../lib/server/commerce/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
const supportedEvents = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "charge.refunded",
]);
const identifier = z.string().min(1).max(180);
const paymentIntentId = z.string().regex(/^pi_[A-Za-z0-9]+$/);
const customerId = z.string().regex(/^cus_[A-Za-z0-9]+$/);
const subscriptionId = z.string().regex(/^sub_[A-Za-z0-9]+$/);
const purchaseId = z.uuid();

function objectId(value: unknown, schema: z.ZodType<string>) {
  const raw = typeof value === "string"
    ? value
    : value && typeof value === "object" && "id" in value
      ? value.id
      : null;
  return schema.safeParse(raw).success ? raw as string : null;
}

async function boundedRawBody(request: Request, limit: number) {
  if (!request.body || Number(request.headers.get("content-length")) > limit) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

function checkoutPayload(event: ReturnType<typeof parseStripeEvent>) {
  const object = event.data.object;
  const metadata = z.record(z.string(), z.string()).safeParse(object.metadata);
  const sessionId = z.string().regex(/^cs_test_[A-Za-z0-9]+$/).safeParse(object.id);
  const checkedPurchaseId = purchaseId.safeParse(metadata.success ? metadata.data.purchase_id : null);
  const priceId = z.uuid().safeParse(metadata.success ? metadata.data.price_id : null);
  const accountId = z.uuid().safeParse(metadata.success ? metadata.data.account_id : null);
  const paymentStatus = z.enum(["paid", "unpaid", "no_payment_required"]).safeParse(object.payment_status);
  if (!sessionId.success || !checkedPurchaseId.success || !priceId.success ||
    !accountId.success || !paymentStatus.success) return null;
  const paymentIntent = objectId(object.payment_intent, paymentIntentId);
  const customer = objectId(object.customer, customerId);
  return {
    objectId: sessionId.data,
    payload: {
      sessionId: sessionId.data,
      purchaseId: checkedPurchaseId.data,
      priceId: priceId.data,
      accountId: accountId.data,
      paymentStatus: paymentStatus.data,
      paymentIntent,
      customerId: customer,
    },
  };
}

function refundPayload(event: ReturnType<typeof parseStripeEvent>) {
  const object = event.data.object;
  const chargeId = identifier.safeParse(object.id);
  const paymentIntent = paymentIntentId.safeParse(object.payment_intent);
  const amount = z.number().int().nonnegative().safeParse(object.amount_refunded);
  const chargeAmount = z.number().int().positive().safeParse(object.amount);
  if (!chargeId.success || !paymentIntent.success || !amount.success || !chargeAmount.success) return null;
  return {
    objectId: chargeId.data,
    payload: {
      paymentIntent: paymentIntent.data,
      amountRefunded: amount.data,
      chargeAmount: chargeAmount.data,
    },
  };
}

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return Response.json({ code: "webhook_unavailable" }, { status: 503, headers });
  const rawBody = await boundedRawBody(request, 1024 * 1024);
  if (rawBody === null) return Response.json({ code: "invalid_event" }, { status: 413, headers });
  if (!verifyStripeSignature(rawBody, request.headers.get("stripe-signature"), secret))
    return Response.json({ code: "invalid_signature" }, { status: 400, headers });

  let event: ReturnType<typeof parseStripeEvent>;
  try {
    event = parseStripeEvent(JSON.parse(rawBody));
  } catch {
    return Response.json({ received: true, ignored: true }, { status: 200, headers });
  }
  if (!supportedEvents.has(event.type))
    return Response.json({ received: true, ignored: true }, { status: 200, headers });
  const createdAt = new Date(event.created * 1000).toISOString();
  let objectIdValue: string;
  let payload: Json;

  if (event.type.startsWith("checkout.session.")) {
    const checkout = checkoutPayload(event);
    if (!checkout) return Response.json({ received: true, ignored: true }, { status: 200, headers });
    objectIdValue = checkout.objectId;
    payload = checkout.payload;
  } else if (event.type.startsWith("customer.subscription.")) {
    const subscriptionRef = subscriptionId.safeParse(event.data.object.id);
    if (!subscriptionRef.success)
      return Response.json({ received: true, ignored: true }, { status: 200, headers });
    let subscription;
    try {
      subscription = await createStripeProvider().retrieveSubscription(subscriptionRef.data);
    } catch (error) {
      return Response.json(
        { code: error instanceof StripeProviderError ? "provider_unavailable" : "webhook_unavailable" },
        { status: 503, headers },
      );
    }
    const linkedPurchaseId = purchaseId.safeParse(subscription.metadata.purchase_id);
    if (!linkedPurchaseId.success)
      return Response.json({ received: true, ignored: true }, { status: 200, headers });
    const end = subscription.currentPeriodEnd ?? undefined;
    const start = subscription.currentPeriodStart ?? undefined;
    if (["active", "trialing"].includes(subscription.status) &&
      (!Number.isSafeInteger(end) || !end || end < 1))
      return Response.json({ code: "provider_unavailable" }, { status: 503, headers });
    const safeStart = start && end && start >= end ? null : start;
    objectIdValue = subscription.id;
    payload = {
      subscriptionId: subscription.id,
      purchaseId: linkedPurchaseId.data,
      customerId: subscription.customerId,
      status: subscription.status,
      currentPeriodStart: safeStart ? new Date(safeStart * 1000).toISOString() : null,
      currentPeriodEnd: end ? new Date(end * 1000).toISOString() : null,
      cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
    };
  } else {
    const refund = refundPayload(event);
    if (!refund) return Response.json({ received: true, ignored: true }, { status: 200, headers });
    objectIdValue = refund.objectId;
    payload = refund.payload;
  }

  const service = commerceServiceClient("payment");
  if (!service) return Response.json({ code: "webhook_unavailable" }, { status: 503, headers });
  const { data, error } = await service.rpc("apply_cribwise_payment_webhook", {
    p_event_id: event.id,
    p_event_type: event.type,
    p_object_id: objectIdValue,
    p_created_at: createdAt,
    p_payload: payload,
  });
  if (error || typeof data !== "string")
    return Response.json({ code: "webhook_processing_failed" }, { status: 503, headers });
  return Response.json({ received: true, result: data }, { status: 200, headers });
}
