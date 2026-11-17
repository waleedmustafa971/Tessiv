# Tessiv agent handoff

Updated: 2026-10-08, Asia/Dubai. Read this first, then `AGENTS.md`, `ROADMAP.md`, and the latest entries in `PROGRESS.md`. Historical failures in the progress log are not necessarily current blockers.

## Current state (2026-11-17) - supersedes older sections below

- 0.5.1 (local build, installed on the Android 16 test phone, not published to the website): the cache cleaner cleans app by app, detects the HyperOS "enabled but not running" accessibility state, and measures freed space after the run; UI clean-up. See the newest PROGRESS.md entry, including what is still unverified.

- 0.5.0: plain-language wording throughout (the DNS monitor is "Website watch" in the UI; code names are unchanged), a visual Home dashboard, and the Zero-click protection checklist. The indicator builder now takes three pinned commits (Echap, MVT, Amnesty).

- 0.4.0 adds the spyware and fake-app check with a signed indicator pack. The pack-signing private key is `%USERPROFILE%\.tessiv\indicator-pack-signing.pem`; it is not in the repository and must be backed up. To rebuild the pack: `py scripts/build-indicators.py <AssoEchap commit> <mvt-indicators commit> <AmnestyTech commit>`, then `node scripts/sign-indicators.mjs`.
- When only `.cjs` files changed, add `:app:createBundleStandaloneJsAndAssets --rerun` to the Gradle command, because the bundle task does not watch `.cjs`.
- Every feature stays free in the app; pricing is decided later. "Advanced access" (Shizuku) is a free technical mode, not a paid tier. Follow the "Revised order" in `FRONTIER_ROADMAP.md`.

- The app is version 0.3.0 and is live as the download on https://tessiv.vercel.app (see the newest `PROGRESS.md` entry). Release 0.3 "Everyday protection" is on `main`: the scam checker (share, text selection, paste), the per-app internet blocker, and screenshot and QR review. See the newest `PROGRESS.md` entry for what was verified on the Redmi 9 and what is still untested.
- Build without `scripts/build-standalone.ps1` if you don't want to enable the website download: that script's last step rewrites `landing/dist/release.json`. Use the Gradle command inside it directly.
- New pure engine files with JVM tests: `ScamRules`, `BlockerPlan`, `ImageLimits` and `OcrMerge`. `scripts/native-tests.ps1` runs them.
- Bundled data: `public_suffix_list.dat` (MPL 2.0) and `tessdata/{eng,ara}.traineddata` (Apache 2.0). Refresh the suffix list from publicsuffix.org now and then.
- On Git Bash, set `MSYS_NO_PATHCONV=1` before `adb shell` commands that use `/sdcard` paths.

## Earlier state (2026-10-08)

- `main` holds every feature through the optional on-device AI analyst with Gemma 3 1B (gated) and Gemma 4 E2B (ungated) options, plus the 2026-10-08 work: the standalone startup fix, AI fact fixes, Codex's landing update and the product film. See the newest `PROGRESS.md` entry.
- **The standalone APK works without Metro.** Build: `scripts/build-standalone.ps1 -SkipLint`. It is debug-signed; there is still no release signing. The "Standalone execution is still missing" note further down is outdated.
- Test phone in use: Xiaomi M2004J19C, Android 10 / MIUI 12, about 3.7 GB RAM. The standalone build from 2026-10-08 00:36 is installed. The earlier Android 15 phone (24117RN76G) is not connected.
- **Still pending:**
  - Gemma 3 1B inference needs the user's own Hugging Face token; never type the user's password or create tokens for them. Gemma 4 E2B is verified.
  - Answer quality with a real model.
  - Android 11+ clean-all dialog.
  - Release signing.
  - Public hosting of the landing page.
  - Its download stays disabled.
- AI analyst (2026-10-08, later): battery clues, question routing, smaller prompts, GPU attempt with crash guard (`GpuProbe`; state in setting `aiGpuProbe`, reset on model install). See PROGRESS.md for timings. Gemma 4 E2B verified on the Android 15 phone (24117RN76G) on the GPU, with 15 to 27 s answers (PROGRESS.md). Not yet measured: a CPU-only Gemma 4 run and Gemma 3 1B (gated).
- Film: `media/film/README.md` covers the inputs and how to re-render. Before re-rendering, recapture the screenshots, which are gitignored.
- Codex: `codex exec -s workspace-write -C <dir> -o <file> - < brief.md` (the brief must go through stdin; the PowerShell shim breaks quoted prompts). Review its output for encoding damage.

## Immediate state (2026-10-07)

- Workspace: `D:\React Projects\New folder`, Windows PowerShell.
- Repository: https://github.com/waleedmustafa971/Tessiv ; `origin` points to its `.git` URL; branch `main`.
- Commits: `802dcd3` (standalone variant and landing page), then the device check, special access, background watch and DNS monitor feature commit that follows it. Run `git log --oneline -5` to confirm.
- The user reported creating the repository privately and pushing the initial source. Remote visibility/current HEAD have not been independently verified in this restricted session.
- Git writes and network access worked in the 2026-10-07 Claude Code session; the `.git/index.lock` issue did not recur. Do not reset/clean/reinitialize the project or run React Native init over it.
- User gave standing authorization to commit/push relevant Tessiv changes without further confirmation. See `AGENTS.md`. Keep the repository private; no force push or unrelated changes.

## Newest increment: cache cleaner and live dashboard (2026-10-07)

Installed on the phone over USB. Live status and cache measurement were verified there (see PROGRESS.md). Still pending on the phone: whether Android's clean-all dialog now opens with the shared-identity fix (it was closing silently), one guided clean of a few selected apps, and the measured "freed" amounts. Do not confirm the clean-all dialog without the user's consent; it clears every app's cache.

## Earlier increment: device check, special access, watch, DNS monitor (2026-10-07)

Device check, special access audit, background watch and the DNS monitor are implemented and pass every local test (14 Node, 29 Kotlin JVM, 5 UI, TypeScript). Gradle arm64 `assembleDebug` succeeded: APK 62,050,541 bytes, SHA-256 `6e2c7d0657cd531768741a91a6042129219f1cb453aa0dca1f768fa43dbd7a98`. **No phone was connected, so this APK has not been installed.** The phone still runs the earlier build described below. First steps on resume:

1. Connect the phone, start Metro, run `npm run deploy`, then rescan. The first rescan populates `special` access; older snapshots intentionally produce no special-access change events.
2. Open Device check. Record the actual attestation outcome (security level, locked state, boot state, whether the chain is anchored), and whether the notification-listener and wireless-debugging settings are readable on Android 15. Do not edit expected results to match.
3. DNS monitor: start it and accept the VPN dialog. Confirm that browsing still works, lookups appear with correct app names, a domain rule makes that domain fail while others resolve, and stop/revoke restores normal DNS. Test with Private DNS on Automatic and with a strict hostname (the monitor should warn and see nothing). Test the other-VPN confirmation if a second VPN app is available.
4. Grant Usage access and check that per-app totals look plausible against Android's own data usage screen.
5. Turn on the background watch (1h) and notifications. Install or remove a harmless test app, or change one permission, and confirm the timeline entry and the notification. Measure HyperOS timing; do not promise exact intervals.

## Installed app versus current APK/source

The earlier four-ABI debug build succeeded in the user's external terminal in 42m23s. It was installed and launched via USB. Phone smoke checks verified onboarding, five tabs, real PackageManager scan (491 accessible applications, 121 heuristic review findings), and persistence after force-stop/relaunch. Those counts describe the earlier rules, not the newer reduced-noise rules, and are not malware counts.

Device detected through ADB:

| Property | Observed value |
| --- | --- |
| Manufacturer | Xiaomi |
| Model identifier | 24117RN76G |
| Android / API | 15 / 35 |
| Supported ABIs | arm64-v8a, armeabi-v7a, armeabi |
| Serial | 8do7ob9tqktogyei |
| App identifier / launcher | dev.tessiv.security / .MainActivity |
| Installed version | 0.1.0, versionCode 1 |
| Last installation update observed | 2026-10-07 13:24:25 (updated APK installed during handoff) |

Do not infer HyperOS version or firmware capabilities from the marketing device name. Re-detect connection/properties on resume; the device was authorized at the handoff check.

**Newer APK confirmed during handoff:** `android/app/build/outputs/apk/debug/app-debug.apk`, modified 2026-10-07 13:20:24, 57,408,445 bytes. SHA-256: `ADE2536437D560F3717E8F6E6A345BB7E4B720EB2DBAA8C200C9F205AC2F9E3A`. ZIP inspection found arm64 Hermes and the `ScanChanges` class in DEX. `apksigner verify --verbose` passed (v2 signature). The user then reported the current build succeeded in 1m12s. Ran `npm run deploy`: install returned Success, launch and Metro status succeeded, and package lastUpdateTime became 13:24:25. Recheck freshness instead of blindly repeating a full build. Version 0.1.0 alone cannot distinguish these binaries.

The updated phone audit returned **491 analyzed: critical 0, high 0, moderate 12, informational 109, explicitly trusted 0, no rule findings 370**. These are mutually exclusive priority categories observed in Home, not malware or safety verdicts. Informational app detail rendering was also observed. No controlled permission-change test or complete new-build persistence test is claimed. A force-stop/relaunch started the new JS process; an initial UI dump returned a null root, and later fresh dumps showed different navigation screens, so old dump contents were not accepted as proof of current Home persistence. Use fresh, successful UI dumps for further verification.

**Standalone execution is still missing:** this newer APK has no `assets/index.android.bundle`. Current debug builds load JavaScript from Metro. They are not verified to launch independently with USB/Metro absent. Implement and test a self-contained bundled build; a debug signing key does not provide release signing. Do not invent release credentials or ship production code relying on Metro.

## What is implemented in source

| Area | Actual implementation | Verification boundary |
| --- | --- | --- |
| Foundation | RN CLI/TypeScript, Kotlin TurboModule, five tabs/native stack, onboarding, light/dark/reduced motion, geometric SVG/vector branding | Earlier physical rendering/navigation; component tests |
| App audit | PackageManager metadata, source, requested/granted permissions, signing fingerprints, accessibility/admin declarations and enabled roles | Updated APK installed; real scan returned 491 packages |
| Priority rules | Informational, moderate, high; grants and active roles matter; unknown installer is informational; combined rule does not infer overlay grant | Kotlin and JS tests; existing snapshots need rescan |
| Audit comparisons | Permission-request/grant differences, version/update/source changes, visible signer history, accessibility/admin transitions; atomic events plus scan replacement | Kotlin fixtures; not a continuous watcher |
| App UI | Search/filter/sort/details, settings links, on-demand icons/hashes, explicit trust, mutually exclusive Home priority counts | Updated Home priority counts and informational detail rendering observed; exhaustive filters/actions pending |
| Privacy | 12 access types: camera, mic, background location, accessibility, notification access, overlay, install apps, usage access, all files, modify settings, device admin, unrestricted battery. App Ops state, review rules, change events, settings links | Kotlin/JS tests; APK built; device pending |
| Device check | Public-API checks plus hardware attestation verified against pinned Google roots; transitions become events | Kotlin tests including real Google root pin; device pending |
| Background watch | Opt-in JobScheduler periodic job (1/6/24h), package-broadcast coalescing while running, confirmed removals, coalesced notifications | Compiles; device and HyperOS timing pending |
| Threat module | Bounded versioned JSON schema and exact SHA-256 matching for readable base/split installed APKs | Harmless fixtures; bundle is empty, zero actual signature coverage |
| Files | SAF user-selected folder enumeration, bounded duplicate checks, explicit deletion confirmation and provider results | Source/pure compilation; destructive/provider device flows not tested |
| Local data | SQLiteOpenHelper v1, ten tables, FK/indexes, transactions, settings/trust, retention and caps | Node executes real schema; reopening tests are not Android migration tests |
| Notifications/export | Optional scan-review notifications/quiet hours, metadata-only SAF diagnostics export | Source implemented; permission/quiet-hour/export device validation pending |
| DNS monitor | DNS-only VpnService (routes 10.111.222.2/32 only), forwarding to the network's resolvers, app attribution, domain and app NXDOMAIN rules, live TrafficStats throughput, per-app NetworkStatsManager totals | Packet/DNS JVM tests; APK built; no real traffic tested yet |
| Network primitives | Packet length checks, numeric IP matching, upload window counters | JVM tests; upload window not yet connected |

No numerical security confidence score is used. User trust is separate from absence of findings. Informational-only apps no longer contribute to review notifications/counts. Existing warning snapshots keep their old assessment until a successful new audit. Requested/granted permissions do not prove actual sensor/AppOps access.

## Verification already executed

- `npm run build`: TypeScript passed after current changes.
- `npm test`: 11 Node/SQLite tests passed.
- `powershell -ExecutionPolicy Bypass -File scripts/native-tests.ps1`: 14 pure Kotlin/JVM tests passed, including new priority and audit-change cases.
- `npm run test:ui`: four component tests passed after final UI changes; native APIs are test fixtures, not Android instrumentation.
- `git diff --check`: passed before handoff documentation changes.
- Updated `:app:compileDebugKotlin` passed in the current restricted build attempt.
- Earlier full APK installation, Metro over `adb reverse`, UI render/navigation/scan/persistence smoke checks passed on the phone. They do not validate every feature or the newest binary.
- Newer APK signature, presence of `ScanChanges`, USB installation/launch, Metro HTTP status, real rescan and priority counts were verified during handoff. No exhaustive new-build device coverage is claimed.

`scripts/native-tests.ps1` discovers compiler/JUnit/org.json jars in this machine's existing user Gradle caches. It is not a portable replacement for full Gradle tests. `npm run test:native` invokes `:app:testDebugUnitTest` and has not been verified for this increment. The Gradle test classpath currently declares JUnit only; pure JSON tests may need a pinned JVM org.json dependency or appropriate Android test environment rather than Android's mock framework implementations.

## Missing work, grouped by dependency

| Priority | Missing work | Acceptance condition |
| --- | --- | --- |
| 1 | Complete current-APK runtime tests; standalone bundled build; reproducible clean build | Current install/rescan/priority display passed; verify controlled change events/persistence, then launch with Metro/USB absent |
| 2 | Real local VPN forwarding engine, service/consent/coexistence/lifecycle | Controlled IPv4/IPv6 TCP/UDP/DNS connectivity tests, protected sockets, no broken interception; no remote relay or TLS MITM |
| 3 | Enforced per-app/IP/domain firewall, network-type/temporary policies | Rules visibly affect real flows; labels distinguish unsupported attribution/domain/encrypted-DNS paths |
| 4 | Bounded native traffic aggregation, live rates/history/app attribution, Wi-Fi/mobile statistics | Real byte counts and reliable identities only; unknown app/hostname remains unknown |
| 5 | Continuous app-change worker/broadcast handling and special-access watchdog | Genuine observed install/update/permission/role changes, bounded background work, reboot/lifecycle tests; current comparisons run only at audit time |
| 6 | Device integrity and certificate/proxy/Wi-Fi inspection | Public API/capability research plus actual observations; no invented Play Protect/root/bootloader/CA result |
| 7 | DNS rules, reputation feeds, country/ASN enrichment, signed threat updates | Pinned publisher authenticity/integrity, validated schema/version, local-first privacy; no automatic APK/inventory uploads |
| 8 | Upload anomalies/baselines and screen-lock attribution | Reliable real samples, sufficient baseline, configurable/coalesced investigation alerts; never claim files stolen |
| 9 | Expanded privacy/sideload audits | Overlay/notification-listener/location/unknown-install access when accessible, user-selected APK inspection; no clipboard scraping or hidden APIs |
| 10 | Profiles, emergency controls and security reports | Every policy actually enforced; system sensor controls use legitimate settings; report unavailable metrics honestly |

All twenty requested expansion areas are grouped in `ROADMAP.md`. Certificate reputation, user-CA changes, root indicators, biometrics, historical sensor access, Wi-Fi SSID/security and firmware state require capability-specific investigation. Optional ADB/Shizuku/root modes are not implemented; never root or modify the bootloader.

The DNS-only monitor now exists (see above), but connection-level monitoring is still the largest gap: there is no IP firewall, per-connection byte counts, lockdown enforcement or exfiltration alerts. `network_connection` stores DNS aggregates and `firewall_rule` stores DNS rules; `traffic_sample` is unused. Candidate research is HevSocks5Tunnel (MIT), **not bundled or validated**; it still needs protected local forwarding transport and integration. Review all transitive licenses and pin revisions before adding it. See the official/source links in `ROADMAP.md`.

Other hardening gaps: dependency vulnerability triage (user npm report: 69 vulnerabilities, including one critical; not re-audited), maintained RN upgrade assessment, binary license audit, instrumented migrations/framework tests, SAF race/cancellation/confirmation tests, notification behavior, memory/CPU/battery, reduced motion/large fonts, permission revocation, OEM settings fallbacks and HyperOS background/lock/network-change behavior. Do not run `npm audit fix --force` blindly.

## Environment and blockers

- Node requirement >=22.11; pinned RN 0.83.1 / React 19.2.3 / Reanimated 4.2.1 / Worklets 0.7.2 / CLI 20.1.3. Recheck support/compatibility before production upgrade; preserve the working baseline while resolving builds.
- Android: SDK/build-tools 36, min SDK 26, target SDK 36, NDK 27.1.12297006, Gradle wrapper 9.0.0. Helper prefers cached JDK 17 under `C:\Users\Waleed\.gradle\jdks\eclipse_adoptium-17-amd64-windows.2`, uses workspace `.gradle-workspace`, and normalizes Java-properties SDK paths.
- Current helper supports `-Offline` and `-Architecture arm64-v8a`; default is all architectures. Pass dotted Gradle properties as quoted arguments/arrays in PowerShell. The helper already does this.
- This session had `CODEX_SANDBOX_NETWORK_DISABLED=1` and npm offline defaults; normal external CMD downloads worked. User authorization does not override session network/write policy.
- Local Git `add` fails creating `.git/index.lock` with permission denied; a previous stale-lock cleanup was also rejected by sandbox approval policy. Never treat a lock as stale without checking active Git processes. Use allowed environment/external terminal rather than bypass restrictions.
- Real Git executable here: `C:\Program Files\Git\cmd\git.exe`; `git` may resolve to a session wrapper. GitHub CLI had active account `waleedmustafa971`, but API requests timed out. Do not read/store tokens or assume authentication still works.
- Last restricted build stalled in Worklets Ninja/CMake after Kotlin compiled. Its Ninja and Gradle daemon were deliberately stopped; resulting failure is not evidence of a Kotlin source error. `artifacts/priority-build.log` records this. The user's later successful build and verified USB install supersede that failure as the latest build/deployment outcome; this restricted session may still encounter the same native-process issue on future rebuilds.
- Metro starts with `npm start -- --max-workers 1`; optional DevTools installation emits `spawn EPERM` while the packager itself can function. Recheck HTTP status/processes rather than assuming a previous server is still alive.
- Earlier fixes already in source: safely generated `local.properties`; debug-only manifest merger override and local-address HTTP network config. Release keeps cleartext disabled. Do not loosen release security to solve Metro.

## Exact resume procedure

Start with repository status, recent logs and APK freshness. The current APK is already installed and its real audit was checked. Complete pending runtime/standalone tests before repeating the native build; do not overwrite the artifact blindly.

```powershell
Set-Location 'D:\React Projects\New folder'
& 'C:\Program Files\Git\cmd\git.exe' status --short
& 'C:\Program Files\Git\cmd\git.exe' remote -v
powershell -ExecutionPolicy Bypass -File scripts/android.ps1 -Action Inspect
Get-FileHash android/app/build/outputs/apk/debug/app-debug.apk -Algorithm SHA256
```

If installation of the reviewed current artifact is appropriate, start Metro in one terminal:

```powershell
npm start -- --max-workers 1
```

Then in another:

```powershell
Set-Location 'D:\React Projects\New folder'
npm run deploy
$adbPath="$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adbPath shell pidof dev.tessiv.security
& $adbPath reverse --list
# Use the actual current PID; do not dump unrelated apps' logs.
& $adbPath logcat -d --pid=ACTUAL_PID -s AndroidRuntime ReactNativeJS
```

Rescan after installing new native code. Check real priority counts, explicitly trusted apps, informational-only filtering, and unchanged-rescan behavior (no invented permission changes). Test a consented controlled permission change, then rescan and confirm one genuine timeline transition. Preserve the user's existing app data; never use uninstall/clear-data just to avoid a migration or state issue.

If building is required, run the following in an environment with download/native-process access:

```powershell
npm install --offline=false --cache .npm-cache
npm run build
npm test
npm run test:ui
powershell -ExecutionPolicy Bypass -File scripts/native-tests.ps1
npm run build:android -- -Architecture arm64-v8a
```

Do not run a competing Gradle build while the user/external terminal builds. First builds download dependencies and compile C++; incremental arm64 builds should be measured rather than promised fast. Restore proper lockfile/dependency resolution if a clean clone exposes the older machine-specific recovery assumptions. Do not run `scripts/bootstrap-offline.cjs` or `repair-offline.cjs` as a normal install: these copy cached packages for this machine.

After appropriate verification and review, commit/push relevant source/docs with the user's existing authorization. Verify the push/remote HEAD and private visibility when access works. `.gitignore` excludes builds/caches, device screenshots/logs, environment files and all signing keys. A cloned checkout needs its own standard debug keystore (documented in `DEVELOPMENT.md`); never publish the local key.

Update `PROGRESS.md`, `TESTING.md` and this handoff as blockers clear. Record what actually passed, distinguish fixture tests from phone tests, and never mark VPN/firewall/protection active solely because an interface or UI control exists.

## Landing page continuation (2026-10-07)

The user requested a public professional marketing/download page. Its source is in landing/. Read landing/README.md for current verification, exact commands, and blockers. A Sites project ID is already persisted; do not register again. Publishing attempt failed during source preparation, so no live URL exists. The page intentionally disables download until a bundled APK is verified. Standalone Android build config has changed but full native build is blocked by uncached lint dependencies in this network-restricted session. Build outside this restricted session with scripts/build-standalone.ps1, test without Metro on a physical phone, and then finish public hosting. Keep the Tessiv source repository private. Browser QA also remains pending due to Windows IPC access restrictions.
