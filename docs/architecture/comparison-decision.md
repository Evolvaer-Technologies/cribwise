# Advanced comparison decision engine

`apps/web/lib/comparison-decision.ts` provides a deterministic, client-safe
decision engine for the current comparison flow. It augments the existing
weekly/contract cost table rather than replacing draft persistence, guest
comparisons, the saved-comparison view, or group votes.

## Attribute and evidence contracts

`comparisonAttributeRegistry` defines each supported value's type, canonical
unit, unit aliases, eligible property levels, objective direction, and materiality.
Observations preserve known, unknown, conflicting, and not-applicable states,
along with source, verification, observation time, and freshness. Normalisation
is versioned as `housing-normalisation-v1`; score and trade-off results identify
both that version and `comparison-decision-v1`.

Adapters accept the existing Property Passport and True Cost result contracts,
the Location Intelligence `CommuteEstimate`, and Passport facts sourced from
Community Intelligence. Weekly monetary values are normalised to minor units;
True Cost uses the complete monthly value only when the expense inventory is
complete. Routed travel cost and annual travel duration are admitted only for
available journeys. Community evidence is available for coverage and provenance
but is not a suitability or Pareto objective; report count cannot lower a home's
organic score.

Both the sample comparison board and saved guest/account comparisons adapt their
listing facts into the same engine. Saved comparisons also use the selected
housing profile's hard constraints, weighted preferences, private financial
limits, and destination schedules. A commute estimate affects the decision only
while its planner result is available in client state; route details are not
stored. Incomplete saved cost details leave financial checks unknown rather than
being treated as a complete True Cost result.

Saved comparison options do not currently have canonical property IDs, so the
saved-comparison view does not infer a Property Passport association. Passport
and Community Intelligence adapters remain available for candidates with an
explicit canonical identity; report volume is never a ranking input.

## Evaluation

Mandatory constraints are evaluated independently as satisfied, violated,
unknown, or not applicable. Conflicting observations remain unknown for a
constraint and are called out as conflicts; missing facts never become compliant.
Weighted criteria use only known, applicable values and return each criterion's
normalised fit, weight, provenance, and freshness. Invalid or contradictory
preference configuration returns validation errors and no score. Unknown
preferences are excluded from the score denominator and counted explicitly.

Evidence coverage is a separate measure over material comparison attributes.
It reports missing, conflicting, and stale facts and offers bounded verification
questions. It never directly changes suitability.

Trade-off analysis uses explicit numerical preference objectives when available,
otherwise shared numeric objectives with usable observations. Pareto dominance
requires comparable values on every selected objective. Missing information
therefore prevents a false declaration of dominance; the engine returns the
non-dominated options and reports when there is insufficient evidence or a
genuine trade-off instead of forcing a winner.

Commercial relationships are not inputs to the registry, score, or Pareto
analysis. The engine is deterministic; explanatory text may describe its results
but an LLM is not used to calculate rankings.

## Validation

Run `npx vitest run tests/unit/comparison-decision.test.ts`,
`npm run typecheck`, and `npm run test:e2e -w @evolvaer/web -- --grep
"guest can create a temporary housing profile"`.
