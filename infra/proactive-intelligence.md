# Proactive intelligence operations

Migration `041_proactive_intelligence.sql` adds the `kw1601.1` event contract and connects it to the existing durable enrichment queue. Events are written transactionally with their queue job. The queue's existing leases, bounded retries and failed state apply to `process_intelligence_event`; processing and alert creation are idempotent.

Migration `042_personalised_intelligence_monitoring.sql` extends the contract additively as `kw1607.1`; existing `kw1601.1` events remain valid. Profile-scoped alerts are evaluated separately by `process_profile_event`, after generic event processing, so an unmatched profile never receives a default alert.

## Event and processing flow

Database triggers publish allowlisted scalar changes for listings, properties, evidence, rental offers, eligible community Passport enrichment, location records, housing profiles and personal or group comparisons. Preference events carry changed-field names and version metadata, not preference values. The shared Zod contract is in `packages/contracts/proactive-event.ts`.

The worker handler is exported by `infra/workers/proactive-intelligence.mjs` and is registered as `process_intelligence_event` by the existing queue runner. It calls `cribwise_monitoring.process_event(eventId)`. Processing:

- checks current property visibility and group membership before creating alerts;
- checks that community contributions are still published and have active `property_intelligence` consent at delivery time;
- skips delayed changes for subscriptions created or updated after the event;
- invalidates registered derived outputs and existing Property Passport projections, then queues the existing insight invalidation and recalculation jobs;
- records alert freshness as `confirmed_available`, `reported_unverified`, `outdated` or `not_applicable`. Availability is confirmed only when its source is marked confirmed and its validity window is still in the future.
- matches published listings against saved profile constraints, returning satisfied, violated and unknown states without treating unavailable listing facts as compliant;
- delivers community observations only when publication and property-intelligence consent remain active, preserving verification, observation dates and the reported-experience limitation;
- sends financial and decision-change alerts only to the owning profile. Financial totals are compared against the prior snapshot; the current alert threshold is a 10% monthly change. The event includes calculation version and changed cost-input names;
- matches transport updates only to profiles with a saved destination within 2 km of the reported journey destination. Alert data includes the provider cadence (`periodic` or `real_time`) and source timestamps; scheduled/periodic snapshots are never labeled real time.

Trusted calculation and comparison services record outputs through `record_financial_snapshot` and `record_decision_snapshot` in `cribwise_monitoring`. The corresponding worker adapter helpers are `recordFinancialSnapshot` and `recordDecisionSnapshot` in `infra/workers/proactive-intelligence.mjs`. The True Cost and scenario APIs also accept an opt-in `monitoring` object (`profileId`, `scenarioId`, optional `propertyId`) on authenticated requests; they record the server-calculated monthly total and bounded input summary through the ownership-checked RPC. Private snapshots are never included in the API response. A requested snapshot failure returns an explicit service error. First snapshots establish a baseline and do not alert. Decision explanations are deterministic summaries of rank, suitability, constraint, evidence, preference-version and calculation-version changes across the comparison candidates; the model does not generate or rank recommendations.

Transport schedule and journey snapshot tables publish versioned events as provider data is stored. The source's cadence is retained. The transport provider and existing destination coordinates are required for an alert match; no precise destination is included in the alert payload.

The queue is at-least-once: handlers must remain idempotent. Failed proactive jobs can be listed with `cribwise_monitoring.failed_jobs(limit)` by an authorized operator; the function returns bounded metadata and does not expose exception text or event payloads. Use the existing queue operations for retry/review rather than inserting duplicate events.

## Worker permissions

The migration intentionally does not grant a general application role direct access to private tables. Provision a dedicated trusted worker role and grant only queue execution and event processing:

```sql
grant usage on schema cribwise_jobs, cribwise_monitoring to proactive_worker;
grant execute on function cribwise_jobs.claim(text[], integer),
  cribwise_jobs.settle(uuid, uuid, text),
  cribwise_monitoring.process_event(uuid),
  cribwise_monitoring.process_profile_event(uuid),
  cribwise_monitoring.record_financial_snapshot(uuid, uuid, uuid, text, bigint, jsonb, text, timestamptz, timestamptz),
  cribwise_monitoring.record_decision_snapshot(uuid, text, text, text, jsonb)
  to proactive_worker;
```

Do not grant direct table access or `publish_event` to the worker. Database triggers publish changes within the source transaction. The operational worker must also use the existing queue runner's supported job-type allowlist and bounded batch size.

## Subscription API and notification centre

Authenticated clients use the public RPC wrappers:

- `create_cribwise_monitor_subscription` creates property, saved comparison or bounded search subscriptions (maximum expiry: 365 days; default: 90 days).
- `create_cribwise_monitor_profile_subscription` and `list_cribwise_monitor_profile_subscriptions` enable and list alerts against the user's own enabled housing profiles.
- `list_cribwise_monitor_subscriptions`, `set_cribwise_monitor_subscription` and `delete_cribwise_monitor_subscription` manage the caller's subscriptions.
- `list_cribwise_monitor_alerts` and `mark_cribwise_monitor_alert_read` return or update only authorized alerts.

Private records are not published by these subscriptions. Property visibility is checked when creating subscriptions, processing events and reading alerts. Group-comparison subscriptions require current group membership; deleting a subscription also deletes its alerts. Expired subscriptions are marked expired during event processing.

The web notification centre at `/notifications` lists current alerts, marks them read, and allows users to pause or remove monitoring subscriptions and change notification preferences. Alerts reuse the monitoring alert records; they do not create a second notification store. Expired or no-longer-authorized items, including community observations whose source consent was withdrawn, are omitted when listed and immediately before email delivery.

## Notification delivery operations

Migration `043_notification_infrastructure.sql` adds opt-in email delivery and private device registrations. Email preferences default to disabled. Users can select categories, immediate/daily/weekly frequency, timezone, quiet hours, digest time and a financial-change threshold. Daily and weekly digests are scheduled for the next configured local delivery time; immediate messages are grouped by category for five minutes and deferred through quiet hours. Each digest contains at most 25 alert items. Delivery is deduplicated by delivery ID, retries are bounded by the existing queue, and the same ID is passed to the provider as its idempotency key. A maximum of 20 queued or sent email deliveries per account is enforced in a rolling 24-hour window.

The worker adapter is `runNotificationEmailBatch(db, sendEmail)` in `infra/workers/proactive-intelligence.mjs`. The trusted worker must call it with a configured provider callback; omission of the callback is an explicit error. The callback receives only currently authorized, unexpired notifications and a stable idempotency key. It must throw on provider failure so the durable queue retries the delivery. The worker materializes due digest records and processes the resulting queue jobs. Schedule this invocation through the existing deployment scheduler or worker service; this repository does not install `pg_cron`, configure a scheduler, or provide an email vendor. The provider must honor the idempotency key to prevent duplicate messages when a send succeeds but queue settlement is retried.

Email is sent only to an account with a confirmed email address and email notifications currently enabled. Delivery rechecks category preferences, subscription authorization, property/group visibility, community consent and evidence expiry. Unsubscribe links open a confirmation page at `/notifications/unsubscribe`; email is disabled only after the user confirms. Queued deliveries are cancelled when they are next processed after unsubscribe.

Push-device registration and revocation are available through authenticated RPCs, and push preferences are stored. No mobile client or push provider is integrated, so push delivery is not currently sent. Do not describe device registration as active push notification delivery.

The True Cost APIs can record opted-in authenticated calculations; other domain services must call the financial and decision snapshot adapters after recalculation to enable those personalized alerts. Domain services can register derived outputs through the private monitoring function; the migrations do not automatically register every suitability or comparison calculation. Those services must register their output and source-version dependencies to receive targeted invalidation.
