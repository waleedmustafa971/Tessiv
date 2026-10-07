# Verification results

Recorded on 2026-10-07. USB deployment and limited physical-device runtime checks have now succeeded on Xiaomi model 24117RN76G, Android 15/API 35, arm64. Earlier failures below are historical and superseded where indicated.

| Check | Result | What it establishes |
| --- | --- | --- |
| TypeScript `node node_modules/typescript/bin/tsc --noEmit` | Passed | App/spec/source type checks against recovered packages |
| `npm test` | 10 passed | Formatting, honest dashboard status, classification, signature/URL validation, aggregation overflow, actual native SQLite schema/constraints/reopen/retention |
| `scripts/native-tests.ps1` | 11 passed | Kotlin risk explanations, unknown installer handling, independent signals, malformed/IPv4/IPv6 packet parsing, numeric rule matching, upload windows/overflow, harmless signature matching and malformed databases |
| `scripts/native-tests.ps1 -CompileAndroid` | Passed | Scanner/database/SAF/signature components compile against API 36; not a full bridge or APK build |
| React Native codegen | Passed | Spec accepted; named-package Java/JNI generated |
| Android assembly | Passed in user's external terminal; APK independently verified | 239 tasks; debug APK 182277107 bytes |
| Metro | Passed | Port 8081 HTTP 200, USB reverse present, bundle served and app JS running; DevTools installation separately emits EPERM |
| UI Jest suite | 4 passed | Honest dashboard/unavailable network, settings bridge action, theme persistence bridge and empty state; native fixtures in component tests |
| Phone deployment | Passed | ADB install returned Success; MainActivity resumed and app process verified |
| Device smoke checks | Passed | Onboarding rendered; all five tabs opened; real audit returned 491 accessible packages and 121 review findings; audit and onboarding persisted after force-stop/relaunch |

The SQLite tests run the CREATE statements extracted from the real Kotlin schema using Node SQLite. They verify schema behavior, not Android SQLiteOpenHelper lifecycle or a device migration. JVM parsing tests use a cached org.json implementation for tests; Android uses its framework implementation.

Required after environment repair:

1. Resolve exact matching Babel/Metro/renderer dependencies; generate a valid lockfile; upgrade to a supported React Native matrix.
2. Run TypeScript, Node tests, UI Jest, full Gradle unit tests and Android assembly. Native framework permission-state/metadata extraction tests remain to be added with Android instrumentation/fixtures.
3. Install/launch on the authorized device; verify all tabs, search/sorting, app detail icons/settings, onboarding and large font sizes in both themes.
4. Scan actual packages; independently compare a controlled app's metadata/permissions with Android Settings. Change a permission, rescan, verify the snapshot updates.
5. Switch theme/retention/trust; force-stop/relaunch and confirm persistence. Exercise native/database failures and empty filters.
6. Enable optional notifications explicitly; verify denied permission, quiet hours and channel behavior.
7. Use only a disposable user-created test folder for SAF cancellation/duplicates/confirmation/deletion rejection. Never use personal files for destructive tests.
8. Test Android background/lock/rotation and picker interruption, then HyperOS battery behavior. Collect targeted crash logs and measure startup/scroll/memory/CPU before making performance claims.
9. VPN start/stop/revocation/reconnection/firewall integration tests are currently unavailable because no forwarding engine is implemented. Future tests must use local fixtures/controlled endpoints and verify internet remains usable for IPv4/IPv6 TCP/UDP/DNS before exposing enable controls.

Device screenshots verified onboarding and Home rendering. Release signing, exhaustive UI/integration coverage, notification/SAF deletion tests and VPN forwarding tests remain unverified. Screenshots are local ignored artifacts; avoid publishing personal device data.

After explicit authorization to retry, npm installation again failed with EIDLETIMEOUT and a direct HTTPS check timed out. Local dependency recovery completed, TypeScript passed again and all 10 JavaScript/SQLite tests passed with process isolation disabled. Metro still fails on the old cached configuration. ADB remains unauthorized, and the expected APK does not exist. Retry logs are stored under artifacts/ and the current outcome is recorded in PROGRESS.md.

The offline Android retry completed React Native settings-plugin compilation (6 Gradle tasks), then failed because Android Gradle Plugin 8.12.0 was unavailable offline. No application APK compilation, installation or launch succeeded. The latest observed dependency blocker supersedes the earlier ktfmt-only diagnosis.

Latest source increment (2026-10-07): TypeScript, 11 Node/SQLite tests, 14 Kotlin JVM tests and 4 UI component tests passed. Tests now cover informational vs actionable review, explicit trust, baseline-aware change detection, granted/requested transitions and legacy role metadata. Updated Kotlin compiled in the Gradle attempt, but native-library Ninja execution stalled; no APK or device test of this increment succeeded. Prior successful USB smoke checks above apply to the earlier APK.

Handoff follow-up: user reported current APK BUILD SUCCESSFUL in 1m12s. Verified v2 APK signature, installed through USB, launched with Metro, and observed real updated priority counts: 491 apps; 12 moderate, 109 informational, 370 no rule findings, zero critical/high/trusted. Controlled permission transitions, exhaustive new-build persistence and standalone startup remain pending. HANDOFF.md is the current resume reference; it supersedes the prior statement that no newer APK was available.

Feature increment (2026-10-07, later): TypeScript passed; 14 Node/SQLite tests, 29 Kotlin JVM tests and 5 UI component tests passed. `-CompileAndroid` compiled the device and network collectors. Gradle arm64 `assembleDebug` succeeded and the merged manifest was inspected. No phone was connected, so none of the device check, special access, background watch or DNS monitor behaviour has been verified on hardware yet. See the latest PROGRESS.md entry for the exact device test list. DNS monitor tests must keep internet usable: check that browsing still works with the monitor on, that blocked domains fail while others resolve, and that stopping or revoking restores normal DNS.

Cache and live status increment (2026-10-07): 17 Node, 29 Kotlin JVM and 9 UI tests passed, and the arm64 build installed over USB. Verified on the phone: live RAM, storage, heat and battery readings, and real cache measurement (8.3 GB, 264 apps). Pending on the phone: the clean-all dialog after the identity fix, a guided clean, and freed-space measurement.
