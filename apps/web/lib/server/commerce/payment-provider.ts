export type PaymentBillingInterval = "one_time" | "month" | "year";
export type PaymentSubscriptionStatus =
  | "incomplete"
  | "incomplete_expired"
  | "trialing"
  | "active"
  | "past_due"
  | "canceled"
  | "unpaid"
  | "paused";

export type CreateCheckoutInput = {
  purchaseId: string;
  accountId: string;
  organizationId: string | null;
  priceId: string;
  providerPriceId: string;
  amountMinor: number;
  currency: string;
  billingInterval: PaymentBillingInterval;
  intervalCount: number;
  successUrl: string;
  cancelUrl: string;
  customerEmail?: string;
};

export type CheckoutSession = { id: string; url: string };
export type PaymentSubscription = {
  id: string;
  customerId: string;
  status: PaymentSubscriptionStatus;
  currentPeriodStart: number | null;
  currentPeriodEnd: number | null;
  cancelAtPeriodEnd: boolean;
  metadata: Record<string, string>;
};

export interface PaymentProvider {
  createCheckoutSession(input: CreateCheckoutInput): Promise<CheckoutSession>;
  retrieveSubscription(subscriptionId: string): Promise<PaymentSubscription>;
}
