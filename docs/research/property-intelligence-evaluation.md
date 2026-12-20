# KW-312 · Property intelligence evaluation

## Initial benchmark · synthetic/v1

The baseline suggested six of eleven true matches and zero of eleven non-matches. Missing identity details account for all five misses. These are deliberately constructed regression cases shared with KW-305. The matcher was tuned using these cases. They cannot establish production accuracy or justify automatic merging.

[Machine-readable baseline](results/property-intelligence-v1.json) · [Runner](../../evaluation/run.mjs) · [Identity labels](../../evaluation/synthetic/v1/identity.ts) · [Other fixtures](../../evaluation/synthetic/v1/cases.mjs)

## Reproduction

Use a checkout of this revision with Node 22, npm and permission to start embedded PostgreSQL on a local Unix socket. Run from the workspace root.

```sh
npm ci
npm --silent run evaluate:property > /tmp/kribwise-evaluation.json
```

The runner accepts no dataset path or database credentials. Leave KW_SUPABASE_CI unset. It rejects that mode, starts a fresh temporary database, applies migrations 001–008 and enables the canonical flag only there. Synthetic owner, unrelated account and anonymous sessions use actual database roles. No provider, live Supabase project, external listing or production scheduler is used. The script closes the connections and stops the database on completion.

The baseline used Node 22.24.0, PostgreSQL 17.12 and macOS arm64. JSON records the configuration, migrations, algorithm version, dataset SHA-256 and errors. Rates are fractions rounded to six decimal places. An undefined ratio yields null. Unexpected decisions, access mismatches, failed fixture checks or execution errors produce a nonzero exit. Known threshold misses are reported separately. Inspect the JSON and exit status together. Repeat runs matched exactly after excluding latency. Keep v1 frozen. Add a new version and record its sampling changes before comparing changed inputs.

## Hypotheses and matching results

H1. Blocking contradictory unit identities and requiring positive agreement should limit false suggestions at a cost to recall. KW-305.1 uses indexed retrieval, weighted agreement and contradiction rules. Only demo-registry is trusted. Each labelled pair has one unrelated distractor. Exact and strong suggestions count as positive. All other decisions, including failure to retrieve, count as negative for this operating point. These are suggestions for review.

| Measure | Counts | Result |
| --- | --- | ---: |
| Precision | TP / (TP + FP) = 6 / 6 | 100% |
| Recall | TP / (TP + FN) = 6 / 11 | 54.55% |
| False positive rate | FP / (FP + TN) = 0 / 11 | 0% |
| False negative rate | FN / (FN + TP) = 5 / 11 | 45.45% |
| Positive retrieval recall | 10 / 11 | 90.91% |
| Unresolved candidate rate | Five possible matches plus one retrieval miss / 22 labelled pairs | 27.27% |

The unresolved measure overlaps the confusion matrix. Three true pairs were possible matches because a flat label, room parent or locality was missing. A postcode alone returned no match. One incomplete identity shared no retrieval key. Two distinct pairs remained possible because unit labels were missing or floors disagreed. The exact registry, spelling variation and identified shared room cases succeeded. Explicitly conflicting flats and registry identifiers did not receive positive suggestions.

## Evidence and history

H2. A partial Passport should distinguish absent evidence, unknown values and expired observations while preserving conflicting reports. Seven observations cover six requested fields. The frozen timeline uses 10 January 2026 UTC. The database shifts all dates together so its current clock lies halfway through that day. No interval changes at midday.

| Measure | Definition | Result |
| --- | --- | ---: |
| Evidence completeness | Known, non-null aggregate values / requested fields | 4/6 (66.67%) |
| Data freshness | Explicitly current values / known values | 2/4 (50%) |
| Historical observations | Retained heating reports including a late arrival | 3 |
| Conflicting evidence | Overlapping groups with different known values | 1 |

Heating and bedrooms were current. EPC had expired, broadband had unknown validity, council tax was explicitly unknown and utility expenses were absent. KW-308 returned gas for day 3 using later knowledge and heat pump as the latest report on day 10. The electric and heat pump claims still conflict. A latest value does not resolve that disagreement. Completeness measures fixture coverage, not truth.

## Financial, privacy and operational results

H3. KW-302 should reproduce independently specified minor-unit answers. All six period conversions and three household splits matched, giving **9/9 (100%)**. Cases include zero, half-unit rounding and unequal allocation. These checks do not assess a complete tenancy budget.

H4. RLS and the Passport RPC should allow only the expected actor and property combinations. The three actors queried public, owner-private and restricted targets. Four allowed reads and five expected denials produced **0/9 authorization failures**. An unexpected grant or denial, source marker disclosure or nonempty public facts in the empty control counts as a failure. This matrix excludes group revocation, which remains in the separate database regression suite.

H5. Transient failures should recover and permanent failures should terminate. KW-311 ran six job types across seven jobs at concurrency two with two attempts allowed and one-second initial backoff. Two synthetic first attempts failed after a simulated effect. An in-memory set keyed by job ID represented deduplication. Nine attempts yielded **6/7 successful jobs (85.71%)** and one deliberately permanent failure. **7/7 expected terminal outcomes** included the correct attempt counts. This simulation cannot validate exactly-once effects across process restarts.

H6. Local warm query latency should provide a repeatable comparison point. Timing covers one owner-scoped Passport RPC round trip through pg and a Unix socket, including result decoding. Five warmups precede 30 serial samples. Nearest-rank percentiles and maximum are in milliseconds.

| Run | p50 | p95 | Maximum |
| --- | ---: | ---: | ---: |
| Recorded baseline | 0.258 | 0.306 | 0.353 |
| Repeat | 0.261 | 0.333 | 0.377 |

This tiny warm database excludes network, HTTP, cold starts, concurrent tenants and realistic history volume. No production latency objective is implied.

## Sampling, rights and next experiments

All fixtures are authored synthetic examples. No real-world dataset was used. The 50/50 pair balance is intentional and does not model duplicate prevalence. Eleven negatives and six predicted positives are too few to estimate a rare false match rate. The tests also reuse the development labels and contain few competing candidates.

Keep future real-world evaluation in separate access-controlled storage and a separate runner. Require documented lawful acquisition, permitted evaluation use, retention, deletion, minimisation and independent adjudication. Split by property and building before tuning to prevent related flats leaking between training and holdout sets. Publish only reviewed aggregates. Never add private exports or addresses to this fixture directory.

Prioritise unseen multi-unit buildings, renamed streets, incomplete postcodes and larger distractor pools. Compare precision and recall by accommodation type and missing fields before changing thresholds. Extend financial labels to dated obligations and deposits. Exercise cold and concurrent reads at larger history sizes, durable effect deduplication, lease expiry and permission changes during processing.
