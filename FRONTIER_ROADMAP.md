# Tessiv frontier roadmap: releases 0.2 to 0.4

Agreed on 2026-10-08 after a two-round review between Claude (proposals) and Codex (independent critique). Raw notes are in `artifacts/codex-frontier-*.md` (local, gitignored). This plan extends `ROADMAP.md`; where they differ, this file is newer.

## Principles every feature must keep

- Everything runs on the phone. No Tessiv server, account, analytics or ads. Optional network use is started by the user and never uploads their data.
- Public Android APIs and user-granted access only. No root and no bootloader changes.
- Honest output. Observations and explanations, never invented verdicts or a "protected" or "safe" label that an engine cannot back up. Missing evidence is shown as unavailable.
- Written for non-technical users. Deterministic results come first; the on-device AI explains them and stays advisory.

## Release plan at a glance

| Release | Theme | Features |
| --- | --- | --- |
| 0.2 | Understand and act | Review-setting guidance; update change cards; monitoring health and privacy receipt; Arabic interface and guidance |
| 0.3 | Everyday protection | Scam checker for text and links; per-app internet blocker; screenshot and QR scam review |
| 0.4 | Deeper insight | Before-install APK review; weekly "changes worth reviewing" digest; evaluated Arabic AI answers; network configuration review |
| Later | Foundations | Authenticated signature packs; unified firewall and DNS monitor on a forwarding engine; Google Play release |

Effort: S = small increment, M = substantial feature, L = new subsystem plus extensive device validation.

---

## 0.2: Understand and act

### Review-setting guidance (S–M)

**For users:** every finding gets a "Review setting" button that opens the right Android screen with short, reviewed steps. Example: "This app can read your notifications. Open the setting, switch it off, then come back."

**How:** public `Settings` actions (application details, overlay, unknown sources, usage access, notification listener) with API-level guards and fallbacks. `SecurityModule.kt` already opens Settings. When the user returns, Tessiv re-checks and shows "changed" or "couldn't verify".

**Boundaries:** it was renamed from "Fix it" because Android cannot guarantee the exact destination (Android 11+ overlay navigation and HyperOS, MIUI and Samsung menus differ) and a tap is not proof of a fix. Some findings, such as an old security patch, cannot be fixed by the user. The steps are reviewed text; the AI may explain them but never clicks through settings for the user, since Play prohibits autonomous accessibility actions.

**Acceptance:** the re-check distinguishes a verified change from unavailable evidence; tested on Android 10 and 15 and on at least two manufacturers' settings layouts.

### Update change cards (S–M)

**For users:** a readable before-and-after card when an app updates. Example: "WhatsApp updated. New: can display over other apps. Signing key unchanged."

**How:** built from the existing audit comparisons (permissions, special access, signer lineage, roles).

**Boundaries:** an observation time is not the exact change time, and a change is not proof of intent.

### Monitoring health and privacy receipt (S–M)

**For users:** one screen answering "Is Tessiv actually watching, and what has it shared?" It shows the active VPN mode, the last successful background check, missing access, gaps in observation, and the exact facts given to the AI, with steps to recover anything that stopped.

**How:** existing service and database state; system settings intents for recovery.

**Boundaries:** a missed background period caused by the manufacturer is shown as a gap, never as "nothing happened".

### Arabic interface and reviewed guidance (M)

**For users:** the whole app in Arabic, right to left, including the guidance texts.

**How:** localized strings and plurals, RTL layouts, accessibility labels, and per-app language on API 33+. Domains and package names are isolated bidirectionally so mixed scripts cannot disguise them.

**Boundaries:** the Arabic guidance works without the AI. Arabic AI answers come in 0.4, after evaluation.

---

## 0.3: Everyday protection

> **Status (2026-10-16):** all three features are implemented and were tested on an Android 10 phone; see the newest `PROGRESS.md` entry. Still open from the acceptance lists below: controlled IPv6, QUIC and encrypted-DNS blocking tests; network-switch, reboot and other-VPN lifecycle tests; battery measurements; Android 15 and a second manufacturer; and image sharing from a real gallery app.

### Scam checker for text and links (M)

**For users:** share a suspicious SMS, chat message or link to Tessiv, or paste it. Tessiv explains the warning signs. Example: "The link says paypal but goes to paypa1-secure.help, a different site registered elsewhere. The message pushes urgency and asks for a payment."

**How:** an exported `ACTION_SEND` activity for `text/plain` (`EXTRA_TEXT`), with cold-start handling and a paste box. Structural URL parsing, registrable-domain extraction, and Unicode shown alongside punycode. Deterministic rules flag lookalikes, deceptive subdomains, shorteners, urgency and payment requests. Shared text is treated as hostile model input: size-capped, secrets redacted, and sanitized via `AiCore.kt` `Sanitizer`. The AI narrates but cannot remove warnings.

**Boundaries:** it never opens links or expands redirects, because that would contact a possibly hostile site. Shorteners and urgency are clues, not verdicts; legitimate Arabic domains can use punycode. No warning never means "safe". No message history is kept by default. No SMS, notification or accessibility permission is needed.

**Acceptance tests:**
- Cold and warm share, and paste, all work offline and without the AI.
- Arabic, English, mixed-script, bidi, Unicode and punycode, deceptive subdomain, malformed URL and legitimate-message test sets meet predefined warning and false-positive thresholds.
- Network capture confirms zero link opening, redirect expansion or uploads.
- Prompt injection inside a message cannot suppress deterministic warnings.
- Oversized input, cancellation and corrupt input stay bounded. No message content appears in logs or history.

### Per-app internet blocker (M, provisional until device lifecycle tests pass)

**For users:** switch off internet for chosen apps. Example: "Block internet for this flashlight app."

**How:** a separate VPN mode. `VpnService.Builder.addAllowedApplication()` lists only the blocked apps; IPv4 and IPv6 default routes are added (`0.0.0.0/0`, `::/0`); `allowBypass()` is not used; packets entering the tunnel are dropped. Unselected apps and Tessiv never enter the tunnel. No forwarding engine is needed.

**Why a separate mode:** Android applies the app list and routes to the whole VPN interface. Blocked apps need default routes, while DNS monitoring needs every other app's DNS routed. Both cannot be expressed on one interface without forwarding permitted traffic. The DNS monitor therefore pauses while the blocker is on, and the interface says so. A unified mode waits for the forwarding engine (see Later).

**Boundaries and risks:**
- Coverage is limited to the selected apps in the current profile. Traffic delegated to other processes or the system (for example download managers) needs explicit qualification in the interface.
- Blocking also stops an app's LAN access, logins and sync.
- Allowed and disallowed lists cannot be mixed. An empty allowed list captures every app, so selections that become empty after package validation (for example after an uninstall) must be rejected.
- Always-on lockdown conflicts with this split design and is not offered.
- Blocking ends if the VPN stops, is revoked or another VPN takes over. Protection must never appear active after tunnel loss.

**Acceptance tests:**
- Controlled endpoints confirm the selected app's IPv4 and IPv6 TCP, UDP and QUIC, direct-IP and encrypted-DNS traffic is blocked, while unselected apps and Tessiv stay connected.
- Empty, missing-package and Tessiv-only selections are rejected. Code review confirms no `allowBypass()` and no mixed lists.
- Existing connections, selection changes, uninstall and reinstall, Wi-Fi and mobile switching, screen lock, process death, reboot, revocation and another VPN app all behave correctly.
- Mode switching visibly pauses DNS monitoring, and failed establishment never reports "blocking".
- Shared-UID and delegated-traffic limits are documented; battery and CPU are measured on real OEM devices.

### Screenshot and QR scam review (M)

**For users:** pick a screenshot of a suspicious message or a picture of a QR code. Tessiv reads it and runs the scam checker.

**How:** a user-selected image through the system picker, with offline OCR and barcode decoding bundled in the app (no network model download at scan time). The extracted text is shown so the user can correct it before checking. No camera permission is needed at first.

**Boundaries:** QR links are never opened automatically. Multiple QR codes, corrupt images and oversized files are bounded.

---

## Revised order after the external security review (2026-10-16)

An outside security reviewer read the Tessiv Security Brief. With the user's agreement, the order below replaces the release plan above where they differ.

**Product decision:** every feature ships in the app for everyone. Paid tiers and pricing will be decided later. "Advanced access" below is a technical mode, not a paid tier.

1. **0.4: Spyware and fake-app check, with the first signed indicator pack.** *Status 2026-10-16: implemented and tested on an Android 10 phone; see `PROGRESS.md`. Still open: official signatures for banking and other Play apps.*
   - The pack bundles AssoEchap stalkerware indicators (CC BY 4.0): package names, signing certificates, server domains and APK hashes. The pack is signed with its own key, separate from the app key, and is verified before use.
   - New heuristics:
     - an app with no launcher icon that holds monitoring access;
     - an app that starts at boot and runs a background service with no icon;
     - a name that sounds like a system component but isn't signed as one.
   - Official-app signatures, including rotated keys, flag a modified copy of a known app ("potentially repackaged") or an app using another app's name.
   - The DNS monitor flags and refuses lookups of known stalkerware servers.
   - ENCLAY Intelligence (CC BY 4.0) is a candidate second source. It aggregates other feeds, so check each upstream license before adding it.
2. **Release readiness, in parallel:** production signing, Play policy declarations, Play listing.
3. **Before-install APK review**, reusing the pack and official-app signatures.
4. **Advanced access (Shizuku, optional, free):**
   - one-tap revoke, freezing apps, background limits;
   - camera, microphone and location history from app-ops records, read through Android's history APIs. Shizuku runs as the shell user and cannot read `/data/system` files directly; check this on a device first.
   - Typed calls only, never shell commands built from strings, and a permission check before every action.
5. **Full firewall:**
   - our own forwarding engine (NetGuard and TrackerControl are GPLv3, so we reimplement rather than reuse their code);
   - site names read from the TLS handshake, with no decryption;
   - UDP 443 (QUIC) blocked so traffic falls back to TCP, and known DoH/DoT endpoints listed;
   - a persistent notification when the VPN is lost;
   - lockdown mode that blocks all traffic except apps allowed in it (a VPN on/off switch is not enough);
   - the complete lifecycle test matrix before calling it a firewall.
6. **Live scam alerts (opt-in notification listener):** a quiet mode and false-positive feedback, documented truncation of notification previews, and a Play declaration.

**Added at the user's request (0.5.0):**
- A zero-click protection checklist, with real data where Android allows and honest "check yourself" steps where it doesn't.
- Advanced-spyware indicators (MVT and Amnesty) in the signed pack.
- Plain language throughout and a visual dashboard. See `PROGRESS.md`.

**Review claims that were corrected:**
- Android "intrusion logging" belongs to Android 16 Advanced Protection and is not readable by other apps.
- Other apps' live camera and microphone state is not available to normal apps.
- The "65% of malware request a permission twice" statistic is unverified.

## 0.4: Deeper insight

### Before-install APK review (M)

**For users:** before installing an APK someone sent, Tessiv shows what it will ask for, who signed it and whether it matches an app already installed.

**How:** Storage Access Framework picker; manifest, requested permissions and signing-certificate inspection; comparison with an installed package of the same name. Nothing is installed or uploaded.

**Boundaries:** a valid signature proves which key signed the file, not that the publisher is trustworthy. The interface keeps those two things separate.

### Weekly "changes worth reviewing" digest (L)

**For users:** a weekly local summary of unusual changes per app, with plain explanations. Example: "Notes used 10 times more mobile data this week than in the previous four weeks."

**How:** local history, opt-in Usage access, `NetworkStatsManager` (API 23+), bounded DNS-monitor aggregates and the connection-owner lookup (API 29+). Baselines are reset or annotated after app updates. Thresholds are deterministic and explained first; the AI narrates afterwards. Android 13+ notifications need consent.

**Boundaries:** this replaces the earlier idea of precise "contacted 40 new domains at 3 a.m." alerts, which current telemetry cannot support reliably. DNS queries do not prove connections; resolver and shared-UID attribution, caching, encrypted DNS and monitoring gaps limit it. Travel, updates and CDN changes create normal novelty. Too little coverage is reported as "not enough data", never "normal". Coverage is a release gate.

### Evaluated Arabic AI answers (M)

**How:** an Arabic evaluation set covering dialectal scams, mixed Arabic and English, and factual grounding against Tessiv data. It ships only if it meets predefined accuracy thresholds; the reviewed Arabic guidance from 0.2 remains the fallback.

### Network configuration review (M)

**For users:** "Is my current network set up safely?" shown as facts, never a verdict.

**How:** `LinkProperties` for DNS, proxy and Private DNS; `WifiInfo.getCurrentSecurityType()` on API 31+, respecting redaction and location requirements.

**Boundaries:** it reports configuration; it never certifies a network as safe.

---

## Later

- **Authenticated signature packs (M–L).** Optional signed hash packs matched by the existing scanner (`AppScanner.kt`, `ThreatDatabase.kt`). Signing authenticates the publisher, not the classification. Packs need redistribution rights, provenance and corrections, pinned keys with rotation, rollback protection and atomic install. Packs come from an existing trusted publisher or a user import, because Tessiv runs no server. Coverage and pack age are shown; the result is "no exact match", never "clean". Repacked or updated malware defeats exact hashes.
- **Unified firewall and DNS monitor.** Requires the forwarding engine gate in `ROADMAP.md` (candidate HevSocks5Tunnel, audit and full validation).
- **Google Play release.** Policy assessment starts now; submission comes later. It needs a `QUERY_ALL_PACKAGES` declaration with a core security purpose, a VpnService declaration and listing disclosure (a local tunnel, not a remote encrypted endpoint), an accessibility declaration for the narrow deterministic cache helper, a data safety form and a production signing key. Pilot users will have to uninstall the development-signed APK first.

## Will not be promised

Android blocks these for normal apps:

- Live or historical camera and microphone use by other apps.
- Play Protect status.
- Reading other apps' private data or messages.
- Any "this phone is safe" certificate.

## Public announcement alignment

The pilot LinkedIn post mentions four directions. They map to this plan as follows:

| Post wording | Plan item | Release |
| --- | --- | --- |
| A real firewall per app | Per-app internet blocker | 0.3 |
| Instant explanations when a new app asks for risky access | Update change cards, plus background watch notifications | 0.2 |
| AI that walks you through fixing issues | Review-setting guidance with AI explanations of reviewed steps | 0.2 |
| Learning what is normal | Weekly changes digest | 0.4 |

## Sources

- [VpnService.Builder](https://developer.android.com/reference/android/net/VpnService.Builder), [Android VPN guide](https://developer.android.com/develop/connectivity/vpn)
- [Receiving shared content](https://developer.android.com/develop/ui/compose/sharing/receive)
- [Settings API](https://developer.android.com/reference/android/provider/Settings), [NetworkStatsManager](https://developer.android.com/reference/android/app/usage/NetworkStatsManager), [WifiInfo](https://developer.android.com/reference/android/net/wifi/WifiInfo)
- Play policies: [package visibility](https://support.google.com/googleplay/android-developer/answer/10158779), [VpnService](https://support.google.com/googleplay/android-developer/answer/12564964), [accessibility](https://support.google.com/googleplay/android-developer/answer/10964491)
- OEM background limits: [Xiaomi](https://www.mi.com/global/support/faq/details/KA-507611/), [Samsung](https://developer.samsung.com/mobile/app-management.html)
