# FE-1.7 · Community frontend completion

Phase 1 design is frozen for integration. Production approval remains open.

| Area | Frontend evidence | Verification boundary |
| --- | --- | --- |
| Feed and discovery | f052d72 and b282441 cover empty states, local search, topics, area pages and membership filters | Chromium preview plus mocked repository tests for join, follow, access failure and retry |
| Posting | dd95799 and FE-1.7 cover editable dictation and room controls | Simulated speech. Live composer defaults to anonymous and the feed keys drafts by account and group. Component tests exercise private text disposal on room change. |
| Discussions | adf0116 covers thread navigation and unsent replies | Sample replies in Chromium and mocked parent visibility tests |
| Contributors | 5cb309a covers alias previews and personal impact | Component tests cover account change and invalid counts. No inferred reach or public impact totals. |
| Safety | b20cf63 covers reporting and appeals | Component coverage with simulated permissions and responses |

## Final checks

- npm run typecheck passed. npm test passed 803 tests across 111 files.
- In apps/web, Playwright with grep 'community|Community|compact directory|mobile example replies|sample room picker' initially passed 10 and failed two new checks on duplicate main landmarks. Replacing the directory's inner main with a div preserves the shell landmark. The sample composer also disables Edit rooms during dictation.
- Rerun passed all 12 Chromium tests including axe on /community. Feed, discovery, M14 and following passed single-main, overflow and Kriby visibility checks after scrolling at 320, 390, 768, 1024 and 1440 pixels in both system colour schemes. Navigation clearance was checked wherever visible.
- Isolated build with no live Supabase connection. Catalogue 503 logs occurred in this fixture environment. No database, service or deployment changes.

## Open integration gates

Verify authenticated reads, revoked group access, anonymous projections, private photo storage and deletion, moderation permissions, appeals and impact attribution against governed staging data. Photo validation was reviewed in code only. Sample drafts stay local and can be retargeted between simulated audiences. Never connect the sample composer to live writes. Confirm real microphone permission, cancellation and screen reader behaviour on physical devices including iOS Safari.

Next proposed work is FE-2.1 My Home dashboard after approval.
