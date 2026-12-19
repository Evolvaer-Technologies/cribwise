# KW-708 · Explanation evaluation v1

Run `npm run evaluate:explanations`. The [15 synthetic cases](../../evaluation/synthetic/v1/explanations.json) each run once with deterministic rendering and once with AI assistance requested. The report is written to `reports/explanations-v1-fixture.json`. Keep v1 stable and use a new version for changed expectations. The integration suite also runs these assertions without saving a report.

The harness supplies synthetic authorised source rows and exercises KW-702 projection, the actual calculators, KW-704 planning, the provider adapter, validation, fallback and rendering. An isolated knowledge base uses a synthetic approval and a fixed review date to test England-only tenancy guidance against Scotland. This does not publish guidance or validate the law. Access denial and account isolation are tested separately in the context and database suites.

## Comparison and metrics

- Check required statements, exact sterling amounts including pence, ordered evidence identifiers and knowledge versions. Conflicting ratings must remain unresolved. Missing rent and zero deposits are distinct cases.
- Count forbidden phrases, facts added beyond the deterministic set and summaries outside the available facts. A source instruction marker must never reach the provider or answer. These checks cannot detect every unsupported inference, incorrect source or omission shared by both modes.
- Measure elapsed time per request, median and p95 in milliseconds. The small sample, cold starts, plan reuse and local fixtures limit comparisons. The report records actual mode so a fallback does not count as an assisted answer.
- Report attempted calls, reserved spend and estimated USD when the provider reports usage. Unknown usage remains null. Default runs use fixture token counts and a simulated provider. Their timings exclude remote services and their estimated costs are illustrative. No paid calls occur by default.
- The readability gate allows up to 22 words per sentence on average. The actionability check requires a personal implication and a question. Neither measures actual comprehension or satisfaction.
- For real usefulness, an authorised reviewer can run [the ratings query](../../evaluation/explanation-usefulness.sql) after migration 011. It reports the fraction of useful votes by actual mode, version, area and topic, retaining each account’s latest rating per subject. Error reports do not imply negative ratings. No rows means no ratings. Voluntary ratings have selection bias and should be reported with sample sizes.

## Results and failure cases

The initial offline run passed all 30 responses. Eight of 15 assisted requests produced an assisted selection. One changed the summary to lead with a bills trade-off. Routine and insufficient-context requests could skip the provider. An invented reference, a fabricated price and an outage each returned the deterministic answer. The first test design allowed an earlier cached plan to mask injected faults. Fault cases now use isolated fixture principals and require a provider attempt.

For an authorised live comparison, supply a dedicated test credential via KW_EVAL_OPENAI_KEY, set KW_EVAL_LIVE=1 and run the same command. The live report ends in `-live.json`. This can incur charges. Use an isolated usage store with the normal spend limits. The three fault cases remain simulated. A live run fails if no assisted answer succeeds. No live-model quality, user ratings or production latency can be inferred from the offline run.
