# Kribwise research programme

KW-2701–2715 · Internal working record · 22 December 2026

## Strategy and scope

Investigate when housing evidence improves decisions and when it should lead to abstention. The unit of inquiry is an observable error, uncertainty or decision trade-off. A feature ticket, release target or favourable commercial outcome cannot establish a research result. The [draft strategy](../master/Kribwise_RESEARCH_INNOVATION_STRATEGY_v1.0.md) supplies provisional R&D references. This programme makes no claim of external review, scientific novelty or readiness to ship.

1. Establish simple controls and inspect their failures using artificial examples.
2. Review relevant literature, rights and potential harms. Freeze the hypothesis, meaningful effect, comparison, sample size rationale, split and stopping rule before confirmatory evaluation.
3. If authorised representative data becomes available, reserve unseen cases by property, source, household and time as appropriate. Keep near duplicates together. Estimate uncertainty with the independent sampling unit and disclose exclusions. Run an advanced method only against a frozen baseline.
4. Record negative and inconclusive outcomes. Require separate research, privacy and product review for any operational proposal. The runner has no database, model service, production import, deployment hook or remote output.

## Work records

| Ticket | Deliverable |
| --- | --- |
| KW-2701 | Research strategy and decision process above |
| KW-2702 | [Machine-readable experiment registry](../../evaluation/research/v1/registry.json) with six independent IDs |
| KW-2703 | [Hypothesis and protocol form](templates/hypothesis.md) |
| KW-2704 | [Literature review protocol](templates/literature.md) |
| KW-2705 | [Dataset register](../../evaluation/research/v1/dataset.json) and handling rules |
| KW-2706 | [Reviewed synthetic cases](../../evaluation/research/v1/cases.json) and [review limits](benchmark-review.md) |
| KW-2707 | R1-01 entity resolution |
| KW-2708 | R1-02 evidence fusion |
| KW-2709 | R1-03 cost prediction |
| KW-2710 | R1-04 preference ranking |
| KW-2711 | R1-05 household optimisation |
| KW-2712 | R1-06 structured explanation grounding |
| KW-2713 | [Replayable report](../../evaluation/research/v1/report.json) and reproduction instructions below |
| KW-2714 | [Robustness, calibration, disparities and suitability](findings-r1.md) |
| KW-2715 | [Internal asset and invention register](assets.md) |

## Reproduce KW-R1

Run from the repository root with Node 22 or later. The runner uses Node built-ins and does not require a dependency install. No credentials, remote services, personal records, model weights or network access are required.

```sh
npm run test:research
node evaluation/research/run.mjs > /tmp/kribwise-r1.json
cmp /tmp/kribwise-r1.json evaluation/research/v1/report.json
npm run evaluate:research -- fusion
```

Substitute identity, cost, ranking, household or explanation to replay one task. The full replay checks the committed reference bytes including the SHA-256 hashes of inputs and executable sources. Use a clean LF checkout. CI runs the offline test and replay command. No time, random numbers or machine paths enter the report. Preserve v1 unchanged. For a new study, copy the protocol into a new version, archive the methods and scorer, review the data and new hashes, then produce a separate report. Never refresh a snapshot simply to clear a failure.

The initial local run used Node v26.13.1 on macOS arm64 in a working tree based on 4ef7ae4. The report hashes identify the new files beyond that base. No training, external inference or model selection took place. Runtime and economic performance were outside the experiment. Existing [financial](financial-evaluation.md), [property](property-intelligence-evaluation.md) and [explanation](../testing/explanation-evaluation.md) evaluations remain separate and were not pooled with KW-R1.
