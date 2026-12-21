# KW-1501–KW-1518 · Grounded housing assistant

The assistant reuses the provider-independent AI adapter, explanation contracts and authorised context builder. It is an explanation and checklist interface, not an authority for property records or a general-purpose factual chatbot. Deterministic calculations and server-authorised evidence remain the source of truth.

## Request and tool boundary

`POST /api/assistant` requires a bearer token and bounded JSON. Its strict request contract is `assistantRequest` in [the contracts package](../../packages/contracts/assistant.ts). The only tools are `explain_housing` and `viewing_checklist`. Both dispatch through [tools.ts](../../apps/web/lib/server/ai/tools.ts) to `explainHousing`; the checklist tool fixes its topic to viewing checks and cannot enable AI prioritisation.

The context builder re-verifies the bearer token and reads property and comparison records using the caller's RLS token. Household comparisons are selected by both comparison and group IDs, so group membership and record access are checked by the database on every request. It returns evidence-backed explanations validated by the shared [response schema](../../packages/contracts/explanation-response.ts). Responses are private and non-cacheable.

The model is optional and disabled by default. When explicitly enabled for a normal explanation, the existing planner receives only a server-generated topic, an inferred intent alias, and controlled fact/advice aliases; it selects IDs but cannot return prose, calculate, call tools or retrieve records. The user's free-text question, property identifiers, prices, addresses, conversation history and uploaded documents are not submitted to the model. The server renders the final answer against the current authorised snapshot. Deterministic explanations do not require a paid model.

## Conversation privacy

Authenticated UI turns are stored in `cribwise_ai_conversations` with the user's account, optional current group membership, and a context key for the property/comparison/topic. RLS isolates accounts and groups; membership removal cascades group-scoped conversations. Each conversation is limited to 20 messages and 60 KB. Updates refresh a 30-day inactivity expiry. Users can delete their own conversation from the UI.

Migration [037_grounded_assistant_privacy.sql](../../infra/migrations/037_grounded_assistant_privacy.sql) installs the tables, RLS policies and service-only purge function. Expired data is hidden immediately by RLS. To physically purge expired conversations and documents, first enable the `pg_cron` extension for the Supabase project (Database → Extensions), then run [schedule-ai-data-purge.sql](../../infra/workers/schedule-ai-data-purge.sql) after migration 037; it schedules a daily purge as `service_role`. The SQL checks both prerequisites and reports a clear error if either is missing. Review the deployment's database scheduler and retention policy before enabling it.

## Private tenancy documents

The comparison UI currently accepts plain-text `.txt` and Markdown `.md` files up to 100 KB. The API validates the filename, encoded size and text, then deterministically matches a bounded set of topic passages to paragraph numbers. Excerpts are rendered as text and are never interpreted as instructions. No uploaded content is sent to a model. Each document is private to its uploader, limited to 32 passages, deletable by the owner, and expires after seven days.

The passage renderer identifies what a document says; it does not determine legal effect, establish applicable law or replace qualified legal advice. PDF/DOCX parsing and legal interpretation are not supported.

## Evaluation

Focused checks cover strict request and response validation, tool routing, group scoping, document bounds, untrusted text, private row access, membership changes and expiry. Run:

- `npm run test:unit --workspace @evolvaer/web`
- `npm run test:integration --workspace @evolvaer/web`
- `npm run test:migrations`
- `npm run test:db`

Provider use continues to use the existing rate, spend, cache and telemetry controls described in [AI infrastructure](./ai-infrastructure.md). Do not use model output to change canonical property records.
