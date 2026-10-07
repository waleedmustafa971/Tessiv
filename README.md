# Tessiv

Continuing this project: read [HANDOFF.md](HANDOFF.md) for the exact source/device/APK state, missing features, tests, blockers and resume commands; [ROADMAP.md](ROADMAP.md) contains the security-hub expansion plan.

Personal Android security visibility, with calm typography and a geometric interlocking T identity. Master artwork: [assets/tessiv.svg](assets/tessiv.svg). Android adaptive, monochrome, notification and splash vector resources are implemented. The UI uses the requested light/dark palette, native font scaling, five bottom tabs and accessible reduced motion.

**Debug APK generation, USB installation, UI launch and Metro connectivity are verified on Xiaomi Android 15/API 35. The implementation remains incomplete.** See [PROGRESS.md](PROGRESS.md) and [TESTING.md](TESTING.md) for evidence and remaining work. Network monitoring is DNS-only; there is no connection-level firewall. This is not an antivirus certification.

Implemented source includes a device check with verified hardware attestation, a special-access audit, an optional background watch, a DNS-only local VPN monitor, a cache cleaner, live device status, an optional on-device AI Security Analyst, a Kotlin PackageManager scanner, transparent permission/source/accessibility/admin rules, app details and certificate fingerprints, on-demand base/split APK hashing, a versioned empty threat database, SQLite persistence, trusted app classifications, privacy permission audits, Android settings links, bounded SAF folder inspection and explicit confirmed deletion, local activity history, optional coalesced scan notifications, theme/retention settings and privacy-preserving diagnostics export.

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

## Optional AI Security Analyst

Settings > AI Security Analyst turns on an on-device assistant built on [LiteRT-LM](https://github.com/google-ai-edge/LiteRT-LM) (Apache-2.0) running **Gemma 3 1B Instruct, int4** (`gemma3-1b-it-int4.litertlm`, about 557 MB).

- **The model is not in the APK.** The user downloads it with their own Hugging Face read token, after accepting Google's Gemma terms on the model page, or imports a file they already have. It is stored only in Tessiv's private storage and can be initialized, unloaded, updated or deleted from the same screen.
- **Features:** explain a finding, explain why an app was flagged, recommended actions, the Ask Tessiv chat, daily and weekly summaries, help with prioritizing, and bundled security knowledge retrieved before generation.
- **What the model sees:** sanitized, structured facts that Tessiv assembles natively. App names, deterministic risk levels and signal codes, counts and Tessiv-written explanations only.
- **What it does not do:** decide risk. Tessiv's rules remain authoritative. Prompts, answers and data never leave the phone.
- With the analyst off, Tessiv works exactly as before.
