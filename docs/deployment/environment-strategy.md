# Kribwise environment strategy

See the [production runbook](production-infrastructure.md) for required target pins, role provisioning and recovery.

The tracked GitHub jobs validate code. They have no deploy step, production environment binding, database URL or Vercel token. The existing deployment model uses the Vercel Git integration with project root `apps/web` and access to workspace files outside that directory. Use the root lockfile and Node 22. Verify the actual project settings with the project owner before a release.

| Environment | Code and data | Configuration boundary |
| --- | --- | --- |
| Development | Local checkout, sample catalogue or local Supabase and synthetic accounts | Keep local values in ignored files. Use disposable databases for migration tests. |
| CI | Disposable PostgreSQL, local Supabase and browser fixtures | Keep remote credentials out of pull requests. The protected staging job runs separately. |
| Preview | Per-PR build with simulated data by default | Leave Supabase and paid providers unset. Run remote integration checks in staging. Treat PR code and build scripts as untrusted. |
| Staging | Reviewed commit on a stable, access-controlled deployment | Dedicated Vercel project or isolated environment, separate Supabase project, synthetic accounts, separate quotas and provider keys. Never restore production personal data here. |
| Production | Approved release commit and live users | Production-scoped settings and dedicated storage. Release operator controls rollout, migration and recovery. A live project with no users still counts as production. |

## Separation checks

- Inspect the [Vercel Git integration](https://vercel.com/docs/git/vercel-for-github), production branch and deployment triggers before merging. An independently configured Git deployment can run even though Actions only validates. Confirm the production promotion hold or manual release arrangement before relying on CI gates. No hosted settings are changed by these files.
- Compare deployment hostname, commit, Supabase project reference, auth callback URLs and storage destinations with the intended environment. Use exact approved callbacks for each environment. Rebuild after changing public configuration. A preview built with staging values must never be promoted unchanged to production.
- Scope `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the matching project. Browser values are public. Keep privileged database, OpenAI, hash and Redis credentials server-side. Separate AI and import quota storage across environments. See [AI configuration](../architecture/ai-infrastructure.md).
- Only grant migration access to the release operator. Keep production credentials out of repository-wide Actions secrets, PR environments and preview builds. Avoid logging environment dumps, account data, bearer tokens, invitation URLs, query strings and database connections.
- PR jobs use GitHub-hosted runners, read-only contents access and checkout without persisted credentials. They use fixture-only requests, local PostgreSQL and a fresh CLI stack. Never run untrusted PR changes on a machine with production access. Inspect workflow changes before approval.
- The optional manual smoke workflow uses non-secret repository variables `KW_STAGING_ORIGIN` and `KW_PRODUCTION_ORIGIN`. Set each independently to a canonical HTTPS origin without paths, tokens or query parameters. An unset target fails closed. No automatic deployment or smoke request occurs on merge.

## Local CI reproduction

Use a fresh checkout without real environment files, Node 22.24.0 and the root npm workspace. CI uses Ubuntu 24.04. Chromium comes from the lockfile's Playwright installation.

```sh
npm ci
npm run typecheck
npm run test:unit
npm run test:integration
npm run build
./node_modules/.bin/playwright install --with-deps --only-shell chromium
npm run test:e2e -- --forbid-only
npm run test:migrations
npm run test:db
npm run test:bundle
```

The embedded tests need a non-root account and local Unix sockets. They create disposable clusters with the Supabase Auth bootstrap. No linked project or database URL is required. Leave KW_SUPABASE_CI unset locally. The database workflow additionally starts a disposable Supabase CLI 2.39.2 database under Docker and verifies a random marker and empty Auth table before applying SQL. Never point this workflow at staging or production.

The browser harness builds an isolated copy, binds to loopback port 34821 and blocks external browser traffic. The bundle check builds with fake privileged markers and a public positive control. Exact report flags are in [Web](../../.github/workflows/web.yml) and [Database boundaries](../../.github/workflows/database.yml).
