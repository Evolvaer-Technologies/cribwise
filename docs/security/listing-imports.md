# KW-104 · Listing import controls

## Deployment, cost and privacy

The endpoint admits 30 valid import attempts per minute for guests and signed-in users combined. This is a capacity limit. A busy user can consume the budget. No identity is inferred from forwarded headers. No client IP, account identifier, listing URL, search parameters or HTML belongs in the limiter. Four in-flight imports per Node process are allowed, without a queue.

The default store uses exclusive file creation in the OS temporary directory. It shares slots across processes on the same filesystem. Set KRIBWISE_IMPORT_DIR to a dedicated writable directory on a volume supporting atomic exclusive creation to share across hosts. Budget for filesystem metadata operations and shared volume charges. Serverless scratch storage is per instance and can be reset on cold starts.

For replicas without shared disk, configure both KRIBWISE_IMPORT_REDIS_URL and KRIBWISE_IMPORT_REDIS_TOKEN on the server to use a Redis REST endpoint supporting EVAL. Use a dedicated database or scoped credential with only the required commands. Each admitted request or quota check makes one HTTPS request and runs a small atomic increment and expiry script. Budget for requests, Redis commands, network egress and any minimum service plan. The provider sees the server network address, request timing, credential and aggregate minute counters. Keys expire after two minutes. Review provider region, logging, retention, terms and spend limits before enabling. No service is provisioned by this repository. Never expose the token through NEXT_PUBLIC variables. Partial configuration or store failure stops extraction and leaves manual entry available.

Use one shared store across replicas before relying on a deployment-wide quota. Synchronize server clocks. A fixed minute boundary permits bursts across adjacent windows. Apply infrastructure ingress and egress controls as well, especially for shared hosting or platform-specific internal addresses.

## API contract

POST /api/extract accepts UTF-8 application/json with exactly one string field named url. The whole streamed request is capped at 2,000 bytes. Only public HTTP(S) pages on standard web ports are eligible. Reject credentials, direct IP hosts and restricted names. Every hop resolves all addresses, checks public ranges, then pins the connection to a validated address. There are at most three redirects. Fetches request uncompressed HTML or XHTML, cap the page at 1,000,000 bytes and use an eight-second socket idle timeout.

The 12-second request budget starts before reading the body. The same cancellation signal covers the quota backend, DNS waits, sockets and redirects. Native OS lookups cannot be stopped directly. An outstanding lookup remains counted until it settles. Synchronous HTML parsing has a size bound and the elapsed budget is checked again before returning. A blocked JavaScript event loop can delay timeout delivery.

| HTTP status | Code | Handling |
|---|---|---|
| 400 | invalid_request, invalid_url | Correct the JSON or public link. |
| 413 | body_too_large | Shorten the request. |
| 415 | unsupported_content | Use a readable HTML page or enter details manually. |
| 422 | unsupported_destination | Destination failed public network checks. |
| 422 | ambiguous_extraction | The response can carry partial fields. Rent remains blank or preserves the user's entry. |
| 422 | missing_information | No usable facts or photos beyond a title. |
| 429 | rate_limited | Capacity or quota exceeded. Retry-After is 60 seconds. |
| 502 | provider_unavailable | Provider blocked the request, failed or did not supply a readable page. |
| 503 | import_unavailable | Quota backend unavailable. |
| 504 | timeout | Request budget or socket timeout reached. |

Responses are marked no-store. Errors have stable code and human-readable error fields. Successful previews and ambiguous partial previews carry verified=false. When available, price contains a GBP amount, period (weekly or monthly) and basis (room, property, person or unknown). The suggestion is transient. Monthly and explicitly whole-property prices do not fill weekly rent. There is no currency conversion or change to ranking. The form preserves existing values, marks imports unreviewed and allows corrections. Recognition is heuristic. Review the source before saving.

## Privacy and provider restrictions

Only submit public links you have permission to use. The endpoint does not log submitted URLs, forward cookies or bearer tokens to listing hosts, execute provider scripts, solve challenges, or publish listings. It stops on access denials and recognized challenges. A provider's permission to reuse content or images cannot be inferred from a successful response. Review applicable terms and licensing before enabling imports for a source. Use manual entry when access or reuse is restricted.

The source link and photo URLs can contain query parameters and may persist in private drafts or appear in a deliberately shared group copy. Avoid private links. Redact request bodies and upstream URLs from infrastructure traces. Remote photos load separately in the renter's browser. The server's DNS checks cover the HTML fetch, not subsequent browser photo requests.

## Verification

Run npm run test:unit, npm run test:integration and npm run test:e2e. The network tests replace DNS and Node transports. Redis tests use MSW, file tests use a temporary directory, and the browser import test intercepts the endpoint. No live provider or Redis tenant is required. Test the chosen shared storage under representative deployment load before treating the quota as fleet-wide.
