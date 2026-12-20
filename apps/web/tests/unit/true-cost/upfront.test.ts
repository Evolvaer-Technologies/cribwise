import { it, expect } from "vitest";
import { upfrontCosts, type UpfrontPayment } from "@evolvaer/contracts";
function payment(
  index: number,
  kind: UpfrontPayment["kind"],
  minorUnits: number,
  dueOn = "2026-09-01",
): UpfrontPayment {
  return {
    paymentId: "00000000-0000-4000-8000-" + String(index).padStart(12, "0"),
    kind,
    amount: { status: "known", value: { currency: "GBP", minorUnits } },
    dueOn,
  };
}
const rent = payment(1, "rent", 90000, "2026-08-29");
const deposit = payment(2, "deposit", 100000);
const ledger = {
  moveIn: "2026-09-01",
  complete: true,
  payments: [
    rent,
    deposit,
    payment(3, "expense", 4500),
    payment(4, "expense", 2000, "2026-09-03"),
    payment(5, "rent", 90000, "2026-10-01"),
  ],
};
it("counts only due payments for cash and keeps all non-rent one-offs separate", () => {
  const r = upfrontCosts("GBP", ledger);
  expect(r.initialRent?.minorUnits).toBe(90000);
  expect(r.upfrontCashRequirement?.minorUnits).toBe(194500);
  expect(r.refundableDeposit?.minorUnits).toBe(100000);
  expect(r.upfrontExpenses?.minorUnits).toBe(4500);
  expect(r.oneOffCost?.minorUnits).toBe(6500);
});
it("keeps missing deposits and incomplete cash ledgers unknown", () => {
  const r = upfrontCosts("GBP", {
    ...ledger,
    payments: [rent, { ...deposit, amount: { status: "unknown" } }],
  });
  expect(r.upfrontCashRequirement).toBeNull();
  expect(r.initialRent?.minorUnits).toBe(90000);
  expect(r.oneOffCost?.minorUnits).toBe(0);
  expect(upfrontCosts("GBP").refundableDeposit).toBeNull();
  expect(upfrontCosts("GBP", { ...ledger, complete: false }).upfrontCashRequirement).toBeNull();
});
it("rejects duplicate references and mixed currencies", () => {
  expect(() => upfrontCosts("GBP", { ...ledger, payments: [rent, rent] })).toThrow();
  expect(() => upfrontCosts("USD", ledger)).toThrow();
});
