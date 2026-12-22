# Incident response

## Declare and escalate

Use the restricted incident channel and UTC timestamps. The first responder owns coordination until the incident commander accepts handover. Assign an operations lead and a communications lead. Track decisions, evidence locations, affected environments, start time and next update. If the primary responder has not acknowledged within the target, page the backup and then the engineering lead. Confirm actual contacts and paging delivery before release.

| Severity | Examples | Initial response target | Communication |
| --- | --- | --- | --- |
| SEV1 | Suspected private data exposure, wrong tenant access, destructive data loss, duplicate charges or widespread outage | Immediately page engineering, incident commander and security, acknowledge within 10 minutes | Engage privacy and payments owners as applicable. Give affected users an initial update within 30 minutes and updates every 30 minutes |
| SEV2 | Partial outage, sustained latency, unsafe spend or stuck critical queue | Page the service owner, acknowledge within 30 minutes | Update support and affected users hourly while impact continues |
| SEV3 | Isolated defect with safe workaround | Assign an owner within one working day | Track in the issue and update support on resolution |

Treat suspected exposure as SEV1 while investigating. The privacy lead records discovery time and determines required notices, deadlines and recipients with counsel. Never delay urgent containment for a routine status cycle.

## Contain

1. Freeze promotion. Preserve the revision, flag states, migration checksums and restricted audit trail. Use counts and time ranges in the incident channel. Keep prompts, documents, credentials and raw request logs out.
2. For suspected access failures, isolate the affected route or storage policy, revoke compromised credentials and sessions, and verify denials with synthetic accounts. Rotate dependent credentials before reopening.
3. For errors or overspend, disable the affected integration, pause claimers, keep deterministic features available and reconcile in-flight leases. For payments, preserve event IDs in the restricted ledger and reconcile with the provider before replay.
4. For corruption, stop writes and preserve current state. Follow [recovery](release-operations.md#recovery). Do not overwrite a live database during investigation.

## Recover and communicate

Require explicit operator approval for production changes. Verify known-good configuration, account isolation, document access, pending writes, payment totals, queue health and smoke results. Restore traffic gradually. Watch two consecutive five-minute windows before resolving and keep monitoring for delayed effects.

Use a status update such as “At [UTC time] we detected [confirmed impact]. [Affected functionality] is currently [state]. You can [safe workaround]. We are [action]. Our next update is due by [UTC time].” Separate confirmed impact from unknowns. Send through approved channels and avoid identifiable details.

Record resolution time, actual data loss, customer actions and residual risks. Within two working days document the timeline, contributing factors, detection gaps, assigned fixes and dates for a repeat drill.
