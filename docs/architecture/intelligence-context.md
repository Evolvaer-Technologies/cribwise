# KW-702 · Intelligence context

The server-only entry point in `apps/web/lib/server/context/index.ts` builds a private explanation input. It does not invoke a model, publish records or introduce a new HTTP endpoint.

```ts
import { buildIntelligenceContext } from "@/lib/server/context";

const context = await buildIntelligenceContext(request, {
  propertyId,
  comparisonId,
  topic: "weekly",
  question: "How does the rent compare?",
  preferences: { consent: true, period: "month" },
}, trustedJurisdiction);
```

Supply the incoming bearer request and only the targets needed for this explanation. Property and comparison IDs are independent UUIDs. Supplying both does not establish a property match. The optional third argument is the applicable UK nation established by the server. Omit it when unknown or ambiguous. No nation is inferred from a question, currency or user profile.

## Access and privacy

The builder verifies the session through Supabase Auth using the publishable key. Anonymous users cannot build contexts. A Passport identity read checks property visibility. An owner-scoped library projection checks comparison access. All supplied targets must pass before detail reads begin. The same bearer token and RLS restrictions apply on subsequent reads. Access failures, invalid input, timeouts and unavailable dependencies return null. Consumers should present one generic unavailable state and never retry with elevated credentials.

Comparison lookup covers saved account comparisons marked `user_private`. Guest drafts, unclassified legacy records, group snapshots and demo examples are excluded. Only the comparison options, item ID and update time are fetched after authorization. An allowlist discards notes, names, addresses, contact details, URLs and images. The user's question is limited to 500 characters and used only for local topic selection. The only supported preference is a display period explicitly shared for this request. No income, saved preferences, workplace, shift schedule or personal affordability assessment is retrieved.

Keep contexts scoped to the current request. Do not cache, log, share with other accounts or send to a provider without separate authorization for that processing. The builder confers no publication or external processing rights.

## Interpretation

- Explicit topic takes precedence. Otherwise the first matching deterministic question rule in `topics.ts` wins. Unrecognised questions have no detail reads. ID-only requests default to weekly rent for comparisons or property checks for a property.
- Facts come from the Passport evidence section, which retains competing observations. The Passport RPC suppresses withdrawals and replaced revisions. The builder checks freshness, expiry, effective dates and future timestamps again. Differing structured values or a disputed claim flag potential conflict. Review units and dates before interpreting differences.
- Evidence IDs and revisions remain attached to each observation with source, observation and retrieval timestamps, verification, confidence and freshness. Unknown freshness stays explicit. The context timestamp records assembly time. The offer contract has no retrieval timestamp.
- Imported and community claims remain untrusted data. Only typed values and controlled labels are included. Other text becomes a withheld value with provenance. Never insert source data into instructions or execute it.
- Offers and numbered comparison options carry calculated rent amounts where the shared True Cost utilities can normalise them. The selected period defaults to monthly. Preserve the original price basis. A conversion cannot determine household size, contractual payment schedules, full living costs or availability. For contract questions, a saved weekly amount multiplied by the stated number of weeks gives a constant-rate rent subtotal. It excludes deposits, bills and payment schedule adjustments. Either missing input leaves the subtotal unknown. Private browser-only calculations are unavailable to this service.
- Only effective, published KW-701 knowledge can supply a definition, version and source references. Unknown jurisdiction or pending review leaves knowledge absent. Never fall back to a draft.
- Evidence reads up to three pages of 50 records, with access rechecked on every page. Offers read one page of up to 50 rows. Library and Auth responses have a 128 KiB limit. At most eight comparison options enter the result. JSON output is capped at 16 KiB UTF-8. Trimming prioritises conflicting evidence and removes whole records. A `partial_context` flag means additional evidence, options or offers may exist. Do not make exhaustive claims from a partial context.

## Verification

Run `npm run test:integration` for mocked Auth, RLS-filtered library and Passport responses. The tests cover rejected targets, topic relevance, reviewed knowledge, timestamps, opposing claims, privacy, consent, deterministic calculations and size limits. No live accounts or AI credentials are required.
