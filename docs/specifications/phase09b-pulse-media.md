# Phase 09B - Pulse Publishing and Media Infrastructure

## Implemented frontend and staging contracts

- Pulse Studio supports the existing fixture adapter and an opt-in real publishing adapter.
- Real publishing uses the canonical Pulse status and media RPC contracts.
- Upload initiation creates account-scoped status media records and short-lived signed Storage uploads.
- Upload confirmation validates byte size, SHA-256 and detected image/video MIME type server-side.
- Media playback is available only for a valid, non-expired published status and uses short-lived signed URLs.
- Publication remains blocked until every status media item is processed and exactly one cover exists.

## Database capabilities

Migration `113_pulse_media_processing.sql` adds:

- Processed-media metadata and lifecycle fields.
- Status reports and moderation records.
- Private `pulse-status-media` bucket policies.
- Signed upload preparation and confirmation RPCs.
- Status draft, list, management, reporting and moderation RPCs.
- Worker-only media/status completion and failure RPCs.
- Media/status lifecycle outbox jobs.

## Worker

The Pulse media worker:

- Claims `property_status_media` and `property_status` outbox jobs.
- Revalidates uploaded bytes and detected MIME types.
- Checks SHA-256 hashes.
- Generates metadata-stripped derivatives and thumbnails with FFmpeg.
- Limits processed video duration to 60 seconds.
- Settles permanent failures and retries transient failures.
- Cleans local temporary working files.

Run with:

```sh
npm run process:pulse-media -- 4
```

## Environment

Pulse Studio real publishing requires `NEXT_PUBLIC_PULSE_REAL_PUBLISH=fixture`.

API routes require:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_SECRET_KEY` for media delivery

The media worker requires:

- `KRIBWISE_PULSE_DB_URL`
- `KRIBWISE_PULSE_STORAGE_URL`
- `KRIBWISE_PULSE_STORAGE_KEY`
- FFmpeg and FFprobe

## Deferred infrastructure

- Production deployment and migration approval remain separate actions.
- Staging must provide a private Storage bucket and worker credentials.
- Production moderation staffing, appeals, retention scheduling and CDN configuration are deferred.
- The upload API does not yet provide provider-specific malware scanning or transcode variants.
- Scheduled lifecycle reconciliation must be activated only in staging first.

## Verification

Executed locally:

- Migration replay: 10/10 passed.
- RLS/account isolation: 151 passed, 1 skipped.
- Worker recovery: 5/5 passed.
- Web typecheck: passed.
- Unit/component suite: 107 files and 710 tests passed.

No production migration was applied and no public publishing was activated.
