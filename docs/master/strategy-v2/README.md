# Kribwise product strategy V2 reconciliation

**Founder decision draft · 23 December 2026 · main at 8bfefde**

Recommend one England-first web pilot with three equally visible experiences. Discover helps people choose and monitor homes. Community lets them ask local questions and follow changes. Living gives them a private place to manage a tenancy and expenses. All three must work at the first public release. A private rehearsal can expose fewer capabilities.

**Delivery decision.** The smallest integrated scope fits the 455-hour planning envelope only at the reduced working estimate and with explicit scope amendments. Authorised listing updates, an approved local offer, staffed moderation and successful access tests are launch dependencies. A flag that hides a required journey cannot satisfy the public gate. If a dependency fails, continue a private beta or obtain a scope and schedule decision.

**Capacity decision.** Full D02 v2 P0 is estimated at 515 hours with reserve. The reduced 455-hour option keeps all twelve requested outcomes but does not satisfy every draft acceptance clause. Until amendments are approved the full draft remains the planning gate. See the [explicit exceptions](PRODUCT_REQUIREMENTS.md) and [sizing bridge](EXECUTION_ROADMAP.md).

## Proposed amendments

Read these as proposed changes to the named v1.0 sources. Existing requirements outside the stated slices retain their identifiers, acceptance obligations and existing behaviour. No workbook, archived draft, status field or production switch was changed.

| Source | Proposed revision |
| --- | --- |
| KW-D01 Master Product Blueprint | [Lifecycle, positioning and journeys](PRODUCT_BLUEPRINT.md) |
| KW-D02 Product Requirements Document | [Release boundaries and requirement deltas](PRODUCT_REQUIREMENTS.md) |
| KW-D03 Technical Architecture | [Reuse, boundaries and operational gates](TECHNICAL_ARCHITECTURE.md) |
| KW-D04 Master Development Backlog | [Evidence and traceability for all twelve capabilities](MASTER_BACKLOG.md) |
| Dependency Matrix | [Ordered prerequisites and blockers](../DEPENDENCY_MATRIX.md) |
| MVP Scope | [Minimum public release and scope trade-offs](../MVP_SCOPE.md) |
| KW-D05 Research and Innovation Strategy | [Research questions and methods](RESEARCH_INNOVATION_STRATEGY.md) |
| KW-D06 Commercial and Financial Plan | [Free scope, costs and economics](COMMERCIAL_FINANCIAL_PLAN.md) |
| KW-D07 Six-Month Execution Roadmap | [Capacity and sequencing](EXECUTION_ROADMAP.md) |
| Cross-product specification | [Community and Living journeys, data and acceptance](COMMUNITY_LIVING.md) |

## Evidence and limits

The blueprint source is docs/master/PRODUCT_BLUEPRINT.md inside Kribwise_Engineering_Starter_Kit_v1.0.zip. The unsuffixed Kribwise_*_v1.0.md drafts in docs/master supply D02–D07. The separate [D02 v2.0 draft](../Kribwise_PRODUCT_REQUIREMENTS_v2.0.md) is the current proposal for PRD-01–80 and R1a/R1b. Its 18 extensions are absent from D04 v1. D04 groups 62 PRD rows by workstream and sprint. It does not provide every individual ticket definition. The similarly named copies and spreadsheets are not additional backlogs. S1-01 is a brief. Its complete reconciliation was unavailable. The existing local S1-02 report records local checks and an outstanding disposable Supabase run. This review does not close either gate.

Repository evidence means a particular route, contract, migration, test or handler was found at this revision. It does not establish deployment, current data rights, production content, alert delivery, operational staffing or passing tests against the proposed release. This is a static review. No application tests or migrations were run. Paths in the technical documents are relative to the repository root unless explicitly shortened.

## Decisions requiring founder approval

1. Approve first-public R1b as all three experiences, with a single supported locality and web delivery. Confirm Chester first, then Liverpool and Greater Manchester only after coverage and engagement evidence.
2. Approve the D02 amendments, especially whether to accept the reduced R1b exceptions or fund the full P0 criteria. Link PRD-65–67 to KW-2101–2118. Assign its sprint in the authoritative tracker and confirm exact monitoring tickets before editing tracker rows.
3. Name the authorised listing source, rights reviewer, cadence and freshness threshold. Require explicit availability evidence. Approve the local offer, territory and editorial reviewer separately.
4. Assign moderator, independent appeal reviewer, support cover, incident owner and response targets. Approve retention and disclosure rules for profiles, group shares and contributor counts.
5. Protect the engineering allocation, identify non-engineering resources and defer paid and employer pilots if readiness slips. Decide whether to fund the downside case or move the date.
6. Approve consented research thresholds, public launch criteria and rollback authority after evidence review. No implementation, licence purchase, deployment or data collection is authorised by this proposal.

**Next decision after approval:** recover S1-01 outputs and review the S1-02 Supabase evidence first. No new implementation ticket is created here.
