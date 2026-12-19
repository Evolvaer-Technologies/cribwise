# KW-704 · Grounded explanations

Send an authenticated JSON POST to `/api/explanations` with the Supabase bearer token. The request limit is 4096 bytes. A comparison request can look like this.

```json
{
  "context": {
    "comparisonId": "00000000-0000-4000-8000-000000000002",
    "question": "Compare the rent and explain the trade-offs",
    "topic": "weekly",
    "preferences": { "consent": true, "period": "week" }
  },
  "allowAI": true
}
```

Use the [KW-702 inputs](intelligence-context.md). Supply an explicit topic when a question spans multiple topics. The monthly display default applies unless the user shares a period. The endpoint rejects supplied facts, account IDs and jurisdiction. Server integrations with independently established jurisdiction can call `explainHousing(request, context, { jurisdiction, allowAI })` to include currently reviewed KW-701 definitions and references. Without a trusted nation, applicable guidance remains unavailable.

Every successful response contains a title, summary, supportingFacts, personalImplications, uncertainties, recommendedQuestions, evidenceIds, knowledgeReferences and mode. Display uncertainties alongside the summary. Observation keys include revision, saved option keys include position and snapshot time, and offer and identity records use their IDs. Calculated rent includes the calculation version. These references are scoped to this request. An inaccessible target makes the whole request unavailable. Responses are private and uncached.

## Provider boundary

Only set allowAI after the user agrees to external processing. It defaults to false. Routine requests use local statements. For comparisons, conflicts or personal implications, the optional provider can prioritise a lead and a paired implication and question. It receives controlled topic, intent and fact categories, which may indicate bill coverage or disputes, and fixed advice choices. Raw questions, free text, prices, addresses, user identifiers and source identifiers stay out of the provider request.

Only current F and A aliases are accepted. Extra fields, arbitrary prose, unknown aliases and numeric edits invalidate the whole plan. The server renders amounts from the current calculations and checks their version, period and value against the referenced option or offer. It includes all warnings independently of the plan. No eligibility decisions are produced.

KW-105 caches validated aliases for 30 seconds under a user-specific digest of the job and configuration. Auth, access, evidence retrieval, knowledge review and rendering run again for each request. The shared ledger reserves each paid attempt against account and application limits. Missing keys, invalid results, admission denials and provider errors return deterministic explanations. See [AI infrastructure](ai-infrastructure.md) for configuration.
