# Tessiv implementation progress

Status: standard-mode source implemented with local checks; acceptance criteria NOT met. Android build and deployment blocked; VPN engine incomplete.

## Environment verified — 2026-10-07
- Empty starting workspace; Node 24.19.0 and npm 11.17.0 available.
- Android SDK: C:/Users/Waleed/AppData/Local/Android/Sdk; platforms 34, 35, 36 and build tools 35.0.0, 36.0.0.
- JDK 17 located under ~/.gradle/jdks/eclipse_adoptium-17-amd64-windows.2.
- ADB available by absolute path. USB serial 8do7ob9tqktogyei is unauthorized. Device properties unknown.
- Official community CLI 20.1.3 initialization attempted; failed because child process spawn returns EPERM.
- npm defaults to offline mode; online lookup has stalled. Escalated npm installation rejected by automatic approval policy.
- Local React Native 0.83.1 packages available. This is an offline fallback, not the currently maintained React Native release; upgrading is required before production use.

## Scope and honesty
- Never establish a VPN until a maintained forwarding implementation and protected sockets pass end-to-end tests.
- VPN forwarding, active firewall enforcement and live network intelligence are incomplete and must remain unavailable in UI.
- STANDARD mode cannot promise system-wide microphone/camera history. Permission audits and Android settings links are the supported alternative.
- No actual threats, traffic, sensor events or confidence scores will be fabricated.

## Implemented in source (device/runtime verification pending)
- Original Tessiv geometry, SVG master, adaptive/monochrome/notification/splash resources; no placeholders or gradients.
- TypeScript React Native stack/tab navigation, four-step onboarding, light/dark/system preference, reduced motion, animated press feedback, loading/error/empty views, confirmation sheets and virtualized lists.
- TurboModule/codegen specification and Kotlin registration.
- PackageManager scan: names/packages/version/installer/timestamps, requested/granted permissions, certificates, accessibility/admin declarations and enabled-role review signals.
- Transparent risk explanations, search/personal/review filters, name/install/update/risk sorting, details/settings/icon loading and persistent trust classification.
- On-demand readable base/split APK SHA-256, strict versioned local signature parsing and exact matching. Empty production database; harmless fixtures only in tests.
- SQLite ten-entity schema, transactional scan replacement, foreign-key cascades, indexes, settings/events/trust, bounded retention; explicit future migration requirement.
- Camera/microphone audits with scan-time grant labels, public Android privacy settings link and OEM fallback guidance.
- SAF bounded folder inspection, large/APK filters, bounded actual SHA-256 duplicate comparison, manual selections, per-file confirmation and supported deletion with checked actual results.
- Local scan/observed change/trust/cleanup timeline, filters/details, clear history.
- Optional Android notification permission, coalesced scan channel, quiet hours, toggles; no invented network or privacy alerts.
- Capability metadata, honest unavailable advanced modes, metadata-only user-initiated diagnostics export.
- Seven requested documentation files, source-license notices, environment/build/deploy scripts and conventional generated debug key.

## Verified checks
- `npm run build`: passed TypeScript checks (recovered installed packages).
- `npm test`: 10 JavaScript/SQLite tests passed. Tests execute actual native schema statements using Node SQLite; not Android runtime database tests.
- `scripts/native-tests.ps1`: 11 Kotlin/JVM JUnit tests passed; risk rules, lengths/fragments/IPv4/IPv6 metadata, numeric rules, upload windows/overflow and signature parsing/matching.
- `scripts/native-tests.ps1 -CompileAndroid`: scanner/database/SAF/signature sources compile against Android API 36. Not full React Native native-module compilation or APK assembly.
- React Native codegen accepts spec and produces Java/JNI with configured package.
- Standard debug key generated with keytool; no release signing configuration/credentials invented.

## Failed checks / blockers
- Android assembly failed: uncached `com.ncorti.ktfmt.gradle` 0.22.0 dependency in RN Gradle plugin. Initial wrapper failed trying to write outside workspace; build scripts now use workspace Gradle home. Cached Gradle 9 used for the dependency-resolution attempt.
- npm online request returned ECONNRESET; HTTPS direct download also failed. Subsequent install stalled and was stopped. Automatic approval rejected escalated npm installation because sandbox escalation is disabled.
- Manifest now pins matching RN 0.83.1 Babel/Metro/TypeScript configs and React renderer 19.2.3, but recovered installed Babel/Metro are 0.79.2 and renderer 19.0.0. They must be replaced by a proper install.
- Metro failed: old recovered Metro config lacks RN 0.83 API. Not running; USB Metro connectivity unverified.
- UI Jest suite failed before tests: recovered Babel/Hermes parser cannot parse RN 0.83 syntax, after correcting library mocks/transform config. No UI render/navigation/theme test success claimed.
- Final ADB check: serial 8do7ob9tqktogyei unauthorized; approve USB debugging. Device properties remain unknown.
- No APK generated; app not installed/launched. Expected future output: android/app/build/outputs/apk/debug/app-debug.apk.

## Incomplete / unsupported
- Entire local VPN forwarding integration, live connection history/statistics/charts, DNS inspection, IP/domain firewall enforcement, exfiltration behavior integration, network interruptions and attribution. Tested primitives are not enforcement; no service is registered or traffic captured.
- System-wide camera/microphone live/history events in STANDARD mode; no simulations. Optional ADB/Shizuku/root access is not implemented.
- Signed threat-feed updates/import; comprehensive malware coverage; threat-table mirroring of bundle.
- WorkManager/continuous background monitoring, device install broadcasts, live permission-change notifications, configurable network notification thresholds and historical network reports.
- MediaStore-wide Downloads, full large-file duplicate analysis, persistent folder grants and other apps' private cache cleanup.
- Device/emulator UI/integration/performance/background/lock/HyperOS tests, native framework permission/metadata tests and migration tests.
- Full native bridge compilation, successful Android build, validated dependency lock and upgrade from unsupported offline RN baseline. Release signing/installability and final binary license audit.

## Next concrete steps
1. Restore npm/Gradle download access and install coherent pinned dependencies; generate/validate lockfile and move to an active RN matrix.
2. Run UI and full Gradle tests; build debug APK.
3. Approve USB debugging, run npm start and npm run deploy; verify actual screen/logcat/Metro behavior.
4. Perform the controlled-device checklist in TESTING.md before marking standard features complete.
5. Integrate a maintained, licensed local forwarding engine and protected transport; validate end-to-end networking before making monitoring available.

## Retry after explicit user authorization — 2026-10-07
- Retried normal `npm install --offline=false --cache .npm-cache --fetch-retries=0 --fetch-timeout=10000 --ignore-scripts --no-audit --no-fund`. Failed with EIDLETIMEOUT contacting registry.npmjs.org:443; direct HTTPS connectivity also timed out. Evidence: artifacts/retry-npm-install.log.
- Copied the existing Gradle 9.0.0 wrapper distribution into the workspace Gradle home, removing the need to download the wrapper itself. Retried online Android assembly; it stalled and was stopped. Offline retry successfully compiled the React Native settings plugin (6 tasks executed), then failed resolving uncached Android Gradle Plugin 8.12.0. Evidence: artifacts/retry-android-build.log. This is now the observed dependency blocker, beyond the earlier ktfmt failure.
- Kotlin daemon connections failed in the restricted environment and fell back to in-process compilation. The build script now requests the supported in-process strategy explicitly; this does not change Android security settings.
- Repeated the offline build with that explicit strategy: failed in 35 seconds on the same missing Android Gradle Plugin 8.12.0, with all six prerequisite tasks up to date. Evidence: artifacts/retry-android-build-inprocess.log.
- Recovered local dependency files after npm's failed installation and repaired the nested dependency graph. Recovery now preserves declared package-version pins instead of silently replacing them with older cached versions.
- Updated the Node test command to `--test-isolation=none`, which avoids restricted child-process spawning. All 10 JavaScript/SQLite tests passed again; TypeScript checks passed again.
- Retried Metro; it still fails because cached Metro config 0.79.2 lacks RN 0.83's expected API. Correct matching packages remain absent.
- Repeated ADB checks still show serial 8do7ob9tqktogyei unauthorized. USB debugging approval must be accepted physically on the phone. No properties were inferred, and installation was not attempted without authorization/an APK.
- APK existence check returned false. No APK, launch, phone tests or Metro connection has been achieved.

## Dependency installation and USB authorization follow-up � 2026-10-07
- User completed online npm installation from an external terminal; reported TypeScript success and all 10 Node tests passing. npm reported 69 dependency vulnerabilities; audit triage remains pending, and no forced upgrades were applied.
- Independently verified ADB now lists serial 8do7ob9tqktogyei as device. Observed manufacturer Xiaomi, model 24117RN76G, Android 15, API 35, ABIs arm64-v8a/armeabi-v7a/armeabi.
- Independently executed UI Jest suite after installation: all 4 tests passed (unavailable network state/settings bridge, theme persistence bridge, empty state, honest dashboard). These are component tests with test-only native fixtures, not device UI tests.
- Started Metro v0.83.3 for React Native 0.83 on port 8081; HTTP /status returned packager-status:running. DevTools installation emitted spawn EPERM under the session restrictions; Metro remained responsive.
- ADB reverse tcp:8081 tcp:8081 succeeded and appeared in reverse --list. Device app loading through Metro remains unverified until APK launch.
- User's Android build is running externally; no competing build was launched. Debug APK still absent at latest check. Compilation, installation and runtime success remain pending.

## SDK path build failure fixed � 2026-10-07
- Reproduced the reported build failure with --stacktrace. The root cause was SdkLocator.validateSdkPath reading unescaped Windows backslashes from android/local.properties; evidence artifacts/build-stacktrace.log.
- Corrected local.properties and changed scripts/android.ps1 to validate/resolve the SDK directory and generate its Java-properties value using forward slashes and escaped metacharacters. Documented the failure and remedy in DEVELOPMENT.md.
- Retried Android assembly offline. The original SDK path exception is gone and configuration reaches :react-native-gesture-handler. Build now requires uncached AGP 8.10.1 and Spotless 7.0.4 from that dependency; evidence artifacts/build-sdk-fixed.log. The external terminal must download those with npm run build:android.
- No APK or installation success claimed. The restricted-session metrics settings warning is separate from the original path error.

## USB build/deployment retry � 2026-10-07
- User authorized USB installation. ADB reconfirmed serial 8do7ob9tqktogyei in device state; Tessiv package is not installed and debug APK is absent.
- Retried normal Android assembly. It reached dependency configuration and stalled with session network disabled. Stopped only this attempt's daemon (PID 25960) before an offline diagnostic retry; the resulting daemon-disappeared message was caused by that deliberate stop.
- Offline diagnostic build failed in 45 seconds: Gesture Handler's Gradle classpath has uncached transitive dependencies including apksig/apkzlib 8.10.1 and Spotless dependencies. Evidence artifacts/usb-build-offline.log. A normal external-terminal Gradle build is still required to download dependencies.
- Metro HTTP check timed out. No USB installation, launch or Metro app connection succeeded in this retry.

## Debug manifest merge fixed � 2026-10-07
- Added tools:replace for android:usesCleartextTraffic exclusively in src/debug/AndroidManifest.xml to resolve the conflicting main/debug attributes.
- Added debug-only network-security configuration: base cleartext denied; localhost, 127.0.0.1 and Android emulator host 10.0.2.2 allowed for Metro. Release main manifest remains usesCleartextTraffic=false.
- Offline Android verification executed 107 tasks (36 executed, 71 up to date). processDebugMainManifest, processDebugManifest and processDebugManifestForPackage all passed. Inspected merged debug manifest to confirm the override and debug network configuration.
- Full build then failed resolving uncached Java/Kotlin/Android dependency artifacts for library compilation, including Worklets. Evidence artifacts/manifest-fixed-build.log. Normal external-terminal build must download these before APK generation; no install or launch claimed.

## Successful debug build and USB installation � 2026-10-07
- User's external-terminal Gradle build reported BUILD SUCCESSFUL (239 tasks; 136 executed, 103 up to date; 42m23s).
- Independently verified debug APK exists at android/app/build/outputs/apk/debug/app-debug.apk, size 182277107 bytes.
- Ran npm run deploy against authorized Xiaomi serial 8do7ob9tqktogyei: adb install -r returned Success; MainActivity launch succeeded; process PID 25035 and resumed activity verified.
- Started Metro on port 8081 and verified HTTP 200; ADB reverse is present. App logs confirm isMetroRunning=true and loading its JavaScript bundle over USB. First bundle compilation/UI render validation is still underway.
- DevTools installer emits spawn EPERM in this session, but Metro serves requests and compiles the bundle.
- First Metro bundle completed (1415 modules); app logs confirmed Running Tessiv with Fabric. Visually inspected onboarding and Home screenshots from the physical phone.
- Device smoke checks passed: five tab screens, real PackageManager audit (491 accessible apps, 121 review findings), honest unavailable network state. Findings are heuristic review signals, not malware verdicts.
- Force-stopped and relaunched only Tessiv; onboarding completion and audit totals/timestamp persisted. New PID 26542; targeted AndroidRuntime/ReactNativeJS logs showed no fatal app error in the inspected launch interval.
- APK install/launch and Metro app connectivity are now verified. Release signing, exhaustive settings/privacy/storage/notification/device lifecycle tests, dependency audit triage and VPN forwarding remain incomplete. TESTING.md updated to distinguish current passes from historical failures.

## Private GitHub repository preparation � 2026-10-07
- User requested a private Tessiv GitHub repository and source push. Initialized local main repository and hardened .gitignore to exclude native C++ caches, editor metadata, all keystores/signing containers and environment files, in addition to dependencies/build outputs/device artifacts.
- Source scan found no private key/token patterns in inspected application/native/scripts/assets. GitHub CLI identifies active account waleedmustafa971, but auth validation timed out; no token was read or printed.
- gh repo create Tessiv --private failed with POST api.github.com/graphql context deadline exceeded; direct api.github.com HTTPS connectivity timed out. Remote creation/privacy/push could not be verified.
- Initial staging attempted generated .cxx files before their ignore rule was added and failed writing a Git object. No commit was created. A stale .git/index.lock remains; automatic approval rejected its removal because sandbox approval is disabled. External-terminal cleanup/staging/commit is required.

## Security hub roadmap: risk priorities and audit changes � 2026-10-07
- Implemented informational/moderate/high native priorities. Installer uncertainty and requested permission combinations alone are informational; granted SMS reading and enabled roles carry contextual review explanations. Combined accessibility/granted SMS/requested-overlay capability has high review priority, without claiming overlay authorization or malware.
- Home, application filtering/sorting/rows, app details and scan notifications distinguish actionable review from informational signals. Explicit user trust remains separate from no-rule-findings. Existing device snapshots need a rescan after the new APK is built.
- Added Kotlin ScanChanges: baseline-aware comparisons of requested/granted permissions, enabled accessibility/admin roles, version/update metadata, installer source and visible certificate history. Change events and scan replacement are committed in one SQLite transaction. Legacy snapshots without role fields do not fabricate transitions; disappearing packages are not reported as proven uninstalls.
- This is comparison during scans, not continuous background watching. No new network, firewall, sensor, certificate-reputation or integrity capability is claimed. ROADMAP.md preserves the user's broader priorities and dependency validation gates.
- Researched Android VPN documentation and HevSocks5Tunnel (MIT, documented Android IPv4/IPv6 TCP/UDP support). It remains an unbundled candidate; protected local relay, attribution/enforcement integration and end-to-end tests are pending.
- Verification: TypeScript passed; 11 Node/SQLite tests passed; 14 Kotlin JVM tests passed; 4 UI component tests passed after final UI changes; git diff --check passed.
- Added optional -Architecture arm64-v8a to scripts/android.ps1; default remains all architectures. Build retry compiled the updated Kotlin successfully, then stalled at Worklets buildCMakeDebug/ninja with no compiler progress. Stopped this attempt's Ninja PID 20768 and Gradle daemon PID 3544. Initial direct Gradle attempt also needed quoted PowerShell property arguments; helper now supplies an argument array. Evidence artifacts/priority-build.log.
- No new APK or installation of this increment is verified; the previously verified APK/phone build remains the earlier implementation. Complete the current source build in an external terminal: npm run build:android -- -Architecture arm64-v8a.
- Git staging for this increment was denied creating .git/index.lock. No commit or GitHub push of these changes succeeded.

## Agent handoff and updated APK verification � 2026-10-07
- Created HANDOFF.md with source/repository/device state, test boundaries, all missing feature groups, blockers, exact resume commands and security constraints. AGENTS.md and README.md link it; corrected stale unauthorized-device statements in ANDROID_LIMITATIONS.md and described ScanChanges in ARCHITECTURE.md.
- Found newer arm64 APK (57408445 bytes, modified 13:20:24); SHA-256 ADE2536437D560F3717E8F6E6A345BB7E4B720EB2DBAA8C200C9F205AC2F9E3A. Signature verification passed (v2) and DEX contains ScanChanges. No bundled assets/index.android.bundle: standalone operation without Metro remains missing.
- User subsequently reported BUILD SUCCESSFUL in 1m12s. Installed this APK via npm run deploy; ADB returned Success and launched MainActivity. Package update time observed as 13:24:25, Metro HTTP status running. This supersedes the previous restricted-build failure as the latest build/deployment outcome.
- Ran real audit and inspected updated Home: 491 analyzed; critical 0, high 0, moderate 12, informational 109, trusted 0, no rule findings 370. Informational app detail rendering observed. No malware/safety verdict inferred.
- Force-stop/relaunch started a new JS process. An initial failed UI dump would have left stale contents, so its apparent persistence result was discarded. Later fresh dumps showed other navigation screens; a complete current-build Home persistence test is not claimed. Earlier APK persistence tests and new unit tests remain valid only within their stated scopes.
- Current uncommitted changes and handoff files still need Git commit/push from an environment permitting .git writes. Remote HEAD/private visibility are not newly verified.

## Landing page work - 2026-10-07

- Implemented landing/dist: responsive editorial design, Tessiv SVG branding, labeled illustrative privacy interface, scroll reveals, reduced-motion support, keyboard navigation, actual current features, local-processing principles, version/compatibility, honest roadmap, and FAQ.
- JS syntax, local assets/content/navigation checks, main TypeScript check, PowerShell parsing, and local HTTP 200 passed. Playwright and direct Chrome launch were blocked by WinError 5 IPC access. Responsive browser tests remain pending.
- Sites project registered once; ID persisted in landing/.openai/hosting.json. Publication workflow returned Unable to prepare the Site. No public deployment, source push, or successful browser rendering is claimed.
- Added non-debuggable standalone build variant and explicit BuildConfig.DEBUG ReactHost developer support. Added scripts/build-standalone.ps1 and landing/prepare-download.ps1 to verify bundled JS, ARM64 Hermes, signature, and actual SHA-256 before enabling download.
- Offline assembleStandalone and packageStandalone failed: uncached com.android.tools.lint:lint-gradle:31.12.0. No standalone APK generated. No USB device connected. Download remains explicitly unavailable pending a valid bundled build.
- Follow landing/README.md for preview/build/check/resume commands. Native compilation, standalone phone launch, public delivery, hosting APK size limits, and visual browser QA remain outstanding.

## Device check, special access, background watch and DNS monitor - 2026-10-07

- Committed the pending standalone build variant and landing page separately as `802dcd3`. Git writes worked in this session; the earlier `.git/index.lock` blocker did not recur.
- **Device check** (new stack screen, `device/DeviceIntegrity.kt`, `engine/IntegrityRules.kt`, `engine/Attestation.kt`):
  - Uses public APIs to read screen lock, strong biometrics, storage encryption, security patch age, developer options, USB and wireless debugging, build type/tags, su-path root indicators, user-installed CA certificates, VPN presence, Private DNS mode and HTTP proxy.
  - Boot state comes from a throwaway hardware-attested EC key with a fresh challenge, generated once per boot. Its certificate chain must verify to a pinned SPKI hash of Google's published attestation roots (RSA key shared by all RSA roots, plus the 2025 ECDSA "Key Attestation CA1"). The roots were fetched from developer.android.com this session.
  - Software attestation, an unrecognized root or a broken chain yields unavailable or review, never "verified". Play Protect is reported unavailable (no public API). Transitions between checks become `system` timeline events; VPN, Private DNS and biometric changes are excluded as network or user noise.
- **Special access** (`engine/SpecialAccess.kt`, AppScanner, RiskRules, ScanChanges, Privacy and AppDetails):
  - Records per-app App Ops state for display over apps, install unknown apps, usage access, modify settings and all-files access. Also records the notification-listener setting (unavailable if Android refuses the read), background location, and battery-optimization exemption.
  - MODE_DEFAULT resolves through the permission grant, as Android does.
  - New review rules: install-apps allowed and notification access allowed are moderate. A non-Play app with accessibility enabled plus overlay or notification access is high, and its explanation names legitimate uses.
  - Special-access transitions are compared between scans. Snapshots without the field never produce events.
  - The Privacy tab now covers 12 access types, with counts and links to Android settings.
- **Background watch** (`watch/`):
  - Off by default. Settings offers 1, 6 or 24 hours, implemented as a persisted framework JobScheduler periodic job (battery-not-low), so no WorkManager dependency was added.
  - While the process runs, package broadcasts schedule a coalesced check about a minute later.
  - `PackageManager.getChangedPackages` (boot-count aware) confirms removals; other disappearances stay unreported.
  - Background runs also re-run device checks. Optional coalesced notifications are lock-screen private, and routine app updates stay silent.
  - Foreground and background audits are serialized, and SecurityDatabase is now a process singleton.
- **DNS monitor** (`network/DnsVpnService.kt`, `NetworkMonitor.kt`, `Traffic.kt`, `engine/DnsPacket.kt`, Network tab):
  - A user-started local VPN that routes only `10.111.222.2/32` and excludes Tessiv's own UID.
  - Each lookup goes over a protected socket bound to the underlying network, to that network's own resolvers. Replies are matched by server and transaction ID.
  - Lookups matching user domain rules (including subdomains) or per-app rules get NXDOMAIN. TCP to the resolver address is reset so DoT probes and DNS-over-TCP fail fast.
  - App attribution uses `getConnectionOwnerUid`.
  - Recent lookups are kept in memory; per-app/domain aggregates are batched into `network_connection` every 15 seconds; rules live in `firewall_rule`.
  - The UI confirms before replacing another active VPN, warns when strict Private DNS bypasses the monitor, and states DoH and hard-coded-address limits. `VpnService.prepare()` is called only on explicit start, because it silently replaces another VPN for an already-approved app.
  - Live device throughput comes from TrafficStats. Per-app Wi-Fi/mobile totals come from NetworkStatsManager after the user grants Usage access.
  - The dashboard says "DNS Monitoring Active", not "Protection Active".
- Verification in this session:
  - `npm run build` (TypeScript) passed.
  - `npm test`: 14 Node/SQLite tests passed.
  - `scripts/native-tests.ps1`: 29 Kotlin JVM tests passed (15 new). They cover DER and attestation parsing, truncation rejection, the real Google RSA root pin and chain path, integrity statuses and transitions, App Ops mode semantics, special-access rules and changes, confirmed removals, DNS parse/refusal/compression bounds, domain validation, IPv4/IPv6 UDP checksums and TCP reset construction.
  - `native-tests.ps1 -CompileAndroid` compiled the device and network collectors against API 36.
  - `npm run test:ui`: 5 component tests passed. The old unavailable-network test was replaced by DNS-coverage and VPN-coexistence confirmation tests.
  - Gradle `:app:assembleDebug` for arm64 succeeded (2m32s, codegen regenerated). The APK is 62,050,541 bytes, SHA-256 `6e2c7d0657cd531768741a91a6042129219f1cb453aa0dca1f768fa43dbd7a98`. The merged manifest contains both services and the new permissions.
- **Not verified on a device.** No phone was connected over ADB this session, so the new APK was not installed. Outstanding device tests:
  - Attestation result on the Xiaomi.
  - Readability of the notification-listener and `adb_wifi_enabled` settings on Android 15.
  - VPN consent, start/stop/revoke, real lookup forwarding and attribution, NXDOMAIN blocking.
  - Private DNS automatic versus strict behaviour.
  - Usage access flow and NetworkStatsManager totals.
  - JobScheduler timing under HyperOS; notifications.
  - Battery and network-change behaviour while the monitor runs.

## Cache cleaner and live dashboard - 2026-10-07

- The user ran the HANDOFF update and the commit/push of the previous increment (`019ba66`); `origin/main` matched it.
- **Live status on Home** (`device/Vitals.kt`, Meter component), refreshed every 2 seconds only while Home is visible:
  - RAM used/total and Android's low-memory flag (ActivityManager.MemoryInfo).
  - Internal storage (StorageStatsManager, marketed capacity).
  - Heat: battery temperature plus PowerManager thermal status and headroom; `heatLevel` reports the worse of the two.
  - Battery level, charging state and battery saver.
  - Live download/upload rates.
  - CPU temperature and CPU load are not readable by ordinary apps and are not shown.
  - **Verified on the Xiaomi (Android 15):** 60% RAM (4.5 of 7.5 GB), 57% storage (103.6 GB free of 238.4 GB), Normal heat at 32.0 °C with thermal status None.
- **Cache cleaner** (`device/CacheCleaner.kt`, CacheCleaner screen, Home card):
  - Measures cache with StorageStatsManager after the user grants Usage access. Per-app queries run on 4 threads, and overlapping measurements are shared.
  - **Verified on the phone:** 8.3 GB of cache in 264 of 491 apps (largest: Play Store 1.8 GB, Chrome 1.7 GB, Facebook 824.9 MB). Tapping an app opened its HyperOS App info page.
  - Every listed app has a checkbox, plus Select all / Select none. Unticked apps are remembered in the `cacheKeep` setting.
  - With nothing kept, "Clean all" uses Android's `StorageManager.ACTION_CLEAR_APP_CACHE` dialog. Android lets an app open it only with All files access, which the UI requests with an explanation. The amount freed is measured before and after; it is not estimated.
  - Android has no public API for clearing only some apps' caches, so keeping any app switches to a guided clean. Tessiv opens each selected app's page in turn, measures that app when the user returns, and totals the bytes freed. No accessibility automation is used.
- **Device finding:** on this HyperOS build, Android's `CacheClearingActivity` (MediaProvider module 371513040) closed about 40 ms after launch, without a dialog and without logging. Reading the AOSP source showed the only silent exit is a missing calling package. Tessiv now launches it with `ActivityOptions.setShareIdentityEnabled(true)` on Android 14+. A close faster than 700 ms is reported as "refused", and the UI offers the guided clean instead. **Whether the identity fix makes the dialog appear has not been confirmed on the phone yet:** the user was using the phone, so automated testing stopped. A screenshot accidentally captured during that test was deleted.
- Tests: TypeScript passed; 17 Node tests (heat, capacity, keep-list and plan logic), 29 Kotlin JVM tests and 9 UI tests (live readings, measured total, All files access explanation, usage-access gate, select all/none and mode switching) passed. Gradle arm64 debug build succeeded and was installed by USB.

## Automatic cache cleaning (accessibility) - 2026-10-07

- The user reported that the guided clean worked, but asked for cleaning to happen without moving between apps by hand. A test showed `pm clear --cache-only` (shell level, the basis of a Shizuku approach) hangs on this HyperOS phone. The user chose an optional accessibility service.
- `cleaner/CacheCleanerService` (accessibility) and `cleaner/AutoClean`:
  - For each selected app, Tessiv opens its App info page (clearing the previous Settings task), finds and taps the cache controls, measures that app's cache again, and moves on.
  - A top-of-screen accessibility overlay shows progress; tapping it stops the clean. Tessiv returns to the front at the end and records a timeline event with the measured bytes freed.
  - Each app has a 12-second timeout and is then skipped.
- Safety logic lives in the pure `engine/CacheClickPlanner`, with 5 JVM tests:
  - It only ever clicks "Clear cache".
  - It opens HyperOS's "Clear data" chooser or the AOSP storage entry only when the page visibly belongs to the target app.
  - It confirms a dialog only if it mentions cache and contains no data-deletion wording; otherwise it presses Back and skips the app.
  - It inspects only `com.android.settings`, `com.miui.securitycenter` and `com.google.android.settings` windows, and only while a clean the user started is running.
  - Localized "Clear cache" is read from the Settings app's own resources (AOSP); HyperOS labels are English-only for now.
- If the service is off, the UI explains what it can and cannot do and opens Accessibility settings. It also mentions Android's "Allow restricted settings" step for sideloaded apps, and offers the manual one-by-one mode instead. Cleaning starts automatically once the service is on.
- Verified: 34 JVM tests, 17 Node tests, 9 UI tests and TypeScript passed; the arm64 build installed; Android lists `CacheCleanerService` (off by default). **Not yet verified on the phone:** an actual automated clean, which needs the user to turn the service on and agree to clearing selected apps' caches.
- Note: once the service is on, Tessiv's own audit flags Tessiv as an app with an enabled accessibility service, which is accurate.

## Optional on-device AI Security Analyst - 2026-10-07

- **Runtime:** LiteRT-LM (`litertlm-android` 0.16.1, Apache-2.0, arm64 JNI library about 21 MB). Version 0.18.0 needs Kotlin 2.4. Every release from 0.9 to 0.16.1 ships Kotlin 2.3 class metadata, and this Kotlin 2.1.20 toolchain reads up to 2.2. The app module therefore compiles with `-Xskip-metadata-version-check`; the build succeeded. MLC LLM was not needed.
- **Model:** `litert-community/Gemma3-1B-IT/gemma3-1b-it-int4.litertlm`, 584,417,280 bytes. The repository is gated: an anonymous request returned `401 GatedRepo`. Tessiv therefore offers a download with the user's own read token (not stored, sent only to huggingface.co) or the import of a file the user already has. The hash is not public, so SHA-256 is recorded on install and displayed. The model is never bundled; the APK grew from 62 MB to 84 MB for the runtime only.
- **Native code:** sanitizer, allowlisted finding facts, event digest, prompt builder with budget and untrusted-data rules, knowledge base (24 entries) with retrieval, capability and availability states, verified model files, and a resumable downloader (all JVM-tested). Also the context assembly, the inference service (lazy load, single thread, streaming, cancel, idle and memory-pressure unload) and the download foreground service.
- **UI:**
  - The AI Security Analyst screen: enable, status, model name, version, license, storage, SHA-256, inference state, RAM, download/import/initialize/unload/update/delete, and idle timeout.
  - The Ask Tessiv chat, with suggestions and app-specific questions.
  - "Explain with Tessiv AI", "Why was this flagged?", "Recommended actions" and "Ask about this app" on App details.
  - Today and this-week summaries on Home and Activity.
  - Every answer shows "What Tessiv shared with the AI".
- **Tests:**
  - 45 Kotlin JVM tests (11 for the AI): availability states, capability rejection, sanitization of secrets and injection-shaped names, allowlisted facts, the system-prompt rules, prompt budget and truncation, a bounded event digest, knowledge retrieval, model finish/import/delete, a resumable download that never sends the token to the redirect host (local HTTP servers), and a clear gated-access error.
  - 12 UI tests: the AI-disabled state, the download token being used once and cleared, delete confirmation, and token streaming filtered by request id.
  - 17 Node tests; TypeScript passed.
- **Device:** the APK built with LiteRT-LM. The first install attempt failed with `INSTALL_FAILED_USER_RESTRICTED` because the phone was asleep and locked, so HyperOS could not show its USB-install confirmation. An installer was waiting for unlock. On-device inference has not been run yet: it needs the user's Hugging Face token or a model file.

## Test-phone validation - 2026-10-07 (Redmi 9 M2004J19C, Android 10, MIUI 12, 3.7 GB RAM)

- The user connected a different, passcode-free test phone and authorized Tessiv's install, its permissions and testing. Tessiv was freshly installed; HyperOS USB-install prompts were approved by automation.
- **Verified on the phone:**
  - First audit: 303 apps.
  - Live status: RAM, storage, battery 26 °C, thermal None.
  - Device check: TEE attestation reported a locked bootloader and verified boot, with the chain anchored to the pinned Google root. The June 2021 patch, USB debugging and the missing screen lock were flagged.
  - DNS monitor: VPN consent was approved and `tun0` routed only 10.111.222.1/32. Lookups were forwarded to the network's resolvers. A rule for `neverssl.com` blocked it and its subdomains while `debian.org` still resolved. On Android 10, lookups are attributed to the system resolver (UID 1051); the UI now says so.
  - Per-app data usage and the Privacy special-access counts.
  - Background watch job 4101 persisted.
  - Auto-clean through accessibility on MIUI 12 (Clear data › Clear cache › OK): 2 of 2 apps cleared, 30.5 MB measured.
  - AI: the capability gate passed after the threshold fix; the gated Gemma download without a token showed the 401 guidance; import through the system picker worked. With the ungated stand-in Qwen3-0.6B int4 (Apache-2.0, not the product model), LiteRT-LM loaded on CPU in 4.8 s (process about 1.3 GB) and streamed a complete answer of 657 characters in about 55 s.
- **Fixed after device findings:**
  - First tap ignored while the keyboard is open.
  - Onboarding copy.
  - Resolver attribution note.
  - The 4 GB-class RAM threshold, now 3.5 GiB.
  - The MIUI "Clear all data" relabel after confirming caused a safe-but-wrong back-out; actions are now finished once "Clear cache?" is confirmed.
  - Stale download error after import; an imported non-catalog file is no longer labelled Gemma.
  - Thinking disabled and `<think>` text stripped.
  - Plain-text answers.
  - Stop: native cancel during prompt processing took about 19 s, so the UI now stops immediately.
- **Not yet verified on the device:** the last batch of fixes (thinking off, plain text, instant Stop, labels) passed TypeScript, 12 UI and 46 JVM tests but was not rebuilt or installed. Also untested: AI unload/delete on the device, inference with the real Gemma 3 1B (needs the user's Hugging Face token), and the Android 11+ clean-all dialog. The UI dump helper fails while Tessiv's accessibility service is on (MIUI 12).
- **Left on the test phone:** the stand-in model imported in Tessiv (delete it in AI Security Analyst), `/sdcard/Download/qwen3-0.6b-test.litertlm`, the accessibility service off (turned off for UI automation), the background watch at 1 h, and the screen timeout set to 30 minutes.

## No-login model option - 2026-10-07

- The gated Gemma 3 1B download needs a Hugging Face sign-in, which Claude may not perform with the user's password. The user chose to add **Gemma 4 E2B Instruct** (`litert-community/gemma-4-E2B-it-litert-lm`, Apache-2.0, ungated; 2,588,147,712 bytes; SHA-256 `181938105e0eefd105961417e8da75903eacda102c4fce9ce90f50b97139a63c` pinned from the Hugging Face API). An anonymous request returned a 302 to the public CDN.
- Multi-model catalog: each model has gated flag, pinned hash (when public), minimum total RAM and free RAM to load. Tessiv recommends the largest model the phone can run (6 GB-class phones get Gemma 4 E2B, 4 GB-class phones Gemma 3 1B). Users can switch models; switching cancels downloads and unloads the engine. Downloads that fail the pinned hash are deleted. The token sheet only appears for gated models.
- Tests: 47 JVM (catalog recommendation, per-model capability and load checks, hash-mismatch rejection), 13 UI (ungated download without a token), TypeScript.
- Not verified: an end-to-end Gemma 4 E2B download on the laptop (the network slowed to about 100 KB/s) and inference on a phone with 6 GB or more of RAM.

## Standalone fix, AI fact fixes, landing update and product film - 2026-10-08

- **Standalone APK now runs without Metro.** The `standalone` build type (bundled JS, `debuggable false`, libraries falling back to their debug native builds) crashed at startup with SIGSEGV in `RNSBottomTabsProps`/`YogaStylableProps`. Cause: the app's own `libappmodules` was compiled as RelWithDebInfo (NDEBUG) while the React Native libraries were Debug. React Native props have debug-only members, so the two layouts disagreed. Fix: `jniDebuggable true` plus `-DCMAKE_BUILD_TYPE=Debug` for the app's CMake build. Built with `scripts/build-standalone.ps1 -SkipLint`; lintVital tasks were skipped because their dependency downloads stalled on this network. APK: 80,671,883 bytes, SHA-256 `8dce9d64660fc15ed8ceef2f8893e13d35d82cfd115d44d0e242329a7d651f62`, debug-signed (not a release). Installed on the Android 10 test phone (M2004J19C) at 2026-10-08 00:36 and used with no Metro and no `adb reverse`. Live status, cache measurement (431.2 MB across 303 apps), Device check, Privacy, DNS lookups and Ask Tessiv all ran. A real "Background check completed" timeline entry was observed earlier.
- **AI fact fixes.** With the stand-in model, the analyst misread the context: it called 303 apps "updated", reported 246 "review findings" and quoted a raw epoch timestamp. `SecurityContext.overview()` now sends explicitly named counts (`appsNeedingReview`, a critical/high/moderate breakdown, informational-only, no-findings, trusted) and a formatted `lastAudit`. `EventDigest` adds deterministic `changes` counts (apps first seen, updated or removed; permission, special access, signing, device setting and DNS rule changes; cache cleans) so the model does not infer them from wording. 47 JVM tests pass, including the new assertions.
- **Answers are still not reliable with the stand-in.** Even with the new facts, the Qwen3-0.6B stand-in gave poor answers on the phone. It answered "No notable events" with "Review findings: 0" while 12 apps needed review, said it had no data for the accessibility question, and duplicated the MODERATE group with raw enum names. That is a 0.6B test model, not the product model. Gemma 3 1B and Gemma 4 E2B inference remain untested: Gemma 4 E2B needs a phone with 6 GB or more of RAM, and Gemma 3 1B needs the user's own Hugging Face sign-in.
- **Landing page (Codex).** Codex CLI 0.160 (`codex exec -s workspace-write`, brief on stdin) updated `landing/` with ten feature sections covering every shipped capability, an updated roadmap and FAQ, and a Film section that appears only once the video loads. Claude reviewed and fixed its character-encoding damage. The film, poster and VTT are now in `landing/dist/media/`. `serve.mjs` now serves `video/mp4`, `text/vtt` and images with the correct types, plus byte ranges for seeking; under `nosniff`, Chrome rejects a caption track served as octet-stream. Captions are burned into the picture, so the VTT track is no longer `default`, which avoided double captions. Checks: `node landing/check.mjs`; `landing/test-ui.py` at desktop, tablet and mobile sizes; headless Chromium played the film (116.2 s, 1920x1080, track available, no page errors).
- **Product film** (`media/film/`, see its README): 1:56, 1080p30, 11 scenes covering app audit, device check, privacy, background watch, DNS monitor, cache cleaner, live status, the AI analyst and the private-by-design principles. The phone UI shots are real Tessiv screenshots from the test phone. The AI scene shows the Ask Tessiv screen with a typed question and no generated answer, because the stand-in's answers were not accurate enough to show.
  - Narration: offline Piper TTS with the public-domain LJ Speech voice. The lessac voice was rejected because its training data is under a research-only licence.
  - Music: "Clean Soul" by Kevin MacLeod, CC BY 3.0, credited on screen and in `THIRD_PARTY_NOTICES.md`. FreePD has closed.
  - Audio: voice ducks the music, two music copies are crossfaded to cover the length, peak -1.0 dBFS, mean -18.5 dB.
  - Raw screenshots, the voice model, the music download and render intermediates are gitignored.
- **Test phone state:** the accessibility auto-clean service is re-enabled; the DNS monitor was running; dark theme; background watch 1 h; screen timeout 30 min. The Qwen stand-in is still imported (delete it in AI Security Analyst), and `/sdcard/Download/qwen3-0.6b-test.litertlm` remains.

## AI analyst: battery clues, question routing, GPU attempt - 2026-10-08

- **Why the user got "not known":** Android does not give regular apps per-app battery use (only system apps with BATTERY_STATS), and the AI had no power-related facts. That answer was honest but not useful.
- **Battery clues** (`PowerFacts`, sent only for battery questions):
  - The phone's battery state.
  - Apps with unrestricted battery (exempt from optimization), with Tessiv excluded because it needs that for the watch.
  - Apps with background location, and the number of user apps that start at boot.
  - Top screen time and foreground-service time over about the last 24 hours, from UsageStatsManager. Android's daily buckets start before midnight, so "today" would overstate; one MIUI app showed 884 minutes at 09:11.
  - Top data use today.
  - A note that these are clues, not measurements.
  - A new knowledge entry explains where the real per-app list lives (Settings > Battery). For battery questions the prompt also forbids calling any app "the one using the most power".
- **Question routing** (`QuestionRouter`): free-form questions now carry only the related data. Topics are battery, network, activity, review, device and access; access questions list which apps hold that capability. Unrecognised questions get review plus today's activity. The prompt cap fell from 5,200 to 3,600 characters, answers from 180 to 120 words (max 256 output tokens), and the model is preloaded when Ask Tessiv opens.
- **GPU:** the app now declares `libOpenCL*.so` as optional native libraries. Without that declaration, Android 12+ blocks an app from loading the vendor OpenCL driver. Each model tries the GPU once. A crash guard (`GpuProbe`) records progress before GPU init and before the first GPU answer, so if a driver crash kills the process, the next load uses the CPU. On the test phone (Mali-G52, Android 10), OpenCL loaded, but the Qwen stand-in file is a CPU-only build: the GPU delegate does not support `odml.swiglu`. Tessiv fell back to the CPU cleanly in about 5 s and remembers it. The GPU benefit is unmeasured until a GPU-capable model runs on a capable phone. The AI settings screen shows which chip is used.
- **Measured on the 4 GB test phone (Qwen3-0.6B stand-in, CPU):**

  | Run | Prompt | First word | Full answer | Wall time | Answer |
  | --- | --- | --- | --- | --- | --- |
  | Old build, "Which app consumes the most power?" | 5,200 cap | – | – | 51 s, model load included | 78 characters, "not known" |
  | New build, "Which apps can drain my battery?" | 3,298 characters | 32.0 s | 56.7 s | – | Correct: unrestricted apps listed, Settings > Battery steps, says Tessiv cannot see per-app drain |
  | New build, "Who can read my notifications" | 1,999 characters | 23.7 s | 33.2 s | – | Correctly names Android Auto |

  - On the first new-build battery run, the stand-in still wrote "use the most power". The battery rule fixed that.
  - The stand-in still adds a needless "Tessiv cannot see…" opener. Reading the prompt dominates the time on this 2020 MT6768 CPU, at roughly 30 to 40 tokens per second.
- Tests: 51 JVM (routing, power facts, battery rule, knowledge retrieval), 17 Node, 13 UI, TypeScript. `landing/prepare-download.ps1` now accepts React Native 0.83's `libhermesvm.so`. Its `release.json` change was reverted so the site download stays disabled.
- **Still pending:** Gemma 4 E2B on a phone with 6 GB or more of RAM, whose answer quality and GPU support are unknown; only the 4 GB phone was connected.

## Gemma 4 E2B on the Android 15 phone - 2026-10-08

- **Phone:** Xiaomi 24117RN76G, Android 15, 7.5 GB RAM, MT6789 with Mali GPU and vendor OpenCL. Tessiv (standalone build) was installed fresh, and the first audit ran.
- **Download:** the AI analyst recommended Gemma 4 E2B for this phone automatically. The in-app download (no sign-in) took about 18 minutes at about 2.4 MB/s. The on-device SHA-256 `181938105e0eefd105961417e8da75903eacda102c4fce9ce90f50b97139a63c` matched the pinned value, which completes the earlier model-hash verification step.
- **GPU works with this model:** `engine loaded: backend=gpu`. The first load took 73.4 s (one-time GPU kernel compilation, cached in the app cache directory); after reinstalling the app, the reload took 6.1 s. Process PSS while loaded was about 2.1 GB. The GPU probe recorded success. A CPU-only comparison for this model was not run.
- **Answers (real model, GPU):**

  | Question | Prompt | First token | Total | What it said |
  | --- | --- | --- | --- | --- |
  | Which apps can drain my battery? | 2,985 chars | 9.6 s | 27.0 s | Says Tessiv cannot measure per-app power and points to Settings > Battery; lists the real unrestricted apps (WhatsApp, WeChat, ADM, Authenticator, …) and the background-location holders. After the prompt fix it no longer quotes field names. One run repeated an app name. |
  | Which apps should I review first? | 2,070 chars | 7.2 s | 19.4 s | Correct moderate group of 13 apps with examples; repeated the group name once. The instruction now says each group once. |
  | Anything unusual happened today? | 1,163 chars | 7.1 s | 20.7 s | Reported the model install, the scan, no app, permission or device changes, and the DNS monitor off. Accurate. |
  | Who can read my notifications | 2,029 chars | 6.7 s | 14.9 s | Named the two apps that actually hold notification access (Bullet screen notification, Android Auto). |

- **Compared with the 0.6B stand-in on the 4 GB CPU-only phone** (32 s to the first token, 57 s total): about three times faster, with far better answers.
- UI copy no longer says the model uses about 1 GB; it shows the selected model's size. Usage access is not granted on this phone, so screen-time clues were reported as unavailable, which is correct.
- **Left on this phone:** Tessiv with the AI analyst on and Gemma 4 E2B (2.4 GB) in Tessiv's private storage. Delete the model in AI Security Analyst to free the space.

## Ask Tessiv keyboard fix - 2026-10-08

- **Bug (user report):** for a second question, the keyboard covered the question box. Cause: the app targets SDK 36 with edge-to-edge, so from Android 15 the system ignores `adjustResize` and the window no longer shrinks for the keyboard. The box was the last item in a scrolling page, so once an answer made the page long, it sat under the keyboard.
- **Fix:** Ask Tessiv is now a chat layout. The conversation scrolls, and a pinned question bar sits above the keyboard, using `useKeyboardHeight` plus the navigation-bar inset, because React Native reports the keyboard height without the bar under it. After the first question the suggestions move to a horizontal row above the bar, so the newest answer stays at the bottom; sending a question closes the keyboard. UI tests now wrap the screen in `SafeAreaProvider`, as the app does.
- **Verified on the Android 15 phone:** the bar sits above the keyboard while typing a second question and above the gesture bar when the keyboard is closed; the second answer (Gemma 4 E2B, GPU, 13.7 s) appears in view. Tests: TypeScript and 13 UI tests pass.
- Gemma still sometimes words things oddly (one answer called a group "the app Notifications"); prompt tuning is ongoing.

## Public pilot website on Vercel - 2026-10-08

- **Live at https://tessiv.vercel.app** (Vercel project `tessiv`, production). The user signed in to the Vercel CLI themselves; Claude linked the project and deployed.
- **Page changes:** pilot messaging (free, no ads, no registration, more features coming, Google Play planned); an on-device AI section covering what stays on the phone, requirements by RAM, six setup steps and measured speeds; a six-part user guide; new FAQs. Devices are described only by Android version and RAM. The film's single MIUI package name was painted out and the film re-rendered; `check.mjs` now rejects phone brands or models.
- **Download:** `landing/build-site.ps1` assembles `landing/.site` (gitignored) from `dist/` plus the verified standalone APK (`tessiv-0.1.0-pilot-arm64.apk`, 80,674,095 bytes, SHA-256 `0da5c6e81e2ab5cb4aa4104f7997690d23eee627d9d1a6eb409b02d327d6d38b`, the keyboard-fix build) and Vercel headers. The repository copy of `dist/release.json` keeps the download disabled because APKs are not committed. Deploy with `vercel deploy --prod --yes` from `landing/.site`.
- **Verified live:** page, film, VTT, release.json and APK all return 200 with the right content types; the APK is served as an attachment, and a full download matched the published SHA-256. `.env.local`, which `vercel link` writes with an OIDC token, was deleted before deploying and is excluded by `.vercelignore`; the live site returns 404 for it.
- **Caveats for users:** the pilot is development-signed, so Play Protect may warn and users must uninstall it before installing a future Play release. The site says this.

## Dependency security updates - 2026-10-16

- **Before:** `npm audit` reported 69 advisories: 1 critical, 56 high, 10 moderate and 2 low. All are in transitive build, dev-server and test tooling (Metro, Jest, React Native CLI, Babel). Of the affected packages, only React Navigation's `@react-navigation/core` (moderate) and its `nanoid` (high) end up in the APK's JavaScript bundle; both are now fixed.
- **Applied:** `npm audit fix` (no `--force`), which made in-range patch or minor updates only. Fixed packages include `shell-quote` 1.12.0 (the critical one), `ws` 7.5.13 and 6.2.6, `js-yaml` 3.15.2 and 4.3.2, `minimatch` 3.1.5, `brace-expansion` 1.1.21, `picomatch` 2.3.2, `nanoid` 3.3.20, `browserslist` 4.29.3, `compression` 1.8.2, `joi` 17.13.8, `fast-xml-parser` 5.11.2, `qs` 6.16.1, `launch-editor` 2.14.2 and `@react-navigation/core` 7.24.0. Also, the pinned `@babel/core` moved from 7.26.10 to 7.29.7. npm also removed 131 duplicate nested Babel copies. It added three MIT helpers that `fast-xml-parser` needs (`anynum`, `is-unsafe`, `xml-naming`).
- **After:** 51 advisories: 46 high and 5 moderate, with none critical or low. Every remaining high comes from just two packages:
  - `braces` 3.0.3 (via `micromatch` in Jest and Metro): no patched release exists.
  - `image-size` 1.2.1 (via Metro): fixed only in 2.x, but Metro 0.83 passes file paths, which 2.x no longer accepts, so overriding it would break asset bundling.
  Both parse only the project's own glob patterns and image assets at build time. npm's suggested fix is React Native 0.88 and Jest 30, which are major upgrades and were not done. `sprintf-js` (moderate) also has no patched release.
- **Verified:** TypeScript, 17 Node tests, 13 UI tests and 51 Kotlin JVM tests pass. A production Android bundle (`react-native bundle --dev false`) built and copied 19 assets. No Gradle APK build or device test was run for this change.

## Release 0.3 "Everyday protection" - 2026-10-16

All three 0.3 features from `FRONTIER_ROADMAP.md` are implemented. They were tested on the Redmi 9 (M2004J19C, Android 10, MIUI 12) using the standalone arm64 build.

### Scam checker for text and links
- **Engine:** `engine/ScamRules.kt`, pure Kotlin, deterministic. It works out each link's real site from the bundled Public Suffix List (`assets/public_suffix_list.dat`, MPL 2.0, version 2026-10-07). It shows Unicode and punycode forms side by side. It flags:
  - mixed alphabets and Cyrillic/Greek lookalike letters;
  - brand lookalikes (digit and letter swaps), brand names inside other sites, and brand names used only as a prefix (`paypal.com.evil.xyz`);
  - the `@` decoy, numeric and disguised numeric hosts, shorteners, `.apk` links, non-web schemes, invisible characters and right-to-left override characters.
  It also matches English and Arabic phrases for urgency, payment, codes and passwords, prizes and investment promises, delivery problems, and remote-access apps. Phrases are combined with links into levels.
  - Negations ("Do not share this code", لا تشارك) never count.
  - A message with no signs says it is not proven safe.
  - Links are never opened or expanded, and messages are never stored.
- **Thresholds (JVM test corpus):**
  - 18 scam samples in English, Arabic, mixed script and bidi: all raise a caution or warning, and 15 are warnings (the minimum is 80%).
  - 16 genuine messages, including real one-time-code texts and real company links: no warnings, and none even reach a caution.
- **Entry points:**
  - The share sheet and the text-selection menu ("Check for scams" alias), plus pasting.
  - Cold start and warm start were both verified on the phone: English via share, Arabic via text selection.
- **AI:** a new SCAM task. Facts are rebuilt natively from the message, so JavaScript cannot alter them. The model sees only a 300-character sanitized excerpt, labelled untrusted. The deterministic warnings stay on screen whatever the AI says.
  - On this 4 GB CPU-only phone an answer took 42 s, with the first token at 26 s.
  - The first prompt made the small model repeat its instructions and name a sign Tessiv had not found. The prompt was tightened and the knowledge block dropped for this task. The new prompt has not been re-measured on the device.

### Per-app internet blocker
- **Design:**
  - `network/BlockerVpnService.kt` is a separate VPN mode. Only the chosen apps are allowed into the tunnel, through IPv4 and IPv6 default routes; their packets are dropped and counted.
  - There is no `allowBypass`, and allowed and disallowed lists are never mixed.
  - A selection that validates to nothing never starts (`BlockerPlan`, JVM-tested), because an empty allowed list would capture every app.
  - The DNS monitor pauses while blocking and resumes when the user stops the blocker. Starting the DNS monitor asks first, then stops the blocker.
  - An unexpected end (revoke, service end, or the interface closing) is recorded as an event. It posts a "Protection status" notification and shows "Blocking has stopped" in the app. It is never shown as active.
- **Verified on the phone:**
  - With Chrome blocked, `example.com` never loaded, and Tessiv counted 435 dropped attempts attributed to Chrome.
  - At the same time, `ping 1.1.1.1` and a TCP connection from the shell (an unblocked app) succeeded.
  - After stopping, Android showed no VPN and Chrome loaded `example.com`.
  - Switching between the two modes, with confirmation, worked in both directions, and the DNS monitor really resumed (an Android VPN network was connected).
- **Not tested yet:**
  - IPv6 traffic, QUIC and encrypted DNS against controlled endpoints;
  - Wi-Fi/mobile switching, screen lock and reboot;
  - another VPN app taking over;
  - uninstalling and reinstalling a blocked app;
  - battery use.
  - The other-VPN confirmation exists but no second VPN app was available.
  - After a reboot the blocker is off until started again; the UI says so.

### Screenshot and QR scam review
- **How it reads images:**
  - The system picker is used: the photo picker on Android 13+, the document picker on older versions. No storage or camera permission is needed. A screenshot can also be shared to Tessiv.
  - Size and pixel limits (`ImageLimits`) guard against decompression bombs.
  - QR codes are read with ZXing core 3.5.4. Text is read with Tesseract4Android 4.9.0 and bundled tessdata_fast English and Arabic models (about 5.5 MB, stored uncompressed).
  - The text read from the image fills the editable box. Nothing is checked until the user taps Check, and QR links are not opened.
- **OCR approach:**
  - A combined `eng+ara` model dropped a whole Arabic line, and single-block layout found no line there at all. Tessiv now runs one pass per language in sparse-text layout and keeps the most confident reading of each line (`OcrMerge`, JVM-tested).
  - On the phone: the QR URL decoded exactly; an English and Arabic SMS screenshot was read in full; image to text took about 3 to 4 s.
  - QR images can add a few noise characters from the code pattern; the user can delete them.
- **Not verified:** sharing a screenshot from a real gallery app. The share route works, but `adb` cannot grant media read access, so Tessiv correctly showed "not given access".

### Build and checks
- APK size grew from 80.7 MB to 94.1 MB (arm64 only).
- Tests: TypeScript passes, 17 Node tests, 18 UI tests and 64 Kotlin JVM tests. The standalone arm64 build was installed on the phone.
- Release signing is still missing, and Arabic UI copy is still pending (0.2).
- Third-party notices were added for ZXing, Tesseract and its native libraries, tessdata, the Public Suffix List and LiteRT-LM.
- Final installed build: `app-standalone.apk`, 94,119,334 bytes, SHA-256 `3a33103010b7bf7325d7f907e540e3fa49b16458ead309af0a1b54af2e9151c4` (debug-signed, arm64). It is installed on the Redmi 9, where the DNS monitor and blocker were left off.

## Website updated for 0.3.0 - 2026-10-16

- **App version:** now 0.3.0 (versionCode 3). It installs over the 0.1.0 pilot and keeps user data. The diagnostics export reads the real version instead of a hard-coded value.
- **Download script:** `landing/prepare-download.ps1` reads the version from the APK, so the file name, `release.json` and the page always match what users install. `check.mjs --site` also fails if the page names a different version from the APK it offers.
- **Page changes:**
  - a "What's new in 0.3.0" section;
  - three new feature entries (scam checker, internet blocker, screenshot and QR check), each with honest limits;
  - updated pilot bar, guide, release text, roadmap and FAQ, including a new question on whether the scam checker reads messages or opens links;
  - the DNS-monitor note about one VPN at a time.
- **Live at https://tessiv.vercel.app** (deployment `dpl_7sn1334QdaM5RUfqE16e7Bg45JBG`):
  - `release.json` reports 0.3.0, verified;
  - `downloads/tessiv-0.3.0-pilot-arm64.apk` (94,119,334 bytes) is served as an attachment, and a full download matched SHA-256 `ca3108785f240df1c26b1c4bb1f95f905e743706602d174b1f1b7b1dcc0aa13d`;
  - `.env.local`, `.vercel/project.json` and the old 0.1.0 APK URL return 404.
  - At 390 px the new section fits. Headless Chrome needs an iframe to render that width, because its minimum window is 512 px.
- **On the phone:** the same 0.3.0 APK was installed on the Android 10 test phone and launched standalone with no ADB reverse mapping.

## 0.4: Spyware and fake-app check with a signed indicator pack - 2026-10-16

This follows the external security review (see `FRONTIER_ROADMAP.md`, "Revised order"). Every feature stays free; pricing is deferred. The app is now version 0.4.0 (versionCode 4).

- **Indicator pack:** `assets/indicators/pack.json`, signed into `pack.sig` with a dedicated P-256 key separate from the app key.
  - `IndicatorPack` verifies the pack against the pinned public key before parsing, with size and count bounds. A tampered pack, or one signed by another key, is refused, and the app then runs only the heuristics.
  - Sources: Echap stalkerware indicators (CC BY 4.0, commit a15f0ed) and Tessiv's verified official-app signatures.
  - Contents: 148 stalkerware and 27 monitoring-app families, 646 package names, 992 SHA-1 certificates, 1,540 domains and 2,900 known APK hashes.
  - Build: `py scripts/build-indicators.py <commit>`, then `node scripts/sign-indicators.mjs`. **The private key is in `%USERPROFILE%\.tessiv\indicator-pack-signing.pem`, outside the repository. Back it up.** Without it, new packs need an app update that pins a new key.
  - `.gitattributes` keeps the signed files byte-exact.
- **Official app signatures (7):**
  - WhatsApp: both rotation keys, from the official APK on whatsapp.com;
  - Telegram website build: from telegram.org;
  - Chrome, Gmail, YouTube, Google and Play Store: from the test phone, including rotated keys.
  - Bank and other Play apps are not listed yet. The test phone has none of them; add them from a phone where they were installed from Play.
- **Rules (`SpywareRules`, JVM-tested):**
  - stalkerware certificate match (critical) and package match (high);
  - monitoring-app match (moderate);
  - same package as an official app but a different key ("potentially repackaged", high);
  - an official app's name on an app not installed from Play (high);
  - no icon plus accessibility, notification or admin access, outside Play (high; informational when from Play);
  - no icon plus boot plus foreground service, outside Play (moderate);
  - a system-sounding name that is not signed with the platform key and not from Play (moderate).
  - Indicators apply only to installed, non-system apps.
- **Real false positive fixed:**
  - Echap lists Android's public AOSP testkey under Spyone, so two built-in CTS shim apps on the test phone showed as "known stalkerware".
  - The builder now drops all nine public AOSP keys; their fingerprints were computed from AOSP `build/target/product/security`. System apps are never matched against indicators.
  - A test locks this in.
- **Spyware Check screen:**
  - groups findings into known stalkerware, fake or modified apps, hidden apps with monitoring access, monitoring apps and worth a look;
  - shows safety advice (removing an app can alert the person who installed it);
  - names the source and licence;
  - never shows a clean phone as safe.
  - APK hash checks now also compare against the 2,900 known samples.
- **DNS monitor:** refuses lookups of known stalkerware domains, using a "Refuse known stalkerware servers" switch in Network rules that is on by default. It records one warning per domain per session.
- **Verified on the Android 10 phone:**
  - Pack verified on device. After the fix, 306 apps gave "No known spyware found", with one manufacturer remote-control plugin under "Worth a look" (no icon, starts at boot).
  - With the DNS monitor on, `mxspy.com` and `exactspy.com` were refused and logged as TheTruthSpy domains, while `google.com` resolved. `example.com` and `neverssl.com` failed because of older domain rules on the phone.
- **Tests:** TypeScript passes, 18 Node tests, 20 UI tests and 72 Kotlin JVM tests.
- **Final build:** installed on the phone, 94,301,007 bytes, SHA-256 `916fc8672f9a47a5a9db6729300ea06c5eaeb54de03385f6eb0bc89205109eb1`. It is not yet published on the website.
- **Not tested:** a real stalkerware or repackaged app on the phone (deliberately not installed), and other manufacturers' preinstalled apps, which may need more "Worth a look" tuning.
- **Build trap:** React Native's bundling task ignores `.cjs` files, so a change only to `src/core/security.cjs` leaves an old bundle in the APK. Add `:app:createBundleStandaloneJsAndAssets --rerun` to the Gradle command when that happens.

## 0.5.0: plain language, visual dashboard, zero-click protection - 2026-10-16

The user asked for an app non-technical people can understand, a more visual dashboard, and a "zero day / zero click prevention" feature. The app is now version 0.5.0 (versionCode 5).

- **Zero-click protection:** a new screen plus a Home tile and dashboard area. It is framed honestly: no app can stop every zero-click attack, but each step makes the phone a much harder target. Checklist items use real data where Android allows it:
  - **Security update age**, from the phone check; an update over a year old is flagged plainly.
  - **Weekly restart**, from uptime.
  - **Android 16 Advanced Protection**, via `AdvancedProtectionManager` with the new `QUERY_ADVANCED_PROTECTION_MODE` permission. On older Android it shows "not on this phone"; if access is refused, the user checks it themselves.
  - **Known spyware servers blocked**: website watch on, plus the blocking setting.
  - **No known spyware**, and how many apps may install other apps.
  - **Screen lock.**
  - **"Turn off 2G" and "stop automatic downloads in chat apps"**: check-yourself steps the user confirms, because apps cannot read these settings.
- **Advanced spyware indicators:** the signed pack now also carries 18 collections indexed by MVT, covering Pegasus, Predator, Candiru, Cellebrite, RCS Lab, QuaDream and others.
  - Sources: MVT indicators (MIT, commit b22ddf0) and Amnesty Tech investigations (CC BY 2.0, commit 3d8f248).
  - That adds about 4,900 server domains, a few Android app IDs and 233 more known app files.
  - A never-block list drops shared-service domains (Google, Apple, Microsoft, Meta, CDNs, and so on); 6 were dropped.
  - Rebuild: `py scripts/build-indicators.py <Echap commit> <mvt commit> <amnesty commit>`, then `node scripts/sign-indicators.mjs`.
  - Website watch blocks these servers and logs "Contact with a known advanced-spyware server" as urgent. Findings name the source.
- **Dashboard:**
  - A segmented status ring over five areas (apps, spyware, phone settings, zero-click, internet), each tappable, with a plain headline. There is no score, and "All clear for now" adds "not a guarantee".
  - Six action tiles, four round gauges (memory, storage, battery, heat) and a coloured bar of apps by attention level.
  - "Check my phone" runs the app check and the phone check together.
  - New components: `StatusRing`, `Gauge`, `Tile`, plus icons.
- **Plain language across the app:**
  - DNS monitor → "Website watch", lookups → "website requests".
  - Tabs: Internet, Apps, History.
  - Priorities: Act now / Check soon / Worth a look / Good to know / Nothing found.
  - Access types renamed (for example "Draw over other apps", "Control the screen").
  - Phone-check titles and explanations rewritten (for example "Genuine phone software", "Computer control over USB").
  - App findings, history entries, notifications, onboarding (which still said network monitoring was unavailable), Settings (which still showed "0 threat signatures"), the free-up-space screen and the spyware screen.
  - The AI's event summary accepts both old and new history titles.
- **Tests:** TypeScript passes, 20 Node tests (new: dashboard areas, zero-click checklist), 21 UI tests (new: zero-click) and 72 Kotlin JVM tests (pack now includes advanced spyware).
- **On the Android 10 phone:**
  - The dashboard showed "3 things to check" from real data.
  - Zero-click showed 3 of 7 steps done: security update 2021-06-01 (to do), on for 4 days (done), Advanced Protection not on this phone.
- **Final build:** 94,364,955 bytes, SHA-256 `6e3322688433b8fb873a19487d51670592f591366dd729e0fd8808f32b35dfef`, installed on the phone. Not yet on the website.
- **Not verified:**
  - Advanced Protection on a real Android 16 device: the permission's protection level is not documented, so a refusal is handled as "check yourself".
  - The new wording with real non-technical users.

## Website updated for 0.5.0 - 2026-10-16

- **Page changes:** "New in 0.5.0" now covers the spyware and fake-app check, zero-click protection, and the simpler, more visual app. New feature entries #spyware-check and #zero-click have honest limits.
- **Wording now matches the app:** Website watch; tabs Internet, Apps, History.
- **FAQ fixes:** it no longer says the spyware database is empty, and a new question answers honestly that no app can stop every zero-click attack.
- **Live at https://tessiv.vercel.app** (deployment `tessiv-9imtt7u30`):
  - `release.json` reports 0.5.0, verified;
  - `downloads/tessiv-0.5.0-pilot-arm64.apk` (94,364,955 bytes) is served as an attachment, and a full download matched SHA-256 `6e3322688433b8fb873a19487d51670592f591366dd729e0fd8808f32b35dfef`, the same build tested on the Android 10 phone;
  - `.env.local`, `.vercel/project.json` and the old 0.3.0 APK URL return 404.
  - At 390 px the new sections fit without overflow.

## 0.5.1: cache cleaner that actually cleans, UI clean-up - 2026-11-17

Tested on the Xiaomi 24117RN76G (Android 16, HyperOS, Tessiv 0.5.0 then 0.5.1) over USB.

- **Why the cleaner "didn't clean":** two separate causes, both found on the phone.
  - "Clean all" used Android's own clear-cache dialog. It opens now, but Android only trims what it chooses: 7.9 GB found, 477 MB freed (`df` agreed: about 0.5 GB). The button looked like it did nothing.
  - Choosing apps used the accessibility cleaner, but `dumpsys accessibility` listed it under **Crashed services**: still on in Settings, not bound. HyperOS leaves it like this after killing Tessiv in the background. Tessiv's "turn it on" sheet couldn't help, because it was already on. Turning it off and on again bound it, and a clean of YouTube freed 815 MB.
- **Fixes:**
  - `AutoClean.state()` returns `ready`, `off` or `stalled`. `start()` returns `needs_restart` when stalled, and `autoCleanStatus` reports `connected` and `state`. The screen shows separate instructions for "turn it on" and "turn it off and on again", plus a banner when the cleaner has stalled. After the user comes back from Settings, the screen waits up to about 3 s for Android to bind the service.
  - The main button is now always an app-by-app clean ("Clean N apps · size"). Android's dialog is still offered in the setup sheet as "Android's quick clean (frees only part)", with that limit stated.
  - Tessiv's own cache (the AI model's compiled GPU kernels) is no longer listed.
  - Quick taps on several checkboxes used to keep only the last tap, because each tap rebuilt the list from a stale setting. Ticks now update local state first, then save.
  - **Freed amount:** the per-app reading taken 0.8 s after each clear often reads as unchanged. Android queues the deletions; event logs showed three apps deleted 3 to 10 s after confirming, behind a 1.8 GB deletion. A 5-app run reported only part of the freed space during the run, even though the cache total dropped from 6.5 GB to 1.7 GB. Clean results now stay in a "Measuring what was freed…" state while every cleared app is re-measured, for up to about 12 s. **This final-measurement build is installed, but the phone disconnected before a clean could be run with it, so it is not yet verified on the device.**
- **UI clean-up:**
  - Shared components: rounder surfaces; tinted info, warning and success alerts with icons; pill chips that scroll sideways in one row (the Apps tab no longer starts half a screen down); real app icons in the Apps, Privacy and cleaner lists; a progress bar for running cleans.
  - Confirmation sheets now scroll, so their buttons are always reachable. Buttons have a small size.
  - Tab titles match the tab names (Apps, Internet, History). Duplicate big titles under a header were removed (Ask Tessiv, AI analyst, Device check).
  - History entries use plain category names and shorter dates.
- **Verified:** TypeScript passed; 20 Node, 21 UI and 72 Kotlin JVM tests passed. The standalone arm64 build installed on the phone and was used without Metro: Home, Apps, Privacy, History and the cleaner rendered with real data. A 5-app automatic clean cleared 5 of 5 apps. Event logs confirm every clear was `deleteApplicationCacheFilesAsUser` (cache only), never clear-data. APK: 94,368,379 bytes, SHA-256 `645946296435311780654B1814A655D6BFF05705084F4DD679416059BE857112`, debug-signed. The website download was not changed.
- **Testing incident:** during screenshots, blind coordinate taps on the cleaner screen started an unintended automatic clean. It cleared the **cache only** (logs confirm) of Chrome, Xiaomi Account, com.dishii.soh and Xiaomi Calendar, and briefly opened Google Authenticator from the launcher. No app data was cleared and nothing else changed. Device testing now uses guarded taps that act only when Tessiv is in front and the target text matches.
- **Still open:** confirm the final freed measurement on the phone; Autostart guidance is advisory only (no API to check it).
