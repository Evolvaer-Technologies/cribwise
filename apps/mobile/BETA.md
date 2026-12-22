# Native mobile beta

**Hold distribution.** Local debug builds only. No external testers, production changes, live purchases or store submissions.

## Independent checks

| Ticket | Scope | Acceptance check |
| --- | --- | --- |
| KW-2512 | Share extension and Android SEND | Share one supported HTTPS URL. Confirm tracking parameters disappear and extraction waits for approval. Reject unrelated hosts. |
| KW-2513 | Camera | Deny permission and continue manually. Capture a fictional note, discard and inspect cache cleanup. |
| KW-2514 | Apple Vision and bundled ML Kit | Run recognition offline with permission. Review and correct text before saving. |
| KW-2515 | Viewings | Save six checks and notes from Homes or a passport. Reopen and edit. |
| KW-2516 | Maps | Open a typed area without location permission. Separately test approximate position and denial. |
| KW-2517 | Encrypted storage | Save offline, kill and restart. Switch accounts and verify isolation. Refuse plaintext storage. |
| KW-2518 | Pending changes | Disconnect after server acknowledgement and replay the same operation. Check one revision. |
| KW-2519 | Authenticated sync | Reopen Viewings or tap Sync changes. Reject a different owner and expired session. |
| KW-2520 | Conflicts | Edit on two devices. Test both resolution choices and concurrent deletion. |
| KW-2521 | Push | Exercise opt-in, quiet hours, revocation, token renewal and generic previews on both platforms. |
| KW-2522 | Credential storage | Test sign-out, offline restart and failed erasure. Verify no credentials in logs. |
| KW-2523 | Biometrics | Enable, background and return. Cancel unlock and check screen reader isolation. |
| KW-2524 | Links | Test cold and warm launches. Accept exact homes, settings and viewings destinations only. |
| KW-2525 | Living Plus | Confirm central entitlement and residence ownership before viewing spending history. |
| KW-2526 | Store payments | Exercise sandbox purchase, cancellation, refund, renewal, restore and account switch. |
| KW-2527 | Controlled beta | Record build hash, OS, device, results, accessibility findings and sign-off before expanding the cohort. |

## Setup and privacy review

Apply migrations 099–101 in a disposable test project first. Review the two optional mobile role scripts under infra/review separately. Verify package and bundle ID app.kribwise.mobile, share extension signing, app group and URL scheme ownership before provisioning. Custom schemes cannot establish caller identity. Links never supply credentials or authorise writes.

Saved viewing text, titles and checks sync privately when opening Viewings or requesting sync. Reviewed OCR text can include personal details. Photos stay in temporary device storage and are removed on normal dismissal. Check crash residue and OS backup exclusions before release. External maps receive the entered area or coordinates rounded to two decimal places. SQLCipher files persist after logout for pending changes. Offline restart requires the biometric preference, a recent sign-in marker (24 hours) and a retryable authentication failure. Remote revocation cannot reach a disconnected device immediately. Review local erasure on deletion, device loss and the 200-record limit including deletion markers before rollout.

For Android supply KRIBWISE_ANDROID_GOOGLE_SERVICES_FILE as a build-time Firebase client file. Configure APNs separately. Wire infra/workers/mobile-push.mjs to the notification scheduler with a trusted sender that honours deadlines and deduplicates delivery keys. Keep provider keys server-side. Check registration after token changes and failed sign-out. No live transport is configured here.

## Purchases

The internal profile disables purchases. For a separate approved sandbox build use platform public SDK keys from .env.example. Configure an isolated RevenueCat project with monthly or annual products for living.plus and [keep purchases with the original account](https://www.revenuecat.com/docs/projects/restore-behavior). Validate Android base plan identifiers against both SDK and server responses.

Only the staging server receives KRIBWISE_STORE_SECRET, KRIBWISE_STORE_ID_KEY (stable random secret of at least 32 characters), KRIBWISE_STORE_PRODUCTS (comma-separated identifiers) and KRIBWISE_STORE_RPC_TOKEN for kw_store_rpc. Store checks send a pseudonymous account identifier to RevenueCat. Verification grants at most one hour of central access. Check store plans or restore to refresh. Test expiration during outages and decide on automated revalidation before launch.

Review [Apple in-app purchases](https://developer.apple.com/app-store/review/guidelines/#in-app-purchase) and [Google Play payments](https://support.google.com/googleplay/android-developer/answer/10281818?hl=en) for each market. Confirm localized pricing, renewal terms, cancellation, restoration, support, privacy and terms links with signed builds. Verify privacy labels, Data safety, third-party SDK disclosures, encryption declarations, account deletion, age ratings and community reporting and blocking before seeking release approval.

## Evidence and remaining gates

Local debug builds succeeded for Android and iOS. Android emulator checks covered launch, a temporary fictional checklist save, signed-out share handling and resizing text after a foreground-state fix. iOS Simulator checks covered launch, dark mode and accessibility extra-large text on the welcome screen. These visual checks cover only those screens. No physical-device, end-to-end camera, biometric, live push or real store results are claimed.

Automated checks passed locally with 19 mobile, 699 web, 147 database, 9 infrastructure, 5 recovery and 1 restore tests. Both Hermes bundles exported. Repeat on the signed candidate. Use synthetic accounts on physical Android and iOS devices, including TalkBack and VoiceOver, larger text, reduced motion, keyboard navigation, network loss and the checks above. Record any failures against the build and stop distribution for privacy, data loss or payment defects.

After approval, use the internal beta profile with isolated preview services, restricted artifact access and registered testers only. Keep a previous compatible signed build and test rollback with pending offline changes. Stop invitations and disable provider credentials if isolation fails. [TestFlight](https://developer.apple.com/testflight/) and [Google Play closed testing](https://support.google.com/googleplay/android-developer/answer/9845334?hl=en) require separate authorisation before upload. Production release requires a separate decision.
