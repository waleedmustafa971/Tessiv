# Tessiv landing page

Static, dependency-free marketing website. Warm off-white, restrained green, editorial serif headings, responsive mobile layout, a branded illustrative permission-review interface, accessible FAQ, and motion that respects reduced-motion preferences. No third-party fonts, trackers, forms, or requests to analytics providers. The illustration contains no personal device data and is explicitly labeled.

## Preview and checks

From the Tessiv project root:

```powershell
node landing/serve.mjs
# Open http://127.0.0.1:4173
```

In another terminal:

```powershell
node --check landing/dist/app.js
node landing/check.mjs
py landing/test-ui.py
```

The browser test requires Python Playwright and an installed Chromium browser. It checks 390/768/1440px layouts, navigation, FAQ interaction, reduced motion and browser exceptions. Screenshots are local, ignored artifacts.

## Make the download available

The existing debug APK depends on Metro. It is deliberately not published as a standalone app. The page's download is explicitly unavailable until a bundled, signature-verified APK is supplied.

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-standalone.ps1
```

This builds `assembleStandalone` for ARM64, including production-mode JavaScript, with developer support disabled. It uses the existing development signing key; it is an early-access preview, not a production-signed release. It does not disable Android lint checks. The first build requires internet access to download uncached lint dependencies.

The script runs `landing/prepare-download.ps1`, which rejects APKs missing bundled JavaScript or ARM64 Hermes, verifies the Android signature, copies the APK to `dist/downloads`, and records actual byte size and SHA-256 in `release.json`. The page enables the download from that manifest. `node landing/check.mjs` verifies the APK's hash against the manifest.

Before public distribution, install the standalone APK on a compatible phone, remove the Metro ADB reverse mapping, force-stop/relaunch, and confirm that the UI loads without Metro. Do not treat a signature check as a device launch test. Keep production app network-security restrictions intact.

## Publishing

Sites project identity is persisted in `.openai/hosting.json`. Reuse it; do not create another site. Use the Sites skill's `site-workflow.mjs` to push exact source and package assets, then save/deploy through Sites tools. User requested a publicly downloadable page; keep the original Tessiv GitHub repository private.

The source checkout must be writable and outbound Git access available. APK binaries are excluded from the original Tessiv repository. Before hosting a large APK, verify the host's per-file size limit; if needed, put the verified artifact in public object storage and update the download implementation to a validated HTTPS URL. Never expose private repository credentials or private user data to make downloads work.

## Actual verification on 2026-10-07

- JS syntax and source/asset/copy checks passed.
- Main app TypeScript check passed after explicit ReactHost developer-support configuration.
- Local HTTP server started successfully.
- Playwright launch was blocked by Windows `PermissionError: [WinError 5]` while creating its driver pipe. Responsive browser tests remain unexecuted.
- Standalone `assembleStandalone` and `packageStandalone` attempts were blocked by uncached `com.android.tools.lint:lint-gradle:31.12.0` in offline mode. No standalone APK or active download is claimed.
- No Android device was connected during this work.
- Publication status must be recorded from actual Sites workflow/deployment results, never inferred from site registration.
