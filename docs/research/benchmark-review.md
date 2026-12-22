# Synthetic controls v1 — data review

Internal construction and consistency review, 22 December 2026. All 30 tuples were inspected against the rules below. Automated checks cover IDs, source consistency, label eligibility, score bounds and regression behaviour. No independent human adjudication, ethics approval or external licence review has occurred. Scope is offline software testing only.

## Dataset register and access

The [manifest](../../evaluation/research/v1/dataset.json) records provenance, permitted purpose, restrictions and retention. The command accepts registered task names only. It checks the versioned case digest before scoring. No records were drawn from existing user accounts, addresses, posts, tenancy documents, public listings or external providers. Synthetic outcomes and preferences are stipulated examples. They must never enter a property passport, customer report, production model or public accuracy claim.

A new source requires its own manifest, named custodian, collection and processing authority, evidence of permitted evaluation and derivation, separate training and redistribution decisions, geographic scope, access controls, sampling limitations, review date and retention deadline. Exclude unreviewed inputs. For personal data require privacy review, minimisation, an approved isolated environment, withdrawal and deletion lineage including derived outputs, and controls for small groups and differencing. This runner has no approved path for such data. If a source is withdrawn, suspend replay, locate derivatives by input hash, restrict or delete affected copies under the approved policy and document residual copies and any retraining decision.

## Case review and scoring conventions

Each row contains ID, standard or stress context, input and stipulated label. Only the input is passed to the method. Each task has two standard and three stress rows. Every row was visible during development. There is no held-out sample.

- **i1–i5** compare building and unit tokens. The first two cover identical and different units. Both units are missing in i3 and i4 with opposite latent truth. i5 has one missing unit. Exact equality can over-link absent units. Abstention counts against positive recall.
- **f1–f5** contain source and binary observation pairs. f1 and f2 are ordinary votes. f3 and f4 repeat consistent observations from one source to skew support. f5 has no votes and must abstain. Conflicting values within a source are excluded. A vote share is a diagnostic probability proxy.
- **c1–c5** encode monthly advertised rent, known charges or null, and an artificial final total in GBP minor units. c1 and c2 reconcile exactly. c3 lacks charges and falls back to rent alone. c4 and c5 retain deliberate under- and over-estimation. Missing charges do not establish zero liability.
- **r1–r5** contain rent in pence, travel minutes and an eligibility flag. Labels are synthetic preferred indices. r1 and r2 differ in price versus travel priorities. r3 excludes the cheapest option. r4 challenges the fixed penalty of 100 pence per minute. r5 has no feasible option. Agreement excludes infeasible sets. Coverage includes them.
- **h1–h5** contain eligibility and member scores on a 0–10 scale. h1 and h2 have dominant options. h3 and h5 illustrate unequal utility. h4 excludes the highest scores. Reference choices favour the minimum by construction. Assess utility trade-offs directly. Each household has equal weight. Both decision tasks break score ties by input order.
- **e1–e5** pair an evidence table with a proposed source, field and value. e1 and e2 match. e3 changes a number, e4 swaps a field and e5 lacks a citation target. Support requires exact equality across all three fields. These examples cannot assess prose quality, source truth or reader comprehension.
