import {
  mobileFact,
  broadbandFact,
  expenseFact,
  passportServiceCosts,
  waterEstimate,
  waterFact,
  type Money,
  type PassportFact,
  type ServiceContext,
} from "@evolvaer/contracts";
export const currency = (amount: Money) =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency: amount.currency }).format(
    amount.minorUnits / 100,
  );
export function Attribution({ data }: { data: ServiceContext }) {
  return (
    <p className="kw-caption">
      {data.source} · {data.reference} · {data.precision} level ·{" "}
      {Date.parse(data.expiresAt) <= Date.now() ? "Expired" : "Refresh by"} {data.expiresAt.slice(0, 10)}
    </p>
  );
}
export function ServiceDetail({ fact }: { fact: PassportFact }) {
  const expenses = expenseFact(fact);
  if (expenses)
    return (
      <div className="pp-service">
        <strong>Recurring charges</strong>
        {expenses.charges.map((c) => (
          <div key={c.id}>
            <strong>
              {c.label} · {c.category.replaceAll("_", " ")}
            </strong>
            <p>
              {c.amount ? currency(c.amount) + " per " + c.period : "Amount unknown"} · {c.payment} ·{" "}
              {c.liability.replaceAll("_", " ")}
            </p>
            {c.includesWater && <p>Includes water</p>}
          </div>
        ))}
        <p>
          Check the tenancy terms and applicable rules. Advertising a charge does not establish that you
          owe it.
        </p>
        <Attribution data={expenses} />
      </div>
    );
  const mobile = mobileFact(fact);
  if (mobile)
    return (
      <div className="pp-service">
        <strong>Mobile connectivity</strong>
        {mobile.precision !== "dwelling" && (
          <p>{mobile.precision} data cannot confirm signal inside this home.</p>
        )}
        {mobile.observations.map((o, i) => (
          <div key={i}>
            <strong>
              {o.operator} · {o.generation}
            </strong>
            <p>
              {
                {
                  modelled: "Modelled coverage",
                  resident_reported: "Resident report",
                  resident_measured: "Resident measurement",
                }[o.kind]
              }
            </p>
            <p>
              Indoor · {o.indoor ?? "Unknown"} · Outdoor · {o.outdoor ?? "Unknown"}
            </p>
            {o.kind === "resident_measured" && (
              <p>
                {o.measurement.location} test · Download{" "}
                {o.measurement.downloadMbps === null ? "unknown" : o.measurement.downloadMbps + " Mbps"}{" "}
                · Upload{" "}
                {o.measurement.uploadMbps === null ? "unknown" : o.measurement.uploadMbps + " Mbps"}
              </p>
            )}
          </div>
        ))}
        <Attribution data={mobile} />
      </div>
    );
  const broadband = broadbandFact(fact);
  if (broadband) {
    const flag = (v: boolean | null) => (v === null ? "Unknown" : v ? "Available" : "Unavailable");
    const speed = (v: number | null) => (v === null ? "Unknown" : v + " Mbps");
    return (
      <div className="pp-service">
        <strong>
          Broadband ·{" "}
          {
            {
              infrastructure: "Infrastructure coverage",
              advertised: "Advertised speed",
              resident_measured: "Resident measurement",
            }[broadband.kind]
          }
        </strong>
        {broadband.precision !== "dwelling" && (
          <p>Coverage at {broadband.precision} level cannot confirm service at this dwelling.</p>
        )}
        <p>Technology · {broadband.technology ?? "Unknown"}</p>
        <p>
          Download · {speed(broadband.downloadMbps)} · Upload · {speed(broadband.uploadMbps)}
        </p>
        {broadband.kind === "infrastructure" && (
          <>
            <p>
              Full fibre · {flag(broadband.fullFibre)} · Gigabit · {flag(broadband.gigabit)}
            </p>
            <p>
              Providers ·{" "}
              {broadband.providers === null
                ? "Unknown"
                : broadband.providers.join(", ") || "None reported"}
            </p>
          </>
        )}
        <Attribution data={broadband} />
      </div>
    );
  }
  const water = waterFact(fact);
  if (water) {
    const estimate = waterEstimate(water);
    return (
      <div className="pp-service">
        <strong>Water · {water.region}</strong>
        <p>Water supplier · {water.water?.name ?? "Unknown"}</p>
        <p>Wastewater supplier · {water.wastewater?.name ?? "Unknown"}</p>
        <p>
          {water.meterBasis === "regional_assumption"
            ? "Regional assumption"
            : water.meterBasis === "property_confirmed"
              ? "Confirmed property meter status"
              : "Meter status unknown"}{" "}
          · {water.meter}
        </p>
        <p>
          {estimate
            ? estimate.basis +
              " · " +
              currency(estimate.monthly) +
              " monthly · " +
              currency(estimate.annual) +
              " annually"
            : "Water estimate unavailable"}
        </p>
        <p>Rent inclusion · {water.payment}</p>
        <Attribution data={water} />
      </div>
    );
  }
  return <p>Service details unavailable</p>;
}
export function AdditionalCosts({ facts }: { facts: PassportFact[] }) {
  const at = new Date().toISOString();
  const result = passportServiceCosts(facts, at);
  if (!result.annual || !result.monthly)
    return result.conflicts.length || result.unresolved.length ? (
      <p>Some recurring charges need confirmation before budgeting.</p>
    ) : null;
  return (
    <div className="pp-service">
      <strong>Separate household expenses</strong>
      <p>{result.expenses.map((e) => e.label).join(" · ")}</p>
      <p>
        {currency(result.monthly)} monthly · {currency(result.annual)} annually
      </p>
      <p className="kw-caption">
        Partial subtotal. Check for overlap with advertised bills before budgeting.
      </p>
    </div>
  );
}
