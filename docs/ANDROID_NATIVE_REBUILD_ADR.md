# Ravand Android Native Rebuild — Architecture Decision Record

Status: Accepted direction; implementation audit in progress
Date: 2026-12-13
Staging branch: `android/native-foundation`
Base branch: `android/fresh-capacitor-ota56`

## Product decisions

- Android-first; iOS is a possible future platform, not a current constraint.
- Native Android UI and platform integration are required.
- Optimize for perceived and measured smoothness, reliability, accessibility, and usability over fastest delivery.
- Rebuild the Android application UI/application architecture, while auditing and reusing proven backend contracts, sync protocol behavior, crypto interoperability requirements, and tests.
- GitHub is not a runtime dependency. It is only a release/update distribution bridge.
- Installed native application code is the active runtime. No remote HTML/JS OTA execution.

## Technology baseline

- Kotlin
- Jetpack Compose + Material 3, with Ravand-specific design tokens/components
- ViewModel + StateFlow and unidirectional UI state/events
- Coroutines/Flow
- Room as the local read/write source for offline-first application data
- DataStore for non-sensitive preferences
- WorkManager for durable, constraint-aware background synchronization (not exact-time scheduling)
- Hilt (or another single DI solution, selected and pinned during scaffold)
- Supabase behind repositories and explicit data/transport adapters
- JUnit, Android instrumented/UI tests, Macrobenchmark and Baseline Profiles
- R8 for release builds

## Layering and dependency rules

Presentation (Compose screens, components, ViewModels) -> domain (entities, use cases, rules) <- data (repositories, Room, Supabase/network adapters). Platform/security adapters provide Android Keystore, package installation and background work.

UI must not directly call Supabase, SQL, HTTP clients, or cryptographic primitives. Data access is repository-mediated. Modules are introduced around stable boundaries and meaningful ownership; avoid excessive micro-modules.

Suggested initial Gradle modules:
- :app
- :core:common
- :core:designsystem
- :core:database
- :core:network
- :core:security
- :domain
- :data
- :feature:auth
- :feature:home
- :feature:tasks
- :feature:projects
- :feature:calendar
- :feature:profile
- :feature:settings
- :feature:sync

The exact split can be reduced if dependency graph and build complexity indicate a simpler structure is healthier.

## Offline-first and synchronization

- Local Room data feeds UI; screens must remain useful offline.
- Local mutation durability precedes remote synchronization.
- Sync work must be retry-safe, idempotent, revision-aware and observable.
- Preserve protocol invariants and regression tests from the web/backend work where applicable.
- Audit E2EE formats, key lifecycle, account/device registration, revision/conflict rules and server RPC behavior before implementing Kotlin adapters.
- Do not infer end-to-end integration merely because Supabase tables/RPCs or protocol helper code exist.
- Do not rewrite cryptographic protocol without a compatibility review and test vectors.

## GitHub release/update design

GitHub Releases is a distribution channel, not an application backend.

- Native app never fetches app.html or remote executable web payloads.
- Default update check is user-initiated from Settings; no per-launch GitHub request.
- Publish a small version manifest and APK asset in a release.
- Manifest should include monotonically increasing versionCode, versionName, release notes, asset identity, SHA-256, supported/required version policy and signing-certificate fingerprint.
- Verify HTTPS transport, APK digest, and Android APK signing identity; a digest fetched from the same untrusted response alone is not an authenticity guarantee. Prefer a signed manifest with an embedded/pinned verification key in addition to Android package signature validation.
- Download to app-private storage; hand off installation through Android's supported PackageInstaller/user-confirmation flow. Do not promise silent installs for ordinary sideloaded apps.
- Keep package ID and release signing identity stable for in-place upgrades.
- Never commit signing keystore/private keys or their passwords.
- Maintain rollback/recovery and failed-download handling; never replace the installed app's runtime payload in-place.

## UX and design quality

Design around user tasks rather than decorative screens:
- quick task capture with minimal friction
- clear Today/overdue/priority views
- fast project navigation and task filtering
- Persian RTL and Solar Hijri calendar treated as first-class
- accessible touch targets, typography and contrast
- coherent light/dark themes, purposeful motion, resilient loading/empty/error/offline states
- test on low/mid-range devices as well as high-end devices

Measure startup, frame/jank, memory, battery/network use and task-flow friction; avoid performance claims without benchmarks.

## Audit findings from the supplied ZIP (snapshot dated 2026-12-08)

The archive is a generated Capacitor Android platform snapshot, not a complete standalone Android source project:
- MainActivity extends Capacitor BridgeActivity; no Kotlin/Compose application code exists in the supplied native source tree.
- Gradle app depends on :capacitor-android and generated Capacitor configuration.
- applicationId/namespace: com.ravand.app.
- versionCode=1 and versionName=1.0 in generated app Gradle; these values must not be blindly carried into a new release line.
- minSdk 26; compileSdk/targetSdk 37 in this snapshot.
- AndroidManifest declares INTERNET; allowBackup=true; backup policy needs an explicit privacy/security decision.
- No release signing keystore was present in the archive.
- ZIP contains 1,421 entries and about 22.8 MB uncompressed; about 1,320 entries are under build output, including a ~4.6 MB debug APK and a ~9.45 MB dex artifact. Generated build output should not be committed or shared as source.
- android/local.properties records a Windows machine-specific SDK path. It is not a credential, but should not be distributed; local.properties must remain ignored.
- No .jks/.keystore/.p12 or google-services.json was found in the ZIP.

## Live GitHub branch observations

Inspected branch `android/fresh-capacitor-ota56` at commit `19946197b38193a4adf66c99e966974cc2c72c35` (commit message: “Polish Android drawer motion and scrim in 4.20”).

- This branch contains a root-level web/Capacitor project and `www`; the native Gradle `android/` directory is generated by setup and is not committed at that branch root.
- package.json declares Capacitor 9 and version 4.14.0; README describes 4.14 / OTA 57; the current web shell meta reports ravand-version 63; branch commit message mentions 4.20. These are inconsistent/stale version labels and must be reconciled before defining release numbering.
- Current Android-mode shell updater fetches GitHub Pages `app.html`, stores HTML in localStorage and stages/reloads that payload. This is precisely the web-payload OTA behavior that the native rewrite will retire; it is not an APK updater.
- README correctly notes that Sync/E2EE/device registration are not made functional merely by server tables/RPCs or the Capacitor shell; they require client integration and tests.

## Compatibility and migration risks

1. **Signing identity:** Keeping applicationId `com.ravand.app` is necessary but insufficient for in-place updates. The release APK must be signed with the same certificate as the installed production APK. The old signing key and current distribution lineage must be confirmed before a migration release is promised.
2. **Data migration:** Capacitor WebView localStorage/IndexedDB data does not automatically migrate into Room. Inventory user data, export/import, account sync and device-local-only data; design a safe migration or explicit backup path before switching.
3. **Versioning:** Choose a monotonic native versionCode series and never reset it to 1 if users already have a distributed native package with higher code.
4. **Backend contracts:** Confirm Auth, RLS, RPCs, E2EE payload formats and sync journal compatibility against current Supabase schema before implementing.
5. **Repository separation:** This staging branch is still in the existing Ravand repository. A dedicated Android repository is preferred for the long-lived Native app; repository creation/transfer requires a supported GitHub action or owner-side creation. Do not mix new Native source with web deploy workflow unintentionally.

## Next implementation gates

1. Confirm production package/signing lineage and user-data migration inventory.
2. Create/establish the dedicated Native Android repository (or explicitly approve a temporary staging location).
3. Scaffold pinned Kotlin/Compose/Gradle toolchain and CI, without touching web main.
4. Build design tokens, navigation shell and first vertical slice (auth -> home -> create task -> Room persistence).
5. Add Supabase adapters and Sync only after contract and compatibility tests.
6. Implement signed-manifest/release APK update flow.
7. Run UI, migration, security, and macrobenchmark tests before release.
