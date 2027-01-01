# Phase 09G - Security, Privacy and Moderation Hardening

## Findings addressed

- Revoked write privileges on the public Pulse status feed and restricted it to clear, published, unexpired statuses.
- Restricted Pulse draft, media, publication and processing transitions to the owning publisher.
- Blocked restricted, withdrawn and archived statuses from public publication and processing completion.
- Restored worker ownership checks for outbox claim and settlement.
- Prevented anonymous Pulse discovery from selecting or returning private housing intentions.
- Removed direct client publication of unverified property history events.
- Restricted housing-intent updates from attaching a personal intention to an unowned household.

## Moderation

The existing status report/moderation RPCs remain authoritative.
Restricted statuses are excluded from the public feed.
Appeals and restriction state remain separate from durable property records.

## Privacy

No private budgets, housing-intent fields or individual viewing histories are included in anonymous Pulse discovery.
Property events require publisher authority and verified/publisher provenance.
Worker and media paths remain account-scoped.

## Deferred operational requirements

- Formal UK GDPR and housing-compliance legal review remains outside automated validation.
- Staging moderator staffing, appeals handling and media image review remain operational dependencies.
- No production migration or security configuration was activated.

## Verification

- Migration replay: 10/10 passed.
- Database RLS suite: 151 passed, 3 skipped after migration 118.
- Web typecheck: passed.
- Explicit view-mutation, anonymous-discovery and direct-history regressions were added.
