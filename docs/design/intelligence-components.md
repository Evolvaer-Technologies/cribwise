# Kribwise intelligence components

Open **Style guide → Explore intelligence components** at `/style-guide/intelligence`. The page uses synthetic content marked `data-origin="demo"`. It has no submission, analytics, provider or database integration. Its numbers illustrate presentation only.

## Foundations · KW-202 and KW-209

The repository did not include a separate KW-201 definition. The additive `--kw-*` roles in [the shared tokens](../../packages/design-tokens/tokens.css) follow the existing landing palette and root colour scheme. The appearance control switches light, dark or system. Keep theme selection at the root and avoid local theme state.

| Purpose | Implementation |
| --- | --- |
| Typography | One page h1, then section h2 and card h3. Use the level prop for deeper nesting through h6. Poppins 700 headings, Inter body, captions and tabular numerals. |
| Layout | kw-stack uses a 1rem gap. kw-grid fits as many 20rem columns as available, collapsing to container width on narrow screens. Panel padding scales from 1rem to 1.75rem. |
| Surfaces | kw-panel uses semantic surface, copy, muted and line roles. Use kw-action for pill controls. |
| Palette | Primary blue #304FFE, ink #12121B, yellow #FFDA51, pink #FF79A8 and green #219C70. Accent dots supplement text. Use the contrast-adjusted link role on dark surfaces. |

## Composition · KW-203 to KW-206

Import the public components from `@/app/intelligence`. Pass display-ready values. Components never infer missing prices, trust, permission, confidence, verification or age from other fields.

```tsx
import {
  IntelligenceSection, IntelligenceCard, IntelligenceSummary, InsightItem,
  IntelligenceMetric, PriceDisplay, EvidenceIndicator, ExplainThis,
} from "@/app/intelligence";

export function DemoCosts() {
  return <IntelligenceSection title="Demonstration only">
    <IntelligenceCard title="Example rent" tone="financial">
      <IntelligenceSummary>Fictional listing for layout review.</IntelligenceSummary>
      <PriceDisplay amount={850} period="month" />
      <IntelligenceMetric label="Deposit" value={null} />
      <InsightItem tone="caution">Check the deposit before signing.</InsightItem>
      <EvidenceIndicator source={{ type: "Listing", name: "Example advert" }}
        verification="Unverified" confidence="Low" freshness="Current" />
      <ExplainThis topic="the deposit" summary="A separate upfront payment."
        details="Ask when it is due and how it will be protected." />
    </IntelligenceCard>
  </IntelligenceSection>;
}
```

- IntelligenceCard and InsightItem accept information, financial, explanation and caution. IntelligenceMetric accepts numbers and formatted text. Send null for a missing metric.
- SourceReference displays a named source and only links credential-free HTTPS URLs. Only pass public, approved links without private query data. VerificationStatus and DataFreshness display separately supplied assessments. The combined EvidenceIndicator suppresses claims when a source is absent. Callers own the freshness policy and checkedOn display date.
- EvidenceDrawer holds additional references. Use ConflictingEvidence for differing claims and CommunityObservation for individual accounts. Never treat anecdotal information as verification.
- PriceDisplay, CostBreakdown, CostRange, SavingsIndicator, ContractCost, HouseholdCost and UpfrontCost format supplied non-negative GBP values. Use week, month or year for a rate. Omit the period for a total. Supply household or person explicitly. No conversion, summing, ranking or division takes place. Missing or invalid numbers stay unknown. Genuine zero is displayed. Ranges require both endpoints in order.
- ExplainThis combines a short summary with an optional ExplanationDrawer containing details and sources. ContextualHelp uses a native disclosure. TerminologyDefinition and RecommendedQuestions support definitions and follow-up prompts. The [complete example](../../apps/web/app/style-guide/intelligence/page.tsx) exercises every component.

## Navigation and states · KW-207 and KW-208

PrimaryLinks maps Homes to /houses, Compare to /compare, Community to /community, Budget to /budget and Account to /profile. The guest profile is available before login. Demo group opens /groups and Private groups opens /groups?private=1. The compact bottom bar retains its shortcuts. The full menu carries all primary destinations.

Use IntelligenceLoadingState for an insight in progress. InterfaceState accepts loading, empty, error, unavailable, partial and stale. Only partial and stale retain supplied child details. Provide a meaningful message and an optional working action. Use error for a failed operation that needs immediate attention. Other messages use polite status announcements.

## Accessibility and validation · KW-210

Native modal dialogs have a labelled title, initial focus on Close, native modal containment, Escape dismissal and focus restoration to their trigger. Use a descriptive trigger for each drawer. Inline help opens with Enter. Visible labels accompany status and caution indicators. Focus rings, wrapping layouts, 44px action targets and reduced-motion rules apply to the new controls.

Local Node 22.24.0 results on the isolated Chromium production build

| Check | Result |
| --- | --- |
| Typecheck, unit and component tests, integration tests | Passed, 74 unit/component and 93 integration cases |
| Playwright | 22 passed, including four cost-card image comparisons |
| axe, component gallery with inline help expanded, evidence drawer and explanation drawer | No violations in 12 scans across light/dark and 375px/1280px |
| axe, home, sample homes, compare, community, groups, login and signup | No violations in seven scans. Removed the two earlier exceptions after correcting heading order and the lowest-total link label. |
| Keyboard | Mobile menu, native disclosure, open, close, Escape and return focus passed |

Run from the workspace root with installed dependencies and the pinned Playwright Chromium shell.

```sh
npm run typecheck
npm run test:unit
npm run test:integration
npm run test:e2e -- --forbid-only
```

The visual fixtures live under `apps/web/tests/e2e/visual/browser.spec.ts/`. Inspect differences before accepting deliberate changes with `npm run test:e2e -- --grep "demo components" --update-snapshots=changed`. The snapshots cover the representative rent card. Other examples are covered by layout, interaction and accessibility checks. Chromium automation does not establish screen reader usability, full WCAG compliance or identical rendering on other platforms. Test VoiceOver, TalkBack, keyboard zoom and other browser engines during release review.
