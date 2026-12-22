# Kribwise for iOS and Android

Use the root npm workspace with Node 22.24.0. Run npm ci and npm run mobile from the repository root. Build a native client with npm run ios -w apps/mobile or npm run android -w apps/mobile. Expo Go lacks the local OCR module and SQLCipher. Explore examples works without a network or credentials. It uses the web fixture prices and illustrative photos. The example workspace cannot post, access groups or submit AI questions.

## Connect a test environment

Copy apps/mobile/.env.example to apps/mobile/.env.local. Set EXPO_PUBLIC_SITE_ORIGIN to the HTTPS web deployment containing the mobile homes route, EXPO_PUBLIC_SUPABASE_URL to its matching HTTPS Supabase origin and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY to that project's publishable key. Omit trailing slashes and paths. Restart Expo after changes. These fields are compiled into the application and visible to users. Keep private keys, provider tokens and database credentials out of the bundle.

Use dedicated test projects and synthetic accounts. Confirm that the two origins belong to the same environment before distributing any build. Sign in using an existing email and password. Registration, password recovery and other providers remain on the web. SecureStore holds the refresh credential, offline account marker, device identifier, biometric preference and local encryption keys. Backgrounding hides the workspace. Changing account discards the active workspace. Encrypted local changes persist per account. If remote sign-out fails, check sessions from a trusted connected device.

## Independent features

| Task | Implementation |
| --- | --- |
| KW-2501 | Expo workspace, Metro resolution and separate TypeScript version |
| KW-2502 | Shared contracts, universal community repository, fixture homes and deterministic ranking in packages/client |
| KW-2503 | Native token roles, local Poppins and Inter fonts, system and manual themes, scalable text and labelled controls |
| KW-2504 | Secure refresh storage, foreground token renewal, account-bound authenticated requests and sign-out |
| KW-2505 | Safe-area navigation, selected tabs, back controls and Android hardware back handling |
| KW-2506 | Search published listings and open separately labelled property records |
| KW-2507 | Reviewed property links, public passport facts, verification, freshness and missing information |
| KW-2508 | Up to four temporary selections ranked by weekly cost, contract total or known deposit |
| KW-2509 | Latest and popular community posts, anonymous publication and private group discussions |
| KW-2510 | Signed-in assistant with optional AI processing, evidence and uncertainty |
| KW-2511 | Mobile type checks, component and network tests, native bundle exports and web route tests |

The mobile catalogue reads the same public feed and reviewed directory as web. The existing KRIBWISE_HOMES_PASSPORT flag and KRIBWISE_HOMES_DIRECTORY govern links. A listing ID never substitutes for a property ID. Community reads and writes use existing Supabase permissions. Group creation relies on the existing membership trigger. The assistant calls the signed-in web endpoint and validates its final event. Provider credentials stay on the server.

## Validation

Run npm run test:mobile and npm run bundle:mobile. Run npm run typecheck and npm test for web regression coverage. The native CI job exports both Hermes bundles without deploying. The internal beta profile has no signing identities or submission step. See [native capabilities and beta evidence](BETA.md).

Before release, use two synthetic accounts. Confirm private groups, questions and selections disappear on account switch and that revoked memberships cannot read or post. Disable the network during a request, restore connectivity and retry. Confirm the correct unavailable state for a missing passport. Check VoiceOver and TalkBack reading order, focus, maximum font size, contrast in both themes and hardware back navigation. Component tests use simulated native host controls and cannot establish device accessibility.
