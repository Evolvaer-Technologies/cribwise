# KW-103 · Supabase authorization validation

18 December 2026 · [Data access matrix](data-access-matrix.md) · [SQL migration](../../infra/migrations/004_group_access.sql) · [Test cases](../../infra/tests/rls.test.mjs)

**Result** — 13 database scenarios passed against a fresh local PostgreSQL 17.12 database with Supabase's Auth bootstrap schema. The Node test runner also counts the parent, giving 14 passes, zero failures and zero skips. Production was neither accessed nor modified. The separate Supabase CLI job remains unverified here because this machine has no Docker runtime.

## Reproduction

Use a non-root macOS or Linux account with Node 22, npm, PostgreSQL shared memory and local socket support. Run at the repository root.

```sh
npm ci
npm run test:db
npm run test:bundle
```

No project reference, password, hosted connection string or dotenv file is required. Do not manually apply fixtures to an existing project. The synthetic catalogue includes two published rows and a higher-priority hidden control. Account deletions in the suite are confined to disposable data.

- **Local** — [database.mjs](../../infra/tests/database.mjs) starts pinned embedded-postgres in a new temporary directory with random credentials, Unix socket and no TCP listener. It closes sessions and stops and removes the instance on normal test teardown. The runner reads repository migrations in filename order, then seeds fixtures. No URL parameter selects an external database.
- **Supabase schema** — test-only role setup in [local.sql](../../infra/tests/local.sql) precedes the [upstream Auth bootstrap](https://github.com/supabase/postgres/blob/f6f7a731dc9ed7bf517e50c18ebe6a1c34625587/migrations/db/init-scripts/00000000000001-auth-schema.sql), pinned with its PostgreSQL license in infra/tests/supabase. The upstream SQL supplies auth.users and auth.uid(). The harness grants broad default client privileges before running application migrations to verify explicit restrictions. This is a database fixture without GoTrue, HTTP, PostgREST or a complete hosted migration history.
- **CI** — [database.yml](../../.github/workflows/database.yml) repeats the test using a fresh [Supabase CLI local database](https://supabase.com/docs/reference/cli/introduction) on a GitHub runner. It applies every migration in filename order to the disposable database before the RLS suite, requires a CI flag, fixed loopback address, a random marker inside the container and an empty Auth user table. It uses the CLI's own schema and stops the project without backup on exit. No deployment step or hosted project connection is included.
- **Identity** — one anonymous and four synthetic signed-in sessions cover owner A, member B, outsider C who owns another group and contender D. Each connection sets its database role and synthetic JWT subject and claims. The harness checks current_user, auth.uid(), rolsuper and rolbypassrls. Setup uses a privileged connection for fixtures, expiry timestamps, lock observation, catalog checks and synthetic Auth deletion only. The suite assumes a trusted gateway has already authenticated the JWT subject. It does not validate JWT signatures.

## Findings and changes

| Finding | Evidence and disposition |
|---|---|
| Group creation could fail when returning the new row | With migrations 001–003, the group client's INSERT followed by selection, expressed as INSERT RETURNING, failed with a row-level security violation. The membership helper cannot see the AFTER INSERT trigger's row yet. Migration 004 adds an authenticated SELECT policy for rows whose owner_id equals auth.uid(). The same insert now returns one row and the trigger creates exactly one owner. |
| Trigger function carried unnecessary client privileges | Before 004, has_function_privilege reported authenticated EXECUTE on the private owner trigger through inherited grants. This was excess privilege, not evidence of direct successful invocation or compromise. 004 revokes EXECUTE from PUBLIC, anon and authenticated for the trigger, plus any direct anonymous grant on the membership helper. Trigger operation still passes. |
| Cross-account and cross-group boundaries | All six tables have RLS enabled and both client roles lack TRUNCATE. Private direct anonymous operations are denied. Other users cannot read, change, delete or reassign another user's library. Users cannot forge group ownership or creator identity. Independent group and hidden catalogue controls stay isolated. |
| Definer boundary | All five checked functions are SECURITY DEFINER with empty search paths, schema-qualified application references and owners outside both client roles. Anonymous EXECUTE is denied. Authenticated execution is restricted to the membership helper and three RPCs. Neither client role can create objects in private. Authorization follows auth.uid(), stored membership and owner_id. Forged editable metadata containing owner, group, administrator and subject values did not grant access. |
| Invitations and removal | Seven-day lifetime verified. Unknown, expired and redeemed tokens rejected, including replay by a removed member. A rolled-back redemption leaves the token unconsumed. For the race, one transaction holds the updated invite while another account attempts redemption. pg_blocking_pids verifies overlap before commit. The waiting operation fails and only the first contender joins. Revocation was checked through the same open member session in subsequent statements. |
| Deletion and retained data | Deleting a library source leaves the group snapshot. Removing an author blocks access to their own shared copy but leaves it visible to members. Deleting the author's Auth account cascades their group copies. Owner deletion removes the group, membership, invites and remaining group copies. An independent group and catalogue survive. |

### Migration impact

004 is additive and transactional. It changes SELECT visibility and function grants only. It leaves ownership assignment, membership, write policies, foreign keys, stored data and migrations 001–003 intact. In an inconsistent database where the owner membership is already missing, that owner can now read the group row. Roster and shared comparisons remain membership-gated. Review anomalous owner memberships and any custom grants before deployment. No automatic backfill or ownership transfer is included. Reverting the added policy would restore the original returning-row problem.

## Server credentials

The browser client uses NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Source review found OPENAI_API_KEY used in the server question handler and server compare page, which passes a boolean into client UI. No service key was required by the reviewed client code.

The bundle test builds a separate copy without application env files. It supplies fake OpenAI, database, Supabase secret and service-role markers plus a public control. All 33 JavaScript and source-map assets under .next/static passed. The public control was present and no privileged markers, recognized secret-key patterns or service-role JWTs were detected. This checks that build only. It cannot attest to production settings, arbitrary transformed secrets, runtime payloads or logs. Never put privileged values into public variables.

## Remaining risks and evidence limits

1. Group invitations are bearer links. Existing members can consume an unused link. Removal does not invalidate other unexpired links or prevent rejoining through one. No invitation binding or new ban policy was introduced.
2. Sharing can disclose notes, images and journey information independently of the personal source. JSON validation does not enforce field-level privacy. Creator updates are membership-scoped, with no immutable group identifier constraint for creators who belong to multiple groups. Review audience changes and copy retention before widening sharing.
3. Account deletion has consequences for other members. Require a separate ownership and retention decision before changing cascades. See the [matrix](data-access-matrix.md) for details.
4. Hosted role grants, custom policies, API schema exposure, auth session changes and previously cached content remain outside this test. Check the CLI job and rehearse HTTP-level account flows against a disposable stack before deployment.

## Verification record

Clean npm ci, npm run test:db, npm run test:bundle and npm run typecheck succeeded on Node 22.24.0. The KW-102 rerun passed 64 Vitest tests and 12 browser checks with the two existing accessibility exceptions. The initial sandbox denied PostgreSQL shared memory. The successful runs used local shared memory outside that sandbox. The failing pre-004 group creation case is preserved as a positive regression test after the migration.
