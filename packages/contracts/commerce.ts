import { z } from "zod";

export const commerceContractVersion = "kw1701.1";

export const commercialPrice = z.strictObject({
  id: z.uuid(),
  amountMinor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  currency: z.string().regex(/^[A-Z]{3}$/),
  billingInterval: z.enum(["one_time", "month", "year"]),
  intervalCount: z.number().int().min(1).max(12),
  termsVersion: z.string().min(1).max(80),
  terms: z.string().min(1).max(2000),
});

export const commercialProduct = z.strictObject({
  contractVersion: z.literal(commerceContractVersion),
  id: z.uuid(),
  key: z.string().regex(/^[a-z][a-z0-9_-]{1,63}$/),
  name: z.string().min(1).max(100),
  description: z.string().min(1).max(500),
  prices: z.array(commercialPrice),
});

export const commercialCatalog = z.array(commercialProduct);

export const commercialPurchaseStatus = z.enum([
  "pending",
  "checkout_pending",
  "paid",
  "partially_refunded",
  "refunded",
  "failed",
  "cancelled",
]);

export const commercialEntitlement = z.strictObject({
  capability: z.string().regex(/^[a-z][a-z0-9_.:-]{1,99}$/),
  source: z.enum(["purchase", "subscription", "promotion", "manual"]),
  expiresAt: z.iso.datetime().nullable(),
  organizationId: z.uuid().nullable(),
});

export const usageReservation = z.strictObject({
  reservationId: z.uuid(),
  status: z.enum(["reserved", "consumed", "released"]),
  periodStart: z.iso.datetime(),
  periodEnd: z.iso.datetime(),
});

export const checkoutRequest = z.strictObject({
  priceId: z.uuid(),
  requestKey: z.uuid(),
  termsVersion: z.string().min(1).max(80),
  termsAccepted: z.literal(true),
  organizationId: z.uuid().nullable().default(null),
});

export const checkoutResponse = z.strictObject({
  contractVersion: z.literal(commerceContractVersion),
  purchaseId: z.uuid(),
  checkoutUrl: z.url({ protocol: /^https$/ }),
});

export type CommercialPrice = z.infer<typeof commercialPrice>;
export type CommercialProduct = z.infer<typeof commercialProduct>;
export type CommercialEntitlement = z.infer<typeof commercialEntitlement>;
export type UsageReservation = z.infer<typeof usageReservation>;
export type CheckoutRequest = z.infer<typeof checkoutRequest>;
