# Outstanding issue register

| ID | Area | Severity | Status | Evidence | Disposition |
|---|---|---|---|---|---|
| FZ-01 | Live account and provider journeys | High | Blocked | No disposable credentials or staged account was used | Require authorised staging |
| FZ-02 | Cross-account RLS | High | Blocked | Migration and source evidence exist, runtime replay is not complete | Require disposable Supabase validation |
| FZ-03 | Pulse persistence | High | Deferred | Session and tab fixtures are isolated | Backend Phase 09+ |
| FZ-04 | Housing intention persistence | High | Deferred | Existing preview storage only | Backend Phase 09+ |
| FZ-05 | Watching persistence | High | Deferred | Session adapter only | Backend Phase 09+ |
| FZ-06 | Professional analytics data | High | Deferred | Fixture report only | Backend Phase 09+ |
| FZ-07 | Mobile Pulse | Medium | Deferred | Preview card added; no live native status viewer | Backend and native validation |
| FZ-08 | Video delivery | Medium | Deferred | Pulse Studio has local media simulation | Transcoding and storage backend |
| FZ-09 | Full-screen browser suite | Low | Resolved | First strict-locator failure scoped to `main`; rerun passed 150/150 executed | Closed |
| FZ-10 | Lint script | Medium | Blocked | No repository lint script is defined | Add lint tooling only if approved |
| FZ-11 | Live provider smoke | High | Blocked | Regular tests use synthetic or unavailable services | Authorised staging accounts |
| FZ-12 | Physical device testing | High | Blocked | Chromium and mobile tests do not establish physical-device behavior | Device matrix |
