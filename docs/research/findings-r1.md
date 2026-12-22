# KW-R1 diagnostic results

Recorded locally on 22 December 2026. The [full report](../../evaluation/research/v1/report.json) includes method versions, input hashes, denominators, slice results and case IDs for errors or abstentions. The [review](benchmark-review.md) defines all labels. Each comparison uses the same five visible examples as its baseline.

| ID | Baseline | Comparison | Interpretation and decision |
| --- | --- | --- | --- |
| R1-01 | Exact equality made 1 false link and recovered 2/3 positives | Requiring units made 0 false links and recovered 1/3 positives | Three abstentions explain much of the apparent gain. Retain manual review for missing identity data. |
| R1-02 | Raw vote Brier score 0.1803, calibration error 0.0583 | One vote per source scored 0.0833 and 0.2500 | Both answered 4/5. Deduplication helped the repeated-source cases while worsening binned calibration. Do not present vote shares as confidence. |
| R1-03 | Rent-only monthly mean absolute error £72 with 4 underestimates | Known charges reduced error to £54 with 2 underestimates | The comparison still missed c3 by £170. Improve treatment of missing inputs before testing predictive models. |
| R1-04 | Minimum rent agreed on 2/4 feasible sets | Travel penalty agreed on 3/4 | Both rejected the infeasible set. Neither violated a constraint. The fixed penalty missed r4 and cannot represent individual travel preferences. |
| R1-05 | Mean scoring gave 4.6 average minimum utility and 6.8333 average mean utility | Maximin gave 6.2 and 6.5 | Protecting the lowest score reduced average utility. Neither method selected a dominated or forbidden option. Preference labels already favour maximin. |
| R1-06 | Citation existence accepted 2 unsupported claims out of 4 assertions | Exact matching accepted 0 unsupported claims out of 2 assertions | Both recovered 2/2 supported claims. Exact matching is a structured control only. |

## Responsible interpretation

The runner averages squared error on answered binary forecasts. Calibration error weights the absolute difference between mean forecast and observed frequency in each of two bins split at 0.5. An exact tie enters the upper bin and counts as an unresolved classification. Empty denominators return null. The calibration sample has only four observations. There is no claim of calibrated model probabilities or calibrated cost intervals.

Stress gaps subtract standard performance from stress performance. Count metrics use errors per case. The charge-aware estimator had £0 standard error and £90 stress error on average. Ranking agreement fell from 2/2 to 1/2 feasible sets with the travel penalty. Coverage for strict identity matching fell from 2/2 to 0/3. These are constructed context differences. They cannot measure protected-group fairness. No sensitive attributes were inferred.

The six controls are descriptive and unblinded. No random sample, confidence interval, statistical significance, field validation or external replication is claimed. Before further experimentation, separate property and time splits, independently review outcomes, test correlated sources and analyse performance across authorised housing types, travel contexts and data completeness. Evaluate any additional subgroup only with sufficient governed observations and disclosure review.

**Decision** — keep all methods offline. Avoid automated property merging, financial advice, eligibility screening, legal conclusions, source verification or household decisions from these results. No method is approved for deployment.
