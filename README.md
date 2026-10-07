# Tessiv

Continuing this project: read [HANDOFF.md](HANDOFF.md) for the exact source/device/APK state, missing features, tests, blockers and resume commands; [ROADMAP.md](ROADMAP.md) contains the security-hub expansion plan.

Personal Android security visibility, with calm typography and a geometric interlocking T identity. Master artwork: [assets/tessiv.svg](assets/tessiv.svg). Android adaptive, monochrome, notification and splash vector resources are implemented. The UI uses the requested light/dark palette, native font scaling, five bottom tabs and accessible reduced motion.

**Debug APK generation, USB installation, UI launch and Metro connectivity are verified on Xiaomi Android 15/API 35. The implementation remains incomplete.** Real application scanning and audit persistence passed device smoke checks. See [PROGRESS.md](PROGRESS.md) and [TESTING.md](TESTING.md) for evidence and remaining work. Network interception is deliberately absent until forwarding can be validated. This is not an antivirus certification.

Implemented source includes a Kotlin PackageManager scanner, transparent permission/source/accessibility/admin rules, app details and certificate fingerprints, on-demand base/split APK hashing, a versioned empty threat database, SQLite persistence, trusted app classifications, privacy permission audits, Android settings links, bounded SAF folder inspection and explicit confirmed deletion, local activity history, optional coalesced scan notifications, theme/retention settings and privacy-preserving diagnostics export.

## Run

From PowerShell in this directory, with network access, JDK 17 and Android SDK 36:

```powershell
npm install --offline=false --cache .npm-cache
npm run build
npm test
npm run test:ui
powershell -ExecutionPolicy Bypass -File scripts/android.ps1 -Action Inspect
npm run build:android
npm start
```

In another terminal, connect the phone, approve USB debugging, then:

```powershell
npm run deploy
```

The deploy script detects properties, reverses USB port 8081, installs and launches the generated APK. It aborts if no single authorized device is available. It does not grant permissions or replace a VPN.

Expected APK output after a **successful future build**: `android/app/build/outputs/apk/debug/app-debug.apk`. That file currently does not exist.

## Local environment caveats

The official CLI initialization was attempted and blocked by child-process restrictions. Project files were then constructed around the Community CLI/React Native Gradle conventions. Local package copies allowed TypeScript/codegen/engine checks. The offline package tree is not a valid complete install: matching React Native Metro/Babel packages and Gradle plugin dependencies must be installed before Android builds. The fallback RN 0.83.1 is outside the current support window; upgrade and revalidate against an active release before production use. A validated dependency lockfile remains pending; the dependency tree is not yet reproducible through `npm ci`.

No iOS app is provided. No server, account, analytics, ads or threat-feed uploads are used. Only test fixtures contain synthetic observations.

Docs: [architecture](ARCHITECTURE.md), [security model](SECURITY_MODEL.md), [Android limitations](ANDROID_LIMITATIONS.md), [development](DEVELOPMENT.md), [tests](TESTING.md), [licenses](THIRD_PARTY_NOTICES.md).
