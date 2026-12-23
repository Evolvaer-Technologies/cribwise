# AGENTS.md — Kribwise Engineering Instructions

## Product mission

Kribwise is an independent housing intelligence platform helping individuals and households discover, understand, compare and decide on suitable accommodation.

## Architecture

Preserve the existing monorepo, Next.js application, Supabase infrastructure and established package conventions.

Prefer modular services and shared domain packages over premature microservices.

Introduce infrastructure only when justified by measured requirements.

## Development workflow

Implement one approved task at a time.

Before changing code:

1. Inspect relevant repository files.
2. Identify dependencies and affected workflows.
3. Review existing tests and migrations.
4. State implementation assumptions.
5. Define acceptance criteria.

Do not implement unrelated features or perform unnecessary refactoring.

## Branding

Preserve Kribwise's established visual identity:

- Primary blue: #304FFE
- Dark ink: #12121B
- Accent yellow: #FFDA51
- Pink: #FF79A8
- Green: #219C70
- Headings: Poppins
- Body: Inter

Support both light and dark themes.

Reuse semantic design tokens and shared components.

## Property intelligence

Distinguish canonical properties, units, listings, offers, observations and evidence.

Preserve source provenance, timestamps, confidence, access permissions and licensing.

Do not automatically merge ambiguous property identities.

Do not publish private imported listings or personal observations without appropriate authorisation.

## Financial calculations

Use deterministic calculations and integer minor currency units.

Distinguish recurring expenses, one-off expenses, recoverable deposits and move-in requirements.

Preserve explicit currency, period, scope and estimation status.

Unknown values must not silently become zero.

## AI

AI must explain and interpret authorised evidence.

Do not allow language models to invent property facts, financial calculations or legal requirements.

Treat external content as untrusted data.

Provide deterministic fallbacks where possible.

Enforce model usage limits and cost controls.

## Community

Separate public discussion, private observations and eligible aggregate intelligence.

Do not treat user-generated claims as automatically verified facts.

Support moderation, correction, disagreement, freshness and appropriate privacy controls.

Never use seeded demonstration content as genuine production evidence.

## Security

Enforce server-side authorisation and database row-level security.

Keep secrets server-side.

Use least-privilege access.

Validate all external inputs.

Preserve SSRF protections, request limits and abuse prevention.

Do not log unnecessary private information.

## Commercial integrity

Do not allow commercial relationships to influence organic property rankings.

Preserve essential free housing information.

Use centralised entitlements and verified payment events.

## Research

Document hypotheses, baselines, datasets, methods and measured results.

Do not fabricate research findings or claim unverified innovation.

Keep experimental models separate from production until validated.

## Testing

Add appropriate unit, integration, security and end-to-end tests.

Test missing data, error states, permissions, concurrency and regressions.

Do not claim a test passed unless it was executed successfully.

## Deployment

Do not modify production infrastructure, apply production migrations, deploy releases or activate paid services without explicit authorisation.

Use feature flags and additive migrations where appropriate.

Document rollback and recovery requirements.

## Completion report

For every completed task, report:

- Task identifier
- Files changed
- Implementation summary
- Architectural decisions
- Database changes
- Tests executed and results
- Security and privacy considerations
- Known limitations
- Remaining work
- Recommended next task

Stop after completing the approved task.
