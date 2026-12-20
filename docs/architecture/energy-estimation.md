# Energy consumption and tariff estimates (KW-503)

Use `estimateEnergy` from `@evolvaer/intelligence` with authorised, already scoped inputs. The calculation has no network, database or system-clock dependency. It produces a scenario estimate for the specified household supplies. No current tariff, supplier quote, consumption benchmark or default meter mix is bundled.

## Synthetic example

The following values demonstrate the calculation only.

```ts
import { estimateEnergy } from "@evolvaer/intelligence";

const selection = {
  plan: "Synthetic example", kind: "supplier", region: "Example",
  paymentMethod: "credit", meterType: "single"
} as const;
const result = estimateEnergy({
  start: "2025-01-01",
  heatingFuel: "electricity",
  heatingSystem: "Panel heaters",
  supplies: [{
    fuel: "electricity", tariff: selection,
    consumption: [{
      kind: "assumption", applicable: true, basis: "household",
      description: "Illustrative annual usage only",
      annualKwh: { all: { low: "800", central: "1000", high: "1300" } }
    }]
  }],
  tariffs: [{
    ...selection, fuel: "electricity", version: 1,
    source: "Synthetic test sheet",
    evidence: { recordId: "77000000-0000-4000-8000-000000000001", revision: 1 },
    effectiveFrom: "2025-01-01", endExclusive: "2026-01-01",
    unitPencePerKwh: { all: "25" }, standingPencePerDay: "50"
  }]
});
```

The central scenario costs £250 for consumption and £182.50 for standing charges. The annual result is 43,250 GBP minor units and the monthly average is 3,604. Low and high annual costs are £382.50 and £507.50.

## Evidence and boundaries

- Pass one supply per fuel. For dual fuel, supply separate electricity and gas records. Other fuels require documented kWh equivalents. No conversion from litres, fuel volume or heater efficiency is inferred. Specify zero standing charge explicitly when appropriate.
- Callers determine applicability to this property, household, equipment and period before setting `applicable`. Only provide annual consumption or a documented annualisation. Priority is measured household use, evidenced estimate, documented benchmark, then described assumption. Within a level the first usable input wins. Provide inputs in preferred order. No measured total is silently split across time bands.
- For per-person and per-square-metre quantities, supply occupants or floor area. Explicit area takes precedence over certificate area. Pass `epcEvidence` for its source revision. Check current applicability of the certificate upstream. EPC grades, modelled consumption, heating system labels and certificate cost figures never generate automatic bill amounts.
- Annual kWh per band, pence per kWh and daily pence are unsigned decimal strings with up to six decimal places. Supply tax-inclusive final rates. Unit prices and standing charges accept explicit null for unknown information. Use a missing tariff selection for unresolved plan details. Invalid periods, negative prices, duplicate revisions or reversed scenario bounds fail validation.
- Each supply uses one plan, tariff kind, region, payment method and meter type throughout the estimate. Select price-cap scenarios explicitly. A supplier selection never falls back to the cap. All effective periods must cover the estimate exactly once. Different single and multi-rate schedules need compatible consumption bands. For example, day and night kWh must each match the corresponding rate name.
- Dates are UTC calendar dates with exclusive ends. One year from 29 February ends on 1 March in the following year. For a segment of D days in a Y-day year, expense in pence equals D times daily standing charge plus D/Y times the sum of annual band kWh times each band price. Flat daily allocation does not model winter peaks. Monthly estimates average the year and do not forecast individual invoices.
- Integer arithmetic keeps prices exact until each output is rounded half up to a penny. Household totals use unrounded fuel amounts. Displayed fuel amounts may therefore differ from the household total by a penny.
- Low and high are supplied scenarios, not statistical confidence intervals. Missing bounds stay null. A missing supply for a specified heating fuel or an unpriced component prevents a household total. Complete fuel estimates remain available. Check `missing`, `assumptions`, `evidence` and the selected tariff versions before displaying any result.

## Tariff history

Migration `infra/migrations/009_energy_tariffs.sql` adds a private RLS-enabled table. The server repository uses a trusted direct database connection with owner privileges in the isolated tests. No browser or service-role policy is added. Restrict operational access to a trusted process. Keep customer-specific terms, private readings and account identifiers out of this shared store. Pass individual terms to the estimator in the authorised request context.

Use `tariffStore(client).append(observation)` for shared price sheets. The repository exposes insert and historical read operations only. An identical series, effective start and version cannot be inserted twice. Corrections use a higher version for the same start. For a mid-period change, append a corrected end to the earlier period and a new observation starting on the change date. The database records insertion time independently of the tariff dates.

Load `history({ ...selection, fuel: "electricity" }, asOf)` for each series and combine the results. The estimator picks the highest available revision per effective start before filtering for the requested year. Preserve the cutoff and the input evidence revisions to reproduce a result. No automatic tariff ingestion or UI activation is included.

Run `npm run test:unit`, `npm run test:migrations` and `npm run test:db` for calculation, upgrade and isolated storage checks.
