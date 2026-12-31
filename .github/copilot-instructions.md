# Kribwise Engineering Instructions

## 1. Product context

Kribwise is an intelligent housing and living ecosystem comprising property discovery, property comparisons, affordability intelligence, household groups, Community, Living, property passports, Kriby, professional property management and Pulse.

Pulse is an additional feature, not a replacement for existing functionality.

Preserve all established product capabilities.

## 2. Technology and architecture

- Next.js web application.
- React Native and Expo mobile application.
- TypeScript.
- Supabase and PostgreSQL.
- Existing shared packages, design tokens, service contracts and business logic.
- Modular architecture with clear feature boundaries.

Inspect the actual repository before making architectural assumptions.

## 3. Development strategy

Follow the frontend-first, backend-last development strategy.

Until Phase 09 is explicitly authorised:

- Do not introduce new production backend infrastructure.
- Do not create or apply database migrations.
- Do not modify production database schemas.
- Do not weaken existing authentication or authorisation.
- Do not replace functioning backend integrations with mock implementations.
- Use isolated mock adapters for unavailable backend capabilities.
- Document all deferred backend requirements.
- Maintain production-compatible service interfaces.
- Keep unfinished functionality behind appropriate feature flags.

Backend implementation will take place after frontend consolidation and before full platform validation.

## 4. Repository awareness

Before implementing any task:

- Inspect relevant files and existing functionality.
- Identify reusable components, hooks, services and contracts.
- Review existing architectural decisions.
- Identify dependencies and potential regressions.
- Verify whether the requested functionality already exists.
- Produce an implementation plan.

Never assume a feature is missing simply because it appears in a task specification.

## 5. Implementation standards

- Preserve existing working functionality.
- Prefer modular, maintainable and reusable implementations.
- Avoid unnecessary dependencies.
- Avoid duplicate components and business logic.
- Maintain strict TypeScript compatibility.
- Follow existing naming and directory conventions.
- Reuse canonical property identifiers.
- Maintain account-scoped state.
- Support web and mobile where applicable.
- Preserve the existing design system and themes.
- Implement responsive, accessible interfaces.
- Include loading, empty, error and permission states.
- Handle failed requests and optimistic update recovery.

## 6. Pulse-specific requirements

- Pulse statuses belong to properties rather than social profiles.
- Do not introduce a social follower or friendship graph.
- Use structured property attributes and housing intentions.
- Default status visibility is seven days, subject to earlier invalidation.
- Saving a property must not depend on the continued existence of a status.
- Active statuses must be accessible from property details.
- Distinguish temporary content from permanent property information.
- Preserve historical group decisions.
- Do not expose private tenant requirements to professional publishers.
- Keep matching explainable and configurable.

## 7. Security and privacy

- Never expose secrets or service-role credentials.
- Never bypass existing security controls.
- Do not treat frontend role checks as sufficient authorisation.
- Preserve account and household isolation.
- Do not expose private budgets, housing intentions or viewing histories.
- Do not present simulated data as genuine production data.
- Do not perform destructive operations without explicit approval.

## 8. Testing

For every implementation:

- Run relevant type checks.
- Run relevant lint checks.
- Run affected unit and integration tests.
- Run browser tests where applicable.
- Check existing functionality for regressions.
- Report actual results.

Never fabricate test results or claim that unexecuted tests passed.

## 9. Scope management

Implement only the currently authorised development phase.

Do not automatically proceed to subsequent phases.

Do not undertake unrelated redesigns or large-scale refactoring.

Do not automatically commit, push, merge or deploy changes without explicit authorisation.

If a prerequisite is missing, document the blocker.

## 10. Completion report

At the end of each task, provide:

1. Executive implementation summary.
2. Functionality implemented.
3. Existing functionality reused.
4. Files created and modified.
5. Architectural decisions.
6. Tests executed and actual results.
7. Known limitations.
8. Outstanding issues.
9. Deferred backend dependencies.
10. Security and privacy considerations.
11. Acceptance criteria status.
12. Recommended next phase.

Update the relevant project documentation.

The objective is to build a coherent, secure, scalable, maintainable and commercially viable platform.