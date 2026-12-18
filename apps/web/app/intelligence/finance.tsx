import "./finance.css";

export type Period = "week" | "month" | "year";
type Amount = number | null | undefined;
type Price = { amount?: Amount; period?: Period };

const pounds = new Intl.NumberFormat("en-GB", {
  style: "currency", currency: "GBP", minimumFractionDigits: 0, maximumFractionDigits: 2,
});

function known(value: Amount): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && !Object.is(value, -0);
}

function AmountText({ amount }: { amount: Amount }) {
  if (!known(amount)) return <>Unknown</>;
  return <>{amount > 0 && amount < 0.01 ? "Under £0.01" : pounds.format(amount)}</>;
}

export function PriceDisplay({ amount, period }: Price) {
  return <span className="kw-number"><AmountText amount={amount} />{known(amount) && period && ` per ${period}`}</span>;
}

export function CostRange({ low, high, period }: { low?: Amount; high?: Amount; period?: Period }) {
  if (!known(low) || !known(high)) return <span>Range unknown</span>;
  if (low > high) return <span>Check range limits</span>;
  return <span className="kw-number"><AmountText amount={low} /> to <PriceDisplay amount={high} period={period} /></span>;
}

export function CostBreakdown({ items }: { items: readonly (Price & { label: string })[] }) {
  if (!items.length) return <p>Cost details unavailable</p>;
  return <dl className="kw-costs">{items.map(({ label, ...price }, index) =>
    <div key={index}><dt>{label}</dt><dd><PriceDisplay {...price} /></dd></div>)}</dl>;
}

function LabelledCost({ label, ...price }: Price & { label: string }) {
  return <div className="kw-cost"><span>{label}</span><PriceDisplay {...price} /></div>;
}

export function SavingsIndicator(props: Price) {
  return <LabelledCost label="Potential saving" {...props} />;
}

export function ContractCost({ duration, ...price }: Price & { duration?: string }) {
  return <LabelledCost label={duration?.trim() ? `Contract · ${duration}` : "Contract cost"} {...price} />;
}

export function HouseholdCost({ basis, ...price }: Price & { basis: "household" | "person" }) {
  return <LabelledCost label={basis === "person" ? "Per person" : "Whole household"} {...price} />;
}

export function UpfrontCost(props: Price) {
  return <LabelledCost label="Upfront cost" {...props} />;
}
