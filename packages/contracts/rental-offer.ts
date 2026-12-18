import { z } from "zod";
import { CurrencySchema, PriceBasisSchema, RecurringPeriodSchema } from "./financial";
import type { PublicOption } from "./public-comparison";
import { DataOriginSchema, EntityIdSchema, fieldSchema, PropertyTargetSchema } from "./property";

const rent = z.strictObject({
  amount: z.number().nonnegative(),
  currency: CurrencySchema,
  period: RecurringPeriodSchema,
  basis: PriceBasisSchema,
});

export const RentalOfferSchema = z.strictObject({
  id: EntityIdSchema,
  origin: DataOriginSchema,
  target: PropertyTargetSchema,
  offerType: z.enum(["whole_property", "whole_unit", "private_room", "shared_room", "other", "unknown"]),
  rent: fieldSchema(rent),
  bills: fieldSchema(z.enum(["included", "excluded", "partial"])),
  contract: fieldSchema(
    z.strictObject({
      amount: z.int().positive(),
      unit: z.enum(["day", "week", "month", "year"]),
    }),
  ),
  original: z.json().optional(),
});
export type RentalOffer = z.infer<typeof RentalOfferSchema>;

// A comparison side does not establish a physical identity or occupancy arrangement.
export function offerFromPublicOption(
  option: PublicOption,
  context: Pick<RentalOffer, "id" | "origin" | "target">,
): RentalOffer {
  return RentalOfferSchema.parse({
    ...context,
    offerType: "unknown",
    rent:
      option.rent === undefined
        ? { status: "unknown" }
        : {
            status: "known",
            value: { ...option.rent, basis: "unknown" },
            original: option.rent,
          },
    bills:
      option.bills === undefined
        ? { status: "unknown" }
        : { status: "known", value: option.bills, original: option.bills },
    contract:
      option.contractWeeks === undefined
        ? { status: "unknown" }
        : {
            status: "known",
            value: { amount: option.contractWeeks, unit: "week" },
            original: option.contractWeeks,
          },
  });
}
