# S1-01 · Master repository reconciliation

**23 December 2026 · Decision requested — keep R0 open.** Local builds and regression suites support continued validation. Exact-revision disposable Supabase evidence is still missing. R1a requires authorised data and R1b additionally requires a staffed, funded and tested lifecycle pilot. No release or schema change is authorised.

## Scope and authority

Inspected main at 8bfefdeed2250cad449f77c4b74afe862cbcec55, one commit ahead of the local origin/main reference. No fetch. The initial tree contained a pre-existing modified docs/.DS_Store and untracked AGENTS.md, docs/audits/S1-02.md, master v2 PRD, backlog, five specifications, dependency and MVP drafts, strategy-v2 and workstream reports. Preserve them. The local documents are needed to reproduce this assessment.

Read [root instructions](../../AGENTS.md), [nested instructions](../master/AGENTS.md), [PRD v2](../master/Kribwise_PRODUCT_REQUIREMENTS_v2.0.md), [backlog v2](../master/Kribwise_MASTER_BACKLOG_v2.0.md), [S1-01 brief](../master/S1-01.md), [previous audit](kribwise-technical-audit.md), [S1-02](S1-02.md), [D04 v1](../master/Kribwise_MASTER_BACKLOG_v1.0.md), [strategy crosswalk](../master/strategy-v2/MASTER_BACKLOG.md) and [execution plan](../master/strategy-v2/EXECUTION_ROADMAP.md). Use the supplied v2 requirements as the requested planning baseline despite draft headers. The expanded assignment supersedes the older 62-row count.

The [architecture amendment](../master/strategy-v2/TECHNICAL_ARCHITECTURE.md) and [standalone D03 v1](../master/Kribwise_TECHNICAL_ARCHITECTURE_v1.0.md) were available. No standalone Master Technical Architecture v2.0 was located in the working documents or inspected starter material. The starter architecture header says v1.0. Confirm ADR-011–013 and document authority before approving architecture-dependent changes.

Reconciled [Community](../master/Kribwise_COMMUNITY_ENGINEERING_SPEC_v2.0.md), [Living](../master/Kribwise_LIVING_ENGINEERING_SPEC_v2.0.md), [Rewards](../master/Kribwise_REWARDS_GROWTH_ENGINEERING_SPEC_v2.0.md), [Retention](../master/Kribwise_RETENTION_INFRASTRUCTURE_SPEC_v2.0.md) and [Local Commerce](../master/Kribwise_LOCAL_COMMERCE_ENGINEERING_SPEC_v2.0.md) with the five source reports linked in [traceability](../master/TASK_TRACEABILITY.md). The identifier ledger preserves 80 parents and 68 overlapping references, comprising 15 CE, 14 LE and 13 each RG, RI and LC. Do not sum them as separate implementation tickets.

## Inspection findings

| Boundary | Evidence and limits |
|---|---|
| Workspaces | Root npm workspaces contain apps/web (Next.js) and apps/mobile (Expo), packages/client, contracts, design-tokens, intelligence and property-core. Retain @evolvaer package identities, cribwise_ and kw_community names, existing semantic tokens, Poppins/Inter, light/dark and legacy routes. |
| User surfaces | Counted 36 page.tsx and 24 route.ts entries under apps/web/app. /houses, /compare, /create, /saved, /my-comparisons, /c/[publicId], /budget and /groups coexist with /community, /my-home, /notifications, /relocation, /developers and restricted /admin. Pages and build output prove reachability only under their own guards. |
| Identity and isolation | account-session.tsx, onboarding/profile.tsx, 001–004, 029–033 and 081–093 distinguish library, group, session and privileged access. Recheck group removal, hidden fields, RPC grants, storage, cache and account deletion under real Supabase roles. Never trust editable metadata. Admin AAL2 and permission checks need effective-role evidence. |
| Discover and intelligence | /api/extract uses guarded listing fetch and quotas. /api/properties, /api/true-cost, /api/explanations and /api/assistant use existing property, financial and evidence boundaries. Check unknown amounts, inclusion scope, source licences, AI budgets and deterministic fallback. 005–010, 019–028 and 098 supersede older assumptions that identity and enrichment must start from scratch. |
| Lifecycle | The 18 December audit's missing community infrastructure finding is stale. PersistentFeed, 012–018 and moderation 087 coexist with local questions and sample fallback. /examples, community sample=1, unavailable configuration and group fixtures cannot supply real activity. Living 071–080 includes household allocations and query-time reminders. Personal budgeting, schedule cancellation, CE-09 delivery and genuine downstream impact remain unproven. |
| Operations and commercial | 008 and 041–043 provide database jobs and change events. No approved recurring listing source identified. 044–070 cover entitlements, business tenancy, external API and referral partners. /api/commerce/webhook and /api/partners/events are distinct from a merchant code service. 094–097 provide growth contracts and invites without two-sided reward qualification. 099–102 include mobile and jurisdiction work. No production operation inferred. |
| External services | [Provider register](../architecture/provider-licensing-register.md) and [partner controls](../architecture/partner-ecosystem.md) require explicit approvals. Separate EPC, council charges, tariffs, monitoring, merchant and channel rights. Supabase auth/storage, shared quotas, AI, maps/transport, payment, email and device providers were not contacted for verification. Missing integrations must degrade safely. |
| Delivery | .github/workflows includes web, database, dependencies, mobile, smoke and stage-release YAML. Inspect scripts/stage-release.mjs and docs/deployment before release. CI definitions establish intent only. Existing workflow checks include coverage, browser, migration, recovery, role boundaries and staging revision verification. No remote CI status obtained. |

## Verification ledger

Node 26.13.1 and npm 11.20.0 locally. CI pins a different Node version. Inspected manifests, apps/web/vitest.config.mts, Playwright config and tests/browser-server.mjs. Vitest excludes live suites. The build harness uses a clean copy with controlled fixture settings. No credentials or production data were required.

| Command | Current observation |
|---|---|
| npm run typecheck | Exit 0. Next route type generation and web TypeScript passed. |
| npm run test | Exit 0. 714 passed across 102 files. 102 localStorage warnings. |
| npm run test:mobile | Exit 0. TypeScript and 19 tests in five files passed. No device testing. |
| npm run check:openapi | Exit 0. Module type warning for external-v1.ts. |
| npm run test:research | Exit 0. All six experimental reports matched on replay. |
| npm run test:infrastructure | Exit 0. Nine tests passed with synthetic release and delivery inputs. |
| npm run test:bundle | First compile stalled in sandbox. After targeted termination the incomplete scan exited 1 with missing publishable control. Same isolated command outside sandbox exited 0, 38 static pages generated and 60 assets checked. Public control present and no privileged markers detected by that scan. |
| npm run test:e2e -- --update-snapshots=none | First sandboxed server timed out after 150 seconds, exit 1. Isolated retry outside sandbox passed 38 Chromium tests in 20.1 seconds, exit 0. Catalogue 503s exercise unavailable fixture paths. Snapshot writes disabled. |

Static work used git status -sb, git rev-parse HEAD, git log, git diff --stat, ls, find, rg, head, sed, cat, wc and Python standard-library parsing of planning documents and archive listings. Initial docs/planning and an attempted vitest.config.ts path were absent. The actual config is .mts. Sandbox process listing was denied. A scoped retry identified the stalled build and SIGTERM allowed its cleanup. No cause for the compile stall was established. Document checks passed for both 148-ID sets, status vocabulary, all 50 local links, estimate sums and numbered migration continuity from 001 to 102. A topological sort of the numeric parent dependencies returned all 80 requirements. This checks explicit edges only.

No install, migration, database suite, live auth/property test, paid service, remote audit, staging run, deployment, production access or push. The earlier S1-02 records seven migration and 147 database checks on retry against local infrastructure. Those historical results do not establish the disposable Supabase job or current production security. Independent accessibility, load, grant inspection, restoration, provider rights and moderation coverage remain gates.

## Reconciliation decision

[Implementation status](../master/IMPLEMENTATION_STATUS.md) records 46 In progress, 32 Blocked, 64 Deferred, one Ready and five Verified read-only reports. No product parent is marked Verified. [Task traceability](../master/TASK_TRACEABILITY.md) preserves confirmed sprint ranges and flags adjacent mappings. Exact historical ownership remains unresolved where no ticket definition was recovered.

[Dependency matrix](../master/DEPENDENCY_MATRIX.md) resolves release inversions and shared ownership. [MVP scope](../master/MVP_SCOPE.md) preserves all ten P0 extensions and twelve journeys. Remaining planning estimate is 546 hours against 455 including protected research and contingency. The range is 437–744. Approve additional time or capacity, confirm architecture and rights, and name moderation, appeal, scheduler, merchant support and privacy owners before committing a public date.

**Next proposed task** — [S1-02 evidence closeout](../planning/NEXT_TASK.md). No feature implementation. This change is documentation-only. To roll back, restore the prior two local planning drafts and remove only the four new reports after review. No database rollback applies.
