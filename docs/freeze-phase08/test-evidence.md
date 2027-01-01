# Test evidence

| Command | Result |
|---|---|
| `npm run typecheck` | Passed |
| `npm test` | 125 web test files, 914 tests passed |
| `npm run test:mobile` | 5 files, 19 mobile tests passed |
| `npm run build` | Passed, 42 static/dynamic route checks completed |
| `npm run test:e2e` | 150 passed, 3 skipped |
| `npm run test:bundle` | Passed; 69 browser assets checked, no privileged markers |
| `npm run test:api-smoke` | Passed; six synthetic API requests succeeded |
| `npm run test:living-smoke` | Passed; Living smoke journey passed |
| `npm run test:unit` | Not run separately in Phase 08 freeze |
| `npm run test:integration` | Not run separately in Phase 08 freeze |
| `npm run test:coverage` | Not run |
| `npm run test:live-auth` | Not run; credentials unavailable |
| `npm run test:live-property` | Not run; staging unavailable |
| `npm run test:live-storage` | Not run; staging unavailable |
| `npm run test:migrations` | Not run; no production migration action requested |
| `npm run test:db` | Not run; no disposable isolated replay requested |

The first full browser run exposed one strict locator ambiguity in the area rent test. The test was scoped to `main` and rerun; the full rerun passed 150 with 3 skipped.
