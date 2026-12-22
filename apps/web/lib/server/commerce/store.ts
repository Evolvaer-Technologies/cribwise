import "server-only";
import { z } from "zod";

const subscriber = z.object({
  subscriber: z.object({
    original_app_user_id: z.string(),
    entitlements: z.record(z.string(), z.object({ product_identifier: z.string(), expires_date: z.iso.datetime({offset:true}).nullable() })),
    subscriptions: z.record(z.string(), z.object({
      store: z.string(), is_sandbox: z.boolean(), expires_date: z.iso.datetime({offset:true}).nullable(),
      refunded_at: z.string().nullish(), ownership_type: z.string().nullish(),
    })),
  }),
});

export function storeExpiry(raw: unknown, subject: string, products: string[], production: boolean, now: number) {
  const account = subscriber.parse(raw).subscriber;
  if (account.original_app_user_id !== subject) throw Error("Store identity mismatch");
  const access = account.entitlements["living.plus"];
  if (!access || !products.includes(access.product_identifier)) return null;
  const sub = account.subscriptions[access.product_identifier];
  if (!sub || !["app_store","play_store"].includes(sub.store) || sub.is_sandbox === production ||
      sub.refunded_at || sub.ownership_type === "FAMILY_SHARED" || !sub.expires_date || !access.expires_date) return null;
  const until = Math.min(Date.parse(sub.expires_date), Date.parse(access.expires_date));
  return until > now ? new Date(until).toISOString() : null;
}
