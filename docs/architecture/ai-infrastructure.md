# KW-105 · AI classification infrastructure

The comparison_question operation handles the original comparison assistant. [Grounded explanations](grounded-explanations.md) use the same provider and budgets. The model selects a topic and an optional weekly GBP ceiling. The browser filters, calculates, ranks and explains homes. No model tools, autonomous loops, property retrieval or arithmetic have been added.

## Request lifecycle

1. POST /api/comparison-question requires a bearer token and application/json containing exactly one nonblank string named question. [input.ts](../../apps/web/lib/server/ai/input.ts) checks declared and streamed bytes, UTF-8 and JSON. Supabase Auth verifies the token before any cache lookup or model call.
2. [comparison.ts](../../apps/web/lib/server/ai/comparison.ts) constructs a fixed instruction and schema. The allowed topics are weekly, contract, deposit, bills, journey, checks and unsupported. The response must contain only topic and weeklyLimit. A limit must be null or a finite number from 0 to 200000. Unsupported requires null.
3. [service.ts](../../apps/web/lib/server/ai/service.ts) checks an account-scoped cache, blocks nested classification via AsyncLocalStorage and reserves spend and rate capacity for each attempt. Cache hits do not consume capacity. They still require successful authentication.
4. [provider.ts](../../apps/web/lib/server/ai/provider.ts) implements AIProvider using the existing OpenAI Responses endpoint with strict JSON schema, store disabled, no tools and no redirects. Provider JSON is bounded at 65,536 bytes. Only a completed response with one message and one output text part can supply a classification.
5. One cancellation signal covers streamed input, authentication, ledger access, model requests and backoff. Only provider HTTP 502, 503 and 504 may retry, after 100 ms then 200 ms. Timeouts, invalid output, refusals, provider throttling and ambiguous network failures do not retry. The client retains its existing 16-second timeout.
6. All responses use Cache-Control no-store. The validated success shape remains unchanged. Unsupported is a successful classification. Failure leaves the current browser comparison and manual controls usable.

## Server configuration

See [the environment template](../../apps/web/.env.example). OPENAI_API_KEY is server-only. The existing Supabase URL and publishable key are required for account verification. Settings below have the prefix KRIBWISE_AI_. The chosen defaults are initial operating limits, adjustable before deployment.

| Suffix | Default | Meaning |
|---|---:|---|
| PROVIDER | openai | Registered provider adapter; unsupported values fail closed |
| MODEL | gpt-4.1-mini | Server-selected Responses model with structured output support |
| INPUT_USD_PER_M | 0.40 | USD per million input tokens |
| OUTPUT_USD_PER_M | 1.60 | USD per million output tokens |
| MAX_BYTES | 4096 | Total request bytes, 64–4096 |
| MAX_CHARS | 300 | Question length before trimming, 1–300 JS string units |
| OUTPUT_TOKENS | 100 | Maximum output tokens, 32–512 |
| TIMEOUT_MS | 12000 | Total request deadline, 250–12000 ms |
| RETRIES | 0 | Additional attempts, 0–2 |
| USER_RPM | 8 | Per-account attempts per rolling minute, 1–1000 |
| APP_RPM | 120 | Aggregate attempts per rolling minute, 1–10000 |
| USER_DAY_CENTS | 100 | Per-account UTC daily reservation ceiling in US cents, 0–1000000 |
| DAY_CENTS | 500 | Daily reservation ceiling in US cents, 0–1000000 |
| MONTH_CENTS | 5000 | Monthly reservation ceiling in US cents, 0–1000000 |
| HASH_KEY | API key fallback | Prefer an independent, high-entropy secret shared by all instances |
| REDIS_URL, REDIS_TOKEN | unset | HTTPS Redis REST endpoint and server-only bearer credential |
| DIR | OS temporary directory with a per-user subdirectory | Dedicated local SQLite directory on a single host |

The current default preserves the existing integration. [OpenAI's GPT-4.1 mini model page](https://developers.openai.com/api/docs/models/gpt-4.1-mini) lists the reference prices and marks the model deprecated. Review availability and rates before deployment. Changing MODEL requires both positive token prices with at most three decimal places. Invalid configuration disables paid classification. Model changes do not require editing application code.

## Shared ledger and budget policy

[ledger.ts](../../apps/web/lib/server/ai/ledger.ts) checks per-user and global rolling-minute counts plus daily and monthly UTC reservations as one admission decision. Every new attempt, including a retry, must fit all four limits. A reservation exactly at the threshold is accepted. Windows reset at UTC midnight and the start of each UTC month. Either budget set to zero stops new paid attempts. Stored classifications can still be served if valid under the current configuration.

The ledger counts integer billionths of a US dollar. It estimates input conservatively using UTF-8 bytes of the serialized classification job plus 512 for framing and reserves the maximum output. The cost in USD is (estimated input × input price + output cap × output price) / 1,000,000. Reservations stay charged for the period even after failure, timeout or a smaller actual response. This avoids double-spending or refunding an attempt that may have been billed. Telemetry estimates use reported token counts separately.

**These are application estimates.** They can stop requests early and cannot guarantee the provider invoice. Pricing changes, provider overhead, discounts, other API consumers and lost ledger state can change costs. Use independent provider-side spend monitoring and reconcile usage with billing.

### Deployment choices

- **Multiple instances or serverless** — configure both Redis settings with the same durable, non-evicting store and HASH_KEY across instances. Use separate databases per environment. The Redis REST service must support JSON command arrays and EVAL with sorted sets, integer counters and expiry. Each attempt uses one script call. Include network, command, storage and retention charges in planning. No provider was provisioned. An unavailable or partially configured store stops new calls. Never silently switch to a separate ledger during an outage.
- **One persistent machine** — use a private, writable directory shared by local Node processes on one disk. Node 22.24.0 was tested. Built-in node:sqlite is experimental in that runtime. BEGIN IMMEDIATE serializes reservations with a 250 ms lock wait. Use persistent storage for spend continuity. Temporary storage can reset on restart or cleanup. Detected Vercel or AWS Lambda environments without explicit storage fail closed. Do not use separate per-replica SQLite files for a shared budget.
- Synchronize clocks, prices and limits. Rotating the hash secret changes account keys. Changing the store without transferring current counters resets effective limits. Avoid overlapping deployments with inconsistent settings.

| HTTP | Behaviour |
|---|---|
| 400 / 413 | Invalid question, schema, media type or size |
| 401 | Missing or unverified session |
| 429 | Rate exhausted, Retry-After 60 |
| 502 | Model failure, timeout or invalid response |
| 503 | Missing configuration, unavailable ledger or budget_exhausted. No further paid dispatch while denied. |

## Verification and extension

Run npm run test:unit, npm run test:integration, npm run test:bundle and npm run test:e2e. Tests use mocked Auth and AI responses, temporary SQLite, mocked Redis REST and scoped browser fixtures. The hosted Redis service and its Lua execution require deployment verification. Test multiple replicas against one disposable ledger before enabling paid traffic.

For future operations, define a fixed operation identifier, minimal data contract, schema, validator and authorization check. Review the cache policy before using content that changes or has group permissions. Avoid using this classification cache for sensitive retrieval. See [AI data handling](../security/ai-data-handling.md).

## Contextual assistant orchestration

`/api/assistant` accepts only the Zod-validated `AssistantRequest` contract. Each request dispatches exactly one allowlisted server operation; model responses cannot choose tools, form loops or invoke another request. The read-only registry covers property intelligence, deterministic financial calculations, transport, community observations, comparisons, evidence retrieval, explanations and viewing checklists. Every registry entry constrains applicable topics and context identifiers; all property, comparison, profile and location-comparison reads are reauthorized by the server and RLS-backed sources. There are no write tools, SQL tools or arbitrary code tools.

Property and comparison evidence comes from the existing authorized housing context. Group comparisons remain group-scoped. A housing profile is included only when the caller provides its ID and expected version and the user explicitly opts in; the resolver verifies ownership and version and reads only profile ID, version and household type, never financial preferences or precise destinations. A location comparison is resolved only from the authenticated user's area comparisons. The assistant response separates claims, source metadata, canonical property cards, consent-eligible community observations, calculation records, context references and non-mutating suggested questions.

The server validates assistant output against `assistantResponse` and checks reference integrity: every material claim must cite returned evidence, citations must resolve, calculation versions must resolve to calculation records, and property cards must match the authorized property context. Unsupported or incomplete outputs fail closed. Deterministic explanations preserve explicit missing-information and abstention states.

The `financial_calculation` operation accepts optional, schema-validated `financialInput` and invokes the deterministic True Cost Engine directly. The model is not given the calculation input and cannot supply or alter the result. Inputs are caller-provided scenario data unless separately retrieved and authorized; they are not promoted to canonical property facts. The usual grounded housing explanation continues to label missing costs and affordability as unknown.

`AIProvider` separates provider calls from the operation service. `KRIBWISE_AI_PROVIDER` currently accepts `openai`; unknown providers fail closed rather than silently switching. The assistant endpoint streams retrieval status followed by one complete, Zod-validated result; the client discards incomplete or invalid responses. The internal explanation planner remains a bounded structured classification, not free-text generation. Provider SSE deltas, where used, are previews only and never become claims. Timeouts use the request's abort signal, transient retries remain limited to provider 502/503/504 responses, and failures fall back to the grounded deterministic explanation only where that behavior is explicitly enabled.

Reviewed knowledge uses jurisdiction- and date-filtered documents with curated concept aliases. Eligible public community observations use PostgreSQL full-text ranking and bounded concept expansion, with publication, property scope and explicit property-intelligence consent rechecked in the database function. Neither retrieval path sends retrieved content to the model. The current deployment has no approved embedding pipeline or pgvector dependency; see the [contextual assistant architecture](./contextual-assistant.md) for the retrieval trade-off and migration.

The existing model service applies configurable per-account and application rolling request limits, daily/monthly spend ceilings, output-token and timeout caps, and a bounded retry count. The per-account daily spend ceiling is the configurable paid-usage entitlement; basic deterministic explanations remain available without model dispatch. Cache keys are HMAC-scoped to the authenticated account, complete classification job and model configuration; authorization is still checked before cache lookup. Cache entries are short-lived and contain only validated classifications. Tool execution has no model-controlled dispatch and is bounded to one registry operation per HTTP request.

Structured `ai.usage` events record model attempts, outcome, latency, reported tokens, estimated cost and reserved cost. `ai.tool` events record the selected tool, outcome, latency, fixed invocation count, evidence count and attribution-quality counts. Events omit prompts, responses, account and property IDs, authorization data and raw upstream errors. They are emitted to server logs; deployment log access and retention must remain restricted and be configured separately.

Curated synthetic reliability cases live in `evaluation/reliability/v1/cases.json` and exercise financial unknowns, property evidence, community reports, tenancy wording, recommendations and adversarial content. They are regression inputs, not evidence of human-comprehension performance. Their metadata remains `pending_human_review` until a qualified reviewer signs off; do not describe the suite as human-reviewed before then. The machine-run explanation evaluation separately measures required facts, numeric accuracy, citation attribution, unsupported claims, actionability, latency and estimated usage cost.
