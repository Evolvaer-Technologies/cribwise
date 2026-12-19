# KW-701 · Housing knowledge maintenance

The catalogue contains general information only. It cannot determine liability, deposit entitlement, licensing, eligibility, affordability or legal rights for an individual. There is no automated publication, browsing, model call or user-data lookup at runtime.

## Initial editorial inventory

All 12 AI-assisted entries in `packages/intelligence/knowledge/v1.ts` received a source check on 19 December 2026. Human review is outstanding for every entry. The first review deadline is 19 March 2027. The dates describe the content lifecycle, not commencement dates of legislation. Coverage is deliberately conservative.

| Topics | Scope | Reference material |
| --- | --- | --- |
| EPC ratings | England and Wales | [GOV.UK certificate guide](https://www.gov.uk/buy-sell-your-home/energy-performance-certificates) |
| Tariffs, kWh, standing charges | Great Britain | [Ofgem unit prices and daily charges](https://www.ofgem.gov.uk/your-energy-supply/your-energy-bill/energy-price-cap-unit-rates-and-standing-charges) |
| Council tax bands | Great Britain | [GOV.UK council tax calculation](https://www.gov.uk/council-tax) |
| Deposits, tenancies, bills included, HMOs | England | [Deposits](https://www.gov.uk/private-renting/deposits), [tenancy agreements](https://www.gov.uk/private-renting-tenancy-agreements), [utilities](https://www.gov.uk/guidance/fees-you-can-charge-as-part-of-a-tenancy), [HMOs](https://www.gov.uk/renting-out-a-property/houses-in-multiple-occupation-hmo) |
| Water meters | England and Wales | [CCW water billing](https://www.ccw.org.uk/faq/how-is-my-water-bill-calculated/) |
| Broadband | UK | [Ofcom service selection](https://www.ofcom.org.uk/phones-and-broadband/saving-money/choosing-broadband) |
| Affordability terminology | UK | [MoneyHelper household budgeting](https://www.moneyhelper.org.uk/en/blog/everyday-money/create-a-household-budget-for-your-family) and Kribwise's own monthly affordability formula in `packages/contracts/true-cost/affordability.ts` |

## Review and release

1. Run `node packages/intelligence/knowledge/review.mjs` for the local inventory. Run `node packages/intelligence/knowledge/review.mjs deposits 1` for exact text, sources and content hash. Keep the catalogue, CLI and reviewer metadata server-side. Never accept catalogue entries or approval fields from HTTP clients.
2. Author a draft with a stable hyphenated ID and a positive integer version. Keep category and ID stable. Include a plain definition, explanation, concrete question, neutral misconception, relevant attribute keys and dated HTTPS sources. Display each misconception explicitly as a misconception. Avoid personal data, unqualified legal claims and live prices.
3. Verify claims against current primary sources for every listed jurisdiction. Record the check dates and move to `source_checked`. Escalate legal or financial implications to specialists even in technical topics. Correct the category or split mixed material before publication. Recheck immediately after guidance changes.
4. Obtain independent human approval in a reviewed pull request. Tenancy and tax require a legal reviewer, budget a financial reviewer and technical entries an editor. Record reviewer identity, role, approval date and durable review record in `approval.reviewer`, `role`, `approvedOn` and `reviewReference`. Copy the reviewed digest into `contentHash`. Set `status` to `published`. The approval must follow source checks and be no later than the effective date. If dates or wording change, repeat review. The digest catches edits. Reviewer authority and authenticity depend on repository review controls.
5. Append subsequent versions in the trusted catalogue, preserving published history. A newer draft leaves the active publication intact. A newer effective publication replaces the entire previous scope. Include all still-applicable jurisdictions or use a distinct regional ID and title. For urgent removal append a higher version marked `withdrawn` without approval, set its effective date and redeploy. Check deployed responses. Rolling back content can reintroduce withdrawn guidance.
6. Run `npm run typecheck` and `npm run test:unit` before release. Update the initial inventory assertions when promoting content. Retain synthetic approval fixtures exclusively in tests.

## Server retrieval

Use the server's current UTC date for live guidance and a trusted property jurisdiction. Reserve historical dates for internal review. Do not guess a nation from a UK-wide address.

```ts
import { housingKnowledge } from "@evolvaer/intelligence";

const context = {
  jurisdiction: "England" as const,
  asOf: new Date().toISOString().slice(0, 10),
};
const entry = housingKnowledge.lookup("epc", context);
const related = housingKnowledge.relevant({
  ...context, category: "energy", attributes: ["energy", "tariff"], limit: 3,
});
```

Lookup matches a complete ID or title after normalising case, hyphens and whitespace. Relevance counts distinct matching attributes, filters by optional category and breaks ties by ID. Category alone lists matching topics. No criteria yields no results. The default limit is five and maximum twenty. Results are copies without approval details. Never fall back to older versions after expiry, withdrawal or a scope change.

Until approval, consumers receive null or an empty array. Omit contextual help in that case. For available entries use the existing ExplainThis and RecommendedQuestions components. Keep the source names, links and general-information purpose visible. Review dates are exclusive deadlines. No user-facing routes or database changes are required.
