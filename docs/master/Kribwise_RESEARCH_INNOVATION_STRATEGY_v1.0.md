# Kribwise — Research and Innovation Strategy

**KW-D05 | v1.0 | Evolvaer | 20 December 2026 | Draft for approval**

## 1. Purpose and research question
Investigate whether evidence-aware, temporal and personalised housing intelligence improves the accuracy, reliability and usefulness of rental decisions compared with advertised rent, static filters and ordinary comparison tools. This is a hypothesis, not a demonstrated novelty or endorsement claim. England is the initial jurisdiction. KW-D02–D04 govern product scope, architecture and delivery. Preserve existing research IDs; reconcile the provisional R&D mapping below with the repository register before execution.

## 2. Research portfolio
Each experiment requires a preregistered protocol, lawful dataset, frozen baseline, held-out evaluation, error analysis, versioned artefacts and a decision to adopt, revise or abandon. Targets are provisional gates, not achieved results.

| Existing R&D reference | Research question / candidate method | Baseline | Evaluation / proposed gate | Stage |
|---|---|---|---|---|
| 001 | Extract attributed property claims using schema-constrained NLP and source spans | Regex and dictionary extraction | Precision ≥95%, recall ≥85%, numeric accuracy ≥98% | R2 |
| 002 | Resolve building, dwelling and room identity using scoped identifiers and conservative matching | Exact normalised address | Pair precision ≥98%; report recall, abstention and false merges | R0/R1 |
| 003 | Fuse corroborating independent observations with source and context weighting | Unweighted majority | Calibration, precision and coverage against adjudicated claims | R2 |
| 004 | Detect contradictions while distinguishing incompatible contexts | Exact value disagreement | Macro F1 ≥0.85; report false conflicts | R2 |
| 005 | Model housing costs using itemised deterministic scenarios | Advertised rent alone | 100% arithmetic fixtures; estimate error against actual costs | R1 |
| 006 | Track valid time, recorded time and expiry | Latest value overwrite | Historical reconstruction and invalidation fixtures 100% | R1/R2 |
| 007 | Explain evidence and calculations using structured templates and grounded generation | Raw data table | Claim provenance 100%; comprehension and error rates | R1 |
| 008 | Evaluate overnight and shift-specific transport feasibility | Single daytime journey | Feasibility precision/recall, duration error, unknown coverage | R2 |
| 009 | Learn explicitly confirmed preferences | Fixed user weights | Held-out pairwise agreement, user overrides, constraint violations | R2 |
| 010 | Represent uncertainty and missing evidence | Single point estimate | Interval coverage and width, abstention quality, calibration | R1/R2 |
| 011 | Optimise collective suitability subject to mandatory constraints | Mean individual score | Worst-member utility, Pareto efficiency, zero hidden constraint violations | R2 |
| 012 | Allocate shared expenses using agreed rules | Equal split | Exact penny conservation, budget violations, acceptance | R2 |
| 013 | Improve housing literacy with contextual explanations | Glossary | Correct answers to comprehension tasks and time to completion | R1 |
| 014 | Retrieve authorised evidence with structured and hybrid retrieval | Structured-only lookup | Recall@k, citation correctness, latency, zero unauthorised disclosures in tests | R4 |
| 015 | Detect material changes with thresholds and deduplication | Notify on every change | Alert precision, missed changes, duplicate rate | R3 |
| 016 | Link decisions with voluntarily supplied outcomes | No outcome feedback | Outcome completeness, decision regret and selection bias analysis | R2/R3 |
| 017 | Evaluate relocation suitability for shift-based workplaces | Distance-only ranking | Feasible return journeys and participant-rated usefulness | R3 |
| 018 | Forecast actual expenditure from comparable observations | Regional reference estimate | MAE, median absolute error, interval coverage on future periods | R3+ |
| 019 | Aggregate observations without exposing individuals | Unrestricted aggregation (synthetic only) | Suppression, differencing and withdrawal tests; utility loss | R2 |
| 020 | Allocate shared infrastructure costs | Flat allocation | Cost attribution reconciliation and sensitivity | R3 |
| 021 | Preserve recommendation neutrality under commercial incentives | Ranking without partner metadata | Identical ranking under commission changes; audit 100% | R3 |

## 3. Priority experiments and protocols
### E1 — Identity resolution (R&D 002)
Build a labelled set of 300 candidate pairs, including same-building/different-flat, repeated offers, aliases, missing unit identifiers and hard negatives. Two reviewers label independently; adjudicate disagreements. Split by building, not listing, to prevent leakage. Compare exact address with scoped identifier and conservative candidate scoring. Report confusion matrix, precision, recall, abstention and confidence intervals. Never auto-merge ambiguous matches; if sample size cannot support the precision claim, retain manual review. Record reversible merge lineage.

### E2 — True cost modelling (005, 010, 018)
Create at least 60 synthetic fixtures spanning weekly/monthly, unequal terms, included/capped bills, unknown values, council tax scenarios, refundable deposits, advance rent and shared costs. Compare integer-minor-unit outputs with independently calculated expected values. Require all deterministic fixtures to pass. For predictive evaluation, recruit consenting households and collect dated actual bills and occupancy context; separate direct debit from consumption and estimates. Use temporal and property-grouped holdouts. Compare rent-only and reference-tariff baselines on matched cost scope; report MAE in GBP, interval coverage and missingness. Do not claim forecasting superiority from synthetic fixtures.

### E3 — Evidence-backed explanations (007, 013)
Prepare 40 scenarios with known facts, contradictions, unknowns and adversarial listing text. Compare raw table, deterministic template and optional grounded LLM. Blind reviewers score factual support, numerical fidelity, uncertainty and actionable comprehension. Run a small counterbalanced usability pilot (target 20 participants); record comprehension, time and preference, with uncertainty and limitations. No unsupported material claims; any unauthorised disclosure blocks release. Keep deterministic fallback.

### E4 — Community claims (001, 003, 004, 019)
After moderation and consent controls exist, label at least 200 eligible or synthetic posts with claim spans, property scope, date, negation, source and uncertainty. Separate authors and properties across splits. Evaluate extraction precision/recall, numerical fidelity, entity attribution and contradiction classification. Test duplicate and coordinated submissions, contextual differences and withdrawal propagation. Synthetic results are engineering evidence only. Human review precedes public use until thresholds and representative real-data evaluation are satisfied.

### E5 — Shift-aware decisions (008, 009, 011, 017)
Use 50 synthetic or authorised journey scenarios including overnight shifts, DST, weekend service, missed connections, no return service and provider outage. Compare daytime routing and shift-aware routing against authorised timetable/manual checks. For preference experiments compare fixed weights with user-confirmed adaptation on held-out choices; never infer protected traits. Household scoring compares mean, maximin and Pareto alternatives, enforcing hard constraints first. Report coverage and trade-offs rather than a universal best algorithm.

## 4. Dataset governance
Maintain a dataset register with source, licence, purpose, lawful basis, consent where applicable, retention, access, geography, sampling, version and deletion lineage. Separate public official data, private user data, household data, eligible community observations and synthetic fixtures. Public availability does not establish redistribution or training rights. Private imports, chats, budgets and workplaces are not automatically research data. Use pseudonymisation, minimum necessary attributes, restricted access and approved retention; pseudonymisation is not anonymisation. Review small-group disclosure and differencing. Withdrawn data must be removed or restricted across derived artefacts where required; document model retraining or unlearning limitations before training. No external model training on customer data without appropriate authority and review.

## 5. Evaluation and reproducibility
Freeze protocol and split before evaluation; version code, data manifests, random seeds, dependency lockfiles, prompts, model versions, thresholds and outputs. Record denominators, confidence intervals where appropriate, subgroup/context error, missingness, latency and cost. Compare against simple baselines, not only other complex models. Report negative results and avoid tuning on the test set. Use synthetic fixtures for correctness and security; use representative lawful real data for empirical effectiveness. Zero observed leaks is a test gate, not proof of security. No deployment if hard financial, authorisation or provenance gates fail.

## 6. Competitive differentiation and prior art
Investigate property matching, temporal knowledge graphs, probabilistic record linkage, truth discovery, multi-criteria decision analysis, preference learning, routing and grounded generation. Maintain a dated literature and competitor matrix: method, capability, source, limitations, licence and Kribwise hypothesis. Compare existing property portals, comparison tools and relocation products through documented feature tests. Do not assert first-in-market or patentability before independent prior-art and legal review. Generic LLM integration, public datasets and UI are not defensible novelty alone.

## 7. Intellectual property and publication
Maintain founder contribution records, invention disclosures, Git history and experiment logs. Obtain written IP assignment and contractor terms; review open-source and dataset licences, trademarks and freedom to operate. Protect non-public matching rules, evidence fusion and datasets through access controls and appropriate confidentiality. Consider patent advice only for a specific potentially patentable technical contribution; do not publish enabling details before advice. Publish non-sensitive methods and aggregate findings where approved, including limitations. No customer data or trade secrets in public repositories. Legal ownership and patentability are unverified.

## 8. Six-month research roadmap
| Month | Deliverable | Gate |
|---|---|---|
| Jan | Register, prior-art review, identity protocol and fixtures | Data permissions and split approved |
| Feb | Identity evaluation and evidence provenance tests | Conservative matching gate or manual fallback |
| Mar | Cost fixtures and explanation benchmark | Arithmetic and provenance gates |
| Apr | Community protocol, synthetic extraction benchmark, consent review | No public automation without moderation |
| May | Shift-aware benchmark and preference pilot if capacity allows | Feasibility and privacy review |
| Jun | Reproducibility report, customer findings, next research decisions | Founder review; no unsupported claims |

Reserve a provisional 65 of the existing 455 effective engineering hours for research (not additional capacity): Jan 10, Feb 12, Mar 15, Apr 10, May 10, Jun 8. Prioritise E1–E3; E4–E5 are conditional. The earlier £1,200 research/pilot allowance is part of the £8,000 overall scenario: £400 participant incentives, £250 annotation, £200 data access, £150 evaluation compute, £200 contingency. These are assumptions, not approved expenditure or vendor quotes.

## 9. Evidence for innovation, viability and scalability
Innovation: dated prior art, hypotheses, baselines, reproducible results, founder contributions and demonstrated technical improvements. Viability: interviews, observed usage, willingness to pay, paid pilots and measured unit costs. Scalability: reusable modules, provider adapters, capacity tests, repeatable acquisition and credible hiring plans tied to revenue. Keep planned and achieved evidence separate. Endorsement is not guaranteed; confirm current criteria independently before submission.

## 10. Research operating model
Innovation & Research Lead owns protocols and technical execution; business founder validates commercial relevance; marketing founder recruits participants; domain founder supports annotation and interpretation. A second reviewer should approve dataset eligibility and release claims where possible. Proposed roles require founder approval. Maintain experiment cards with ID, hypothesis, baseline, dataset/version, metrics, gate, results, limitations, cost, owner, decision and artefact paths.

## 11. Codex handoff
Create research/README.md, research/registry.md, research/protocols/, research/datasets/manifest.md, research/benchmarks/, research/evaluation/ and docs/research/decisions.md only where existing equivalents do not exist. Reconcile R&D IDs with existing register and PRD/backlog. Begin with read-only audit and E1 protocol; do not train models, collect customer data, activate providers or modify production. Propose a bounded implementation task and wait for approval. Store synthetic fixtures separately from genuine observations. Never claim an experiment ran unless logs and outputs exist.

## 12. Open decisions and approval
Confirm research capacity, dataset access, annotation reviewers, participant recruitment, IP ownership, legal review, release thresholds and prior-art search. This document is a proposed strategy based on prior planning, not a completed literature review, repository audit, empirical study or legal opinion. Approve or revise before execution.
