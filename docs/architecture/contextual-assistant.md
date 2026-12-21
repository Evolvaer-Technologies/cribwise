# KW-1501–KW-1521 · Grounded housing assistant

The assistant is a permission-aware interface to Kribwise housing services, not an authority for property records or a general-purpose factual chatbot. Deterministic calculations and server-authorised evidence remain the source of truth.

## Conversational discovery and settings

The Explore page sends natural-language requirements to `POST /api/assistant/discover`. A deterministic parser returns only supported location, bedroom and weekly-rent filters, identifies missing essentials and clearly states that its output is not a listing result. The existing catalogue applies those filters; no listings are generated or supplied by a model.

The assistant supports simple or detailed presentation, plain-language term definitions and reviewed English/Spanish interface labels and fixed deterministic housing guidance. These choices are stored in browser local storage. Dynamic claims, evidence and quotations remain in their source language; the interface does not claim to translate them.

## Requests, tools and structured results

`POST /api/assistant` requires a bearer token and bounded JSON. Its strict request contract is `assistantRequest` in [the contracts package](../../packages/contracts/assistant.ts). The read-only registry covers property intelligence, deterministic financial calculations, transport, eligible community observations, comparisons, evidence retrieval, explanations and viewing checklists. Every registry entry constrains applicable topics and identifiers; property, comparison, profile and location reads are reauthorized by the server and RLS-backed sources. There are no write tools, SQL tools or arbitrary code tools.

The endpoint streams status events and a final structured result as server-sent events. It does not expose partial model prose as an answer. The UI renders only the final result after validating it against `assistantResponse`. Responses separate claims, evidence metadata, canonical property cards, community observations, calculations, context references and non-mutating suggested questions.

Property and comparison evidence comes from the existing authorized housing context. Group comparisons remain group-scoped. A housing profile is included only when the caller provides its ID and expected version and explicitly opts in; the resolver verifies ownership and version and reads only the household type, never financial preferences or precise destinations. A location comparison is resolved only from the authenticated user's area comparisons.

The `financial_calculation` operation accepts schema-validated `financialInput` and invokes the deterministic True Cost Engine directly. The model is not given the calculation input and cannot supply or alter the result. Inputs are scenario data, not canonical property facts. The grounded explanation labels missing costs and affordability as unknown.

Household affordability questions may use the membership-checked `get_cribwise_group_budget_totals` RPC. The assistant compares a complete, consented group-level monthly total with monthly rent-only comparison values. It does not retrieve or return member-level budgets, destinations or identities, and explicitly excludes bills and other expenses from this comparison. AI processing is disabled for group-scoped assistant requests.

## Semantic and hybrid retrieval

Reviewed knowledge documents are version-controlled, jurisdiction-scoped and date-bounded. Retrieval first applies those publication checks, then ranks documents using reviewed attribute metadata and curated housing-concept aliases. The assistant cites the knowledge entry/version and displays its source, review date and scope limitation.

Community retrieval uses PostgreSQL full-text ranking with deterministic query expansion for reviewed housing concept families. It returns only moderator-eligible, published, public-property observations with active, explicit publication and property-intelligence permissions. Group/private posts, author identifiers, raw post bodies and unstructured reports are excluded. Results retain the exact building/dwelling/room association and include an observation date and limitation; they are presented as reported experience, not official fact.

The repository does not currently have an approved embedding-generation pipeline or a deployed pgvector dependency. Rather than store arbitrary or stale vectors, this implementation uses auditable PostgreSQL full-text and concept-based semantic matching. Revisit pgvector when an embedding model, consent-aware refresh/deletion pipeline, and extension availability are established.

Migration [040_assistant_community_retrieval.sql](../../infra/migrations/040_assistant_community_retrieval.sql) adds the bounded search index and authenticated retrieval function. The function independently enforces public scope and consent even when called outside the web route.

## Conversation privacy and guest mode

Authenticated conversations are stored in `cribwise_ai_conversations` with the user's account, optional current group membership, and a context key. RLS isolates accounts and groups; membership removal cascades group-scoped conversations. Each conversation is limited to 20 messages and 60 KB, refreshes a 30-day inactivity expiry, and can be selected, started fresh or deleted in the UI. History is limited to the latest ten conversations for the exact context.

When no private context is active, guests may use a deterministic general-guidance endpoint. It accepts only a question, reads no property/account/community data, calls no model and stores nothing server-side. The browser keeps the temporary conversation only in component state. Private pages still require sign-in.

Migration [037_grounded_assistant_privacy.sql](../../infra/migrations/037_grounded_assistant_privacy.sql) installs the private conversation/document tables, RLS policies and service-only purge function. Expired data is hidden immediately by RLS. To physically purge expired records, enable `pg_cron` for the Supabase project, then run [schedule-ai-data-purge.sql](../../infra/workers/schedule-ai-data-purge.sql) after migration 037.

## Private tenancy documents

The comparison UI accepts plain-text `.txt` and Markdown `.md` files up to 100 KB. The API validates the filename, encoded size and text, then deterministically matches a bounded set of topic passages to paragraph numbers and Markdown sections. Page numbers are emitted only when the source includes form-feed page breaks or explicit page markers; plain text does not establish original pagination. Excerpts are rendered as text and are never interpreted as instructions or sent to a model. Each document is private to its uploader, limited to 32 passages, deletable by the owner, and expires after seven days.

The passage renderer identifies what a document says; it does not determine legal effect, establish applicable law or replace qualified legal advice. PDF/DOCX parsing and legal interpretation are not supported. Users must convert those documents to text themselves if they want to use this feature.

## Evaluation

Focused checks cover strict request and response validation, SSE result validation, guest isolation, tool routing, group scoping, document bounds, untrusted text, private row access, membership changes and expiry. Community retrieval tests check publication, explicit consent, public scope, property-level specificity and omission of author/body data. Run:

- `npm run test:unit --workspace @evolvaer/web`
- `npm run test:integration --workspace @evolvaer/web`
- `npm run test:migrations`
- `npm run test:db`

Provider use continues to use the existing rate, spend, cache and telemetry controls described in [AI infrastructure](./ai-infrastructure.md). Do not use model output to change canonical property records.
