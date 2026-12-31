# Phase 06 · Saved Properties, Watching and Collaborative Decisions

## Scope

Phase 06 adds frontend-only integration between saved properties, Property Passport, comparisons, groups and notification presentation.

## Implemented frontend behaviour

- Typed property watching preferences support price, availability, viewing, Pulse and significant-change categories.
- Watching is separate from saving and stored per account in isolated browser session storage.
- Property details provide Watch, Mute, frequency, category, Resume and Unwatch controls.
- Saved demo properties show update filters and unseen counts.
- Property detail and comparison surfaces show temporary change previews without changing saved decisions.
- Group surfaces show non-mutating reconsideration context.
- Notifications expose an isolated watching preview with read state and property deep links.
- No watcher identities or private preferences are shared with publishers or groups.

## Shared contracts

The shared Pulse contract now includes public property watch preferences and watch records. The web adapter implements a production-compatible `PropertyWatchService` interface using an isolated session-storage implementation.

## Feature flags

- `NEXT_PUBLIC_PROPERTY_WATCHING_PREVIEW=fixture`
- Development mode enables the preview automatically.
- Ordinary deployments omit the feature unless the flag is set.

## Mock limitations

Watching is temporary, account-keyed browser state and not a durable subscription. Notification cards are local fixtures and do not send email or push notifications. Group sharing remains snapshot-based and does not persist property status references in the database.

## Deferred backend work

- Persistent watch subscriptions and RLS.
- Property change and status event pipelines.
- Notification grouping, deduplication and delivery workers.
- Server-authorised group property/status sharing.
- Cross-device watch synchronization.
- Canonical property and status foreign keys.
- Push/email registration and quiet-hour delivery.

## Verification

Focused Vitest coverage passed for account isolation, duplicate prevention, mute, preferences and storage failures.

TypeScript typechecking passed.

Targeted Chromium coverage passed for Property Pulse, watching controls, saved results and Property Passport regressions.
