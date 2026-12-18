# KW-102 test commands

Run from the repository root. Use Node 22.24.0 or another compatible recent Node 22 release and npm workspaces. Install dependencies and the browser once per clean environment. These setup steps require package and browser downloads. Tests need no credentials.

```sh
npm ci
npx playwright install --only-shell chromium
```

On a minimal Linux runner use `npx playwright install --with-deps --only-shell chromium` to include OS dependencies. Do not load any staging or production environment file for testing.

| Root command | Scope |
|---|---|
| `npm run test` or `npm test` | All Vitest unit, component and route suites once |
| `npm run test:unit` | Domain and React component tests |
| `npm run test:integration` | Three API route suites with mocked I/O |
| `npm run test:e2e` | Temporary Next build, local Chromium journeys and axe scans |
| `npm run test:coverage` | Vitest with V8 HTML, text summary and JSON summary |

For a focused run use `npm run test -w @evolvaer/web -- tests/unit/domain.test.ts` or `npm run test:e2e -w @evolvaer/web -- -g "mobile quick navigation"`. TypeScript and Vitest resolve @/ to apps/web. Existing @evolvaer workspace imports use npm resolution.

Keep port 34821 free for the loopback server. No manual dev server is needed. The environment must allow child processes and binding local ports for Turbopack. Inspect apps/web/test-results for browser failures and apps/web/coverage/index.html for line-level coverage. Generated files are ignored. For a persistent axe report run the browser suite with `--reporter=html` through the workspace command and inspect the attached axe.json results.

The Web workflow runs npm ci, npm run typecheck, npm test, npm run build, browser installation and npm run test:e2e. Typecheck and build retain their original scripts. Run normal development and build smoke checks in a clean checkout without service credentials, since those original commands can read local settings. Coverage is an explicit reporting command with no percentage gate.
