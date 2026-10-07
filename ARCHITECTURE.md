# Architecture

`App.tsx` owns the stack and five-tab navigation. `src/screens` contains Home, Network, Applications, Privacy, Activity, Settings, application/event details, onboarding and file cleanup. `src/components/ui.tsx` defines reusable typography, surfaces, status, risk, permission, settings, timeline, loading, empty/error and confirmation controls. React Native SVG renders vectors; Reanimated handles subtle button feedback; native stack transitions and modal sheets respect system/user reduced motion. FlatList virtualizes application, privacy, activity and file rows.

`src/state/SecurityProvider.tsx` holds a native snapshot and capability metadata. Themes, trust and user preferences persist through SQLite. App foreground transitions refresh the stored snapshot and capabilities; permission data explicitly remains an audit-time snapshot until a new scan. No polling or continuous service is started.

`specs/NativeSecurity.ts` is the supported TurboModule/codegen contract for the offline RN baseline. `SecurityPackage` registers the Kotlin module. Promise-based operations execute on a single worker; UI intents run on Android's UI thread. Snapshots are coarse, structured JSON, with bounded event results. Icons are loaded only on details, and APK hashing runs on demand outside JavaScript.

Native components:

- `engine/AppScanner.kt`: public PackageManager metadata, installer visibility, requested/granted permission flags, signing certificate fingerprints, enabled accessibility services, active device administrators and base/split APK fingerprints.
- `engine/RiskRules.kt`: independent review signals and explicit explanations; no malware score.
- `engine/ScanChanges.kt`: baseline-aware audit comparisons for metadata, permissions and enabled roles; changes and replacement snapshot are stored atomically. This is not a continuous background watcher. Risk priorities now distinguish informational/moderate/high and preserve explicit trust separately from no findings.
- `engine/ThreatDatabase.kt`: bounded versioned schema, exact SHA-256 matching, HTTPS attribution validation. Bundled database is empty.
- `engine/NetworkRules.kt`: tested packet metadata parsing, numeric address matching and upload-window primitive. These are not connected to traffic or enforcement.
- `data/SecurityDatabase.kt`: SQLiteOpenHelper version 1 with ten entities, indexed history and package data, FK cascade, transactional scans, bounded retention. Future migrations must be explicit; no destructive migration fallback is allowed.
- `StorageAccess.kt`: bounded DocumentsContract queries, limited duplicate hashing and per-file deletion results after UI confirmation.
- `SecurityModule.kt`: capabilities, settings routing, picker lifecycle, audit events, optional notifications and diagnostics export.

Schema entities map to `installed_application`, `application_permission`, `security_finding`, `network_connection`, `traffic_sample`, `firewall_rule`, `security_event`, `trusted_application`, `threat_signature`, `application_settings`. Network/firewall tables are unused until forwarding is integrated; no fictional records are inserted. Threat matching currently reads the bundled JSON; update/import/mirroring into the threat table is not implemented.

Events cap at 5,000 retained rows / 500 returned per snapshot; connections cap at 10,000; traffic samples cap at 20,000. Time retention is 1/7/30/90 days, pruned during reads/writes. Application records hold the latest visible scan. Declared permission data can be larger on devices with many packages; paging is a future optimization to measure on-device.

Future network integration requires a pinned, licensed maintained forwarding library, a protected local transport, IPv4/IPv6 TCP/UDP/DNS lifecycle tests, bounded native aggregation, actual IP enforcement and network change/revocation recovery. Research candidates include [HEV SOCKS5 tunnel](https://github.com/heiher/hev-socks5-tunnel) (MIT), but it is not bundled. Its SOCKS transport needs a protected, local forwarding implementation; an external proxy would violate this project's requirements. WorkManager/foreground services should be added only with actual background work and current service requirements verified.
