# KW-612 · Financial evaluation

Run `npm run evaluate:financial` from the workspace root. The benchmark reads only `evaluation/synthetic/v1/financial.mjs`. It exits unsuccessfully if the reference arithmetic, missing-data behaviour or synthetic error checks change.

## Baseline

Node 22.24.0, synthetic/v1, true-cost-v1. The hypothesis is that weekly GBP rent and extras produce exact monthly and annual amounts after rounding and that an unknown payable amount suppresses both totals. The eight hand-selected cases include penny rounding, zero, a high weekly cost and two missing inputs.

| Measure | Result |
| --- | --- |
| Both amounts correct on complete inputs | 6/6 |
| Total estimate coverage across all inputs | 6/8 (75%) |
| Missing inputs correctly withheld with a reason | 2/2 |
| Calculation latency, median / p95 | 0.027 / 0.045 ms |
| Eligible simulated observations | 2/6 |
| Synthetic mean absolute monthly error | £15 |

Latency covers 1,000 sequential in-process calculations after 100 warmups, excluding authentication, rendering and transport. Timings vary by host. The paired absolute errors of £10 and £20 were constructed to check the metric. Exclusions cover missing consent, mismatched period, missing estimate and demo origin. Neither coverage nor prediction error generalises to renters.

## Real observations

No approved actual expense cohort was supplied. Real-world error is unmeasured. Keep real observations outside the repository. Run `expenseError` from `evaluation/expense-error.mjs` only inside an authorised evaluation environment, with a separate real cohort and a single version and currency. Provide a map of immutable predictions keyed by unique observation index and a list of observations. Scope must bind the same payer, property and expense categories. Use comparable complete calendar months. Exclude ineligible records upstream, including withdrawn permissions, and never treat a client-provided consent flag as authorisation.

The metric checks matching scope, month, origin and currency, forecast creation before the month, version, consent, completeness and verification. Duplicate eligible observations for one forecast are excluded. Zero eligible pairs returns null error. Report only aggregate results after privacy review. Expand coverage to seasonal bills, contractual schedules and household changes before interpreting prediction quality.

## Application integration

Build with `NEXT_PUBLIC_TRUE_COST_ENABLED=true` to show the optional planner on Homes, Compare, Budget and Groups. It uses local contracts independently of the [API flag](../architecture/true-cost-api.md). Existing rankings and shared snapshots remain unchanged. The panel starts from weekly listing or comparison values and requires other monthly costs, including explicit zero where appropriate. All household figures must use the selected basis. Personal contributions replace the housing amount. Monthly income less housing, commitments and savings gives a signed balance. Missing inputs leave the balance incomplete. The housing ratio uses basis points and is unavailable with zero or missing income. No affordability threshold is applied. Closing the panel clears the local inputs.

For structured explanations use `financialInsights` with comparable options and cost scopes. The first option is the baseline. Differences are signed option minus baseline. Rankings include ties and indicate incomplete coverage. Only advertised rates enter the rent ranking. Supply commute expense lines and aggregate annual travel minutes separately. Break-even rounds up to whole months under constant annualised rates, using non-refundable one-off differences. Check the contract horizon before describing a crossover as achievable. The planner shows recurring differences only. It does not infer contractual dates, commute schedules or upfront payments from legacy weekly values.
