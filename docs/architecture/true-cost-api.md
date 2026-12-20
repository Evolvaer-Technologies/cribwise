# True Cost API

Set server flag `TRUE_COST_API_ENABLED=true` with the existing Supabase URL and publishable key. Both POST routes require a verified non-anonymous Supabase bearer token and JSON up to 64 KiB. Disabled routes return 404, rejected sessions 401, invalid calculations 400, oversized requests 413 and unavailable authentication 503.

- `/api/true-cost` accepts `{version:"true-cost-v1",input:TrueCostInput}`. The priced subtotal includes estimates. Missing costs can suppress totals.
- `/api/true-cost/scenarios` also accepts `drivers:CostUncertainty[]` (up to 128). See [scenario semantics](cost-scenarios.md). The response includes the scenario version, confirmed subtotal, ranges, sensitivity, unresolved categories and conflict IDs.

Requests are stateless. Only caller-supplied rates and references are evaluated. Evidence IDs are echoed for traceability without resolving or validating ownership of underlying records. Responses are private and uncached. Never put household member details in labels or notes. Income, savings and contribution plans stay local. Exclude request and response bodies from infrastructure logging.
