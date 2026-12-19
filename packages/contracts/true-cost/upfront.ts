import { z } from "zod";
import { CurrencySchema, UpfrontPaymentSchema, type UpfrontPayment } from "../financial";
import { EvidenceReferenceSchema } from "../evidence";
import { checkCurrency } from "./recurring";
import { sumMoney } from "./core";

export const cashLedger = z
  .strictObject({
    moveIn: z.iso.date(),
    complete: z.boolean(),
    payments: z.array(UpfrontPaymentSchema),
    evidence: z.array(EvidenceReferenceSchema).default([]),
  })
  .refine(
    (l) => new Set(l.payments.map((p) => p.paymentId)).size === l.payments.length,
    "Duplicate payment reference",
  );
export type CashLedger = z.input<typeof cashLedger>;

// Payments already reflect the total due from this payer. Never multiply by occupancy here.
export function upfrontCosts(currency: string, input?: CashLedger) {
  CurrencySchema.parse(currency);
  const ledger = input ? cashLedger.parse(input) : null;
  const all = ledger?.payments ?? [];
  for (const p of all) checkCurrency(p.amount, currency);
  const due = ledger ? all.filter((p) => p.dueOn <= ledger.moveIn) : [];
  const sum = (payments: UpfrontPayment[]) =>
    ledger?.complete
      ? sumMoney(
          currency,
          payments
            .filter((p) => p.amount.status !== "not_applicable")
            .map((p) => (p.amount.status === "known" ? p.amount.value : null)),
        )
      : null;
  return {
    upfrontPayments: due,
    initialRent: sum(due.filter((p) => p.kind === "rent")),
    initialBills: sum(due.filter((p) => p.kind === "bills")),
    refundableDeposit: sum(all.filter((p) => p.kind === "deposit")),
    depositDueByMoveIn: sum(due.filter((p) => p.kind === "deposit")),
    upfrontExpenses: sum(due.filter((p) => p.kind === "expense")),
    oneOffCost: sum(all.filter((p) => p.kind === "expense")),
    upfrontCashRequirement: sum(due),
    evidence: ledger?.evidence ?? [],
  };
}
