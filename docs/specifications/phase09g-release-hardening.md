# Phase 09G - Release Hardening

## Remediated findings

- Reports no longer change Pulse moderation or visibility.
- Pulse discovery requires a verified publisher claim and role.
- The public feed and status/media read policies require verified publisher authority.
- Publishing validates media, authority, expiry and active-status limits.
- Publication and idempotency preserve existing status identity.
- Worker completion and outbox claim/settle use `current_user` authorization.
- Service-role media delivery has explicit status/media select privileges.

## Verification

- Migration replay: 10/10 passed.
- RLS suite: 152 passed, 3 skipped.
- Worker recovery: 5/5 passed.
- Web typecheck: passed.

No staging or production migration was applied.
