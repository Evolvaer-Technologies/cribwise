# Frontend implementation inventory

| Area | State | Evidence |
|---|---|---|
| Discover and house search | Implemented | `apps/web/app/houses/`, published catalogue and synthetic fallback |
| Property Passport | Implemented | `apps/web/app/houses/passport-view.tsx`, history/evidence API projection |
| Compare | Implemented | `apps/web/app/compare/`, `apps/web/app/my-comparisons/`, financial and commute reuse |
| Groups | Implemented frontend | `apps/web/app/groups/`, live private group infrastructure, snapshots, votes and viewings |
| Community | Implemented preview | Public feed and private observations reuse existing infrastructure |
| Living | Feature-gated | `NEXT_PUBLIC_LIVING_ENABLED=true`, `apps/web/app/my-home/` |
| Budget and True Cost | Feature-gated | `NEXT_PUBLIC_TRUE_COST_ENABLED=true` and existing planner |
| Housing intentions | Implemented preview | `/intentions`, session-scoped mock adapter and existing profile reuse |
| Pulse Studio | Implemented preview | `/pulse-studio`, local draft/lifecycle/media simulation |
| Pulse Discovery | Implemented preview | `/pulse`, deterministic grouping and matching |
| Dynamic property details | Implemented preview | Property Pulse, provenance, status viewer and history |
| Saved and watching | Implemented preview | Shared saved references and account-scoped watch fixtures |
| Professional analytics | Implemented preview | `/professional-analytics`, mocked aggregate reports and suppression |
| Notifications | Live preferences plus preview work | Existing RPC centre; Pulse/watch presentation remains fixture-only |
| Mobile | Implemented core | Expo homes, Passport, compare, groups, viewing, Living-adjacent and Pulse preview |

Frontend implementation is complete for the controlled preview surfaces. Live backend persistence remains separate and authorisation-dependent.
