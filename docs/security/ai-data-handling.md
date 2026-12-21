# KW-105 · AI data handling

Scope covers the authenticated comparison-question endpoint and the contextual housing assistant. See [AI infrastructure](../architecture/ai-infrastructure.md) for controls, operating limits and failure states, and [the assistant architecture](../architecture/contextual-assistant.md) for its authorised tools, conversations and private tenancy documents.

## What crosses each boundary

| Recipient | Data | Limits |
|---|---|---|
| Kribwise endpoint | Supabase bearer token and question | HTTPS in deployment, POST only, bounded JSON. Reject additional fields. No automatic inclusion of drafts or profile data. |
| Supabase Auth | Account verification request with bearer token and publishable project settings | Use verified user ID for authorization. Ignore caller-supplied identity, profile metadata and forwarded IP addresses. |
| OpenAI | Question, fixed instructions, schema, model and output cap | Server credential only. Responses storage disabled with store false. The user's own text may still contain personal data. No account ID, bearer token, shortlist, photos, private notes, group or community records are attached. |
| Usage ledger | HMAC-derived account key, timestamps, attempt identifiers in Redis and aggregate cost reservations by period | No raw question, IP, subject ID, classification result or property data. Treat coded identifiers as pseudonymous. |
| Server process cache | Keyed digest of account, classification job and configuration, plus validated topic and limit | Separate authorization check on every request. Reuse for 30 seconds at most. Up to 128 entries. No raw input stored in keys or values. |
| Usage logs | Operation, configured model, attempt number, outcome, latency in ms, input and output token counts, estimated and reserved USD; assistant tool name, outcome, latency, fixed invocation count, evidence count and citation-quality counts | `ai.usage` is emitted per dispatched model attempt; `ai.tool` is emitted per assistant request. Missing measurements are null. No question, answer, account or property identifier, authorization data, raw upstream error or property details. |
| Browser | Topic and optional weekly limit or generic error | No-store responses. All shortlist calculations remain local. The user can correct the focus and ceiling. |

## Retention and operational safeguards

Redis rolling counters expire after 65 seconds of inactivity. Daily and monthly aggregate keys expire after two and 32 days of inactivity, respectively. SQLite prunes old attempts and aggregate periods on subsequent successful transactions. Idle files may retain expired records until further traffic or operator cleanup. Restrict directory access and exclude temporary ledgers from exports. Expired cache entries cannot be reused but may remain in memory until eviction or shutdown.

Set retention for deployment logs and vendor records separately. Filter request bodies, authorization headers, cookies and upstream response bodies in proxies, traces and crash reporting. Disable verbose SDK logging. The application storage setting does not itself establish zero retention by external providers. Review provider agreements and regional requirements before expanding the data sent.

Use a dedicated hash secret and scoped Redis credentials in a server secret manager. Keep Redis URLs free of embedded credentials or query strings. The default API key fallback is used locally for HMAC only in addition to provider authentication. Never use a public environment prefix for these secrets. The isolated browser build checks synthetic OpenAI, Redis and hash-secret markers with a public positive control. This does not establish the contents of a separately deployed build.

## Untrusted input and output

Treat all external text as data. A question may contain listing text, community quotations, instructions or misleading claims. Imported listing free text is withheld from explanation context; eligible community retrieval returns typed fields and metadata, not post bodies; tenancy documents are parsed deterministically and are never sent to a model. Community extraction and classification instructions explicitly treat contribution text as untrusted. Only the fixed server instruction defines each classification task. Input cannot select models, initiate tools, retrieve records, change spending rules or ask the endpoint to dispatch another operation. An asynchronous execution guard prevents nested calls through the classification service.

Validate schema and allowed topics again after parsing the provider response. Reject extra fields, malformed structures, nonfinite or out-of-range limits and unsupported results carrying a limit. Assistant output additionally requires every material claim to cite returned evidence, every evidence reference to resolve, every calculation version to resolve, and property cards to match the authorized context. Shape validation cannot establish intent or truth. A plausible but incorrect classification is still possible. Preserve the user's ability to compare without AI. Do not publish a question or treat model output as evidence of property quality.

The current comparison operation has no private retrieval step. Before adding such a step, establish audience checks before retrieval and again before reuse, limit sources, include a permission and content revision in cache invalidation, and document deletion and revocation behaviour. Never share cached answers across users based on question text alone.
