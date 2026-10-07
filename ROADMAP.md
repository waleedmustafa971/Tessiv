# Tessiv security hub roadmap

Principle: show what was observed, why it matters, and the supported action. Permissions and unusual traffic are not malware verdicts. No numerical confidence score or invented data.

## Current increment

- Native risk rules now distinguish informational, moderate, and high review priority. Requested capabilities alone remain informational; granted SMS reading, active accessibility and device administration receive contextual review explanations. A combined high-priority rule explicitly distinguishes requested overlay capability from confirmed authorization.
- Home shows mutually exclusive app priority counts, including explicit user trust and a separate no-rule-findings category. Informational-only apps do not trigger review notifications or counts. Existing snapshots require a rescan.
- Audit comparisons persist permission-request/grant changes, installation-source changes, update metadata, visible signing history, and accessibility/admin state changes atomically with the replacement snapshot. First audits establish a baseline; disappearing packages do not prove uninstallation. Old snapshots without role fields do not invent changes.
- These comparisons run during audits. Continuous package-change broadcasts/WorkManager scheduling and background permission watching are not implemented yet.

## Network dependency gate

Candidate: [HevSocks5Tunnel](https://github.com/heiher/hev-socks5-tunnel), MIT, documented Android build and IPv4/IPv6 TCP/UDP support. This is a candidate, not a bundled or validated engine. A tun-to-SOCKS transport still needs a local relay, socket protection, per-flow metadata/attribution, lifecycle integration, limits, and enforcement. A proxy running on an external server does not meet Tessiv's local-only requirement.

[Android VPN documentation](https://developer.android.com/develop/connectivity/vpn) requires permission preparation and protected transport to avoid forwarding loops. One VPN per profile means coexistence needs explicit confirmation. No TUN interface will be established until permitted traffic actually forwards.

Before enabling Network/Firewall: pin and audit engine/submodule revisions and licenses; retrieve source with working download access; integrate protected local TCP/UDP relay; validate IPv4/IPv6, DNS, malformed packets, connectivity changes, revocation, locked-screen/background behavior, and fail-safe teardown using controlled endpoints. Verify attribution against supported public APIs rather than infer package names from traffic.

## Remaining increments

1. Local VPN monitor and connection persistence, then enforced per-app/IP firewall. Validate Wi-Fi/mobile/roaming/temporary policies individually; do not expose unsupported allow-once/ask/background controls.
2. Package change worker and role/permission watchdog, with capability-specific observations and notification coalescing.
3. Device integrity: public API observations for screen lock, encryption, patch date, developer/ADB settings, active network/VPN, Private DNS and proxy; mark restricted Play Protect, bootloader, CA and root information unavailable where not reliably obtainable.
4. Privacy and special access sections: overlays, notification listeners, unknown-source installation, location; no clipboard scraping or invented camera/microphone history.
5. Local DNS allow/block rules and authenticated threat-feed updates. Encrypted DNS/domain attribution limits must stay visible. Reputation sources and geo/ASN lookups require provenance and a privacy-conscious update mechanism.
6. Local traffic baselines and configurable anomaly detection after reliable byte/app/screen/network observations exist; insufficient baseline is unavailable, not safe. Alerts describe unusual uploads, not stolen files.
7. APK inspection through user-selected readable files, signer/history comparisons and sideload review. No automatic uploads.
8. Wi-Fi inspector, security profiles and emergency controls only for policies the engine actually enforces. Global sensor/security controls use supported Android settings flows.
9. Daily/weekly local reports and user-directed JSON/PDF export, excluding unavailable metrics instead of displaying invented zeroes.

Standard mode remains useful without elevated access. Certificate/MITM, root indicators, sensor history and firmware state require separate API/capability research; absence of an indicator cannot certify integrity.
