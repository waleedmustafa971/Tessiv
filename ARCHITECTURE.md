# Architecture

`App.tsx` owns the stack and five-tab navigation. `src/screens` contains Home, Network, Applications, Privacy, Activity, Settings, Device check, application/event details, onboarding and file cleanup. `src/components/ui.tsx` defines reusable typography, surfaces, status, risk, permission, settings, timeline, loading, empty/error and confirmation controls. React Native SVG renders vectors; Reanimated handles subtle button feedback; native stack transitions and modal sheets respect system/user reduced motion. FlatList virtualizes application, privacy, activity and file rows.

`src/state/SecurityProvider.tsx` holds a native snapshot and capability metadata. Themes, trust and user preferences persist through SQLite. App foreground transitions refresh the stored snapshot and capabilities; permission data remains an audit-time snapshot until a new scan or background check. The Network screen polls `networkStatus` every 2 seconds only while focused. Continuous work runs natively: the user-enabled background watch (JobScheduler) and the user-started DNS monitor (VpnService).

`specs/NativeSecurity.ts` is the supported TurboModule/codegen contract for the offline RN baseline. `SecurityPackage` registers the Kotlin module. Promise-based operations execute on a single worker, with a second worker for light network status calls so polling never waits behind an audit; UI intents run on Android's UI thread. Snapshots are coarse, structured JSON, with bounded event results. Icons are loaded only on details, and APK hashing runs on demand outside JavaScript.

Native components:

- `engine/AppScanner.kt`: public PackageManager metadata, installer visibility, requested/granted permission flags, signing certificate fingerprints, enabled accessibility services, active device administrators and base/split APK fingerprints.
- `engine/RiskRules.kt`: independent review signals and explicit explanations; no malware score. Allowed special access (install apps, notification access, overlay) raises priority only when actually allowed, and only for non-system apps.
- `engine/SpecialAccess.kt`: App Ops special-access definitions and mode resolution (MODE_DEFAULT defers to the permission grant, as Android does). AppScanner records state only for access the app requests or declares.
- `engine/Attestation.kt`: bounded DER reader, Android KeyDescription parser (root of trust, patch levels) and certificate-chain verification against pinned SubjectPublicKeyInfo hashes of Google's hardware attestation roots. Revocation is not checked online.
- `engine/IntegrityRules.kt`: converts device observations into ok/review/info/unavailable checks and emits transitions between checks; network-dependent checks never generate events.
- `engine/DnsPacket.kt`: bounded IPv4/IPv6 UDP/TCP parsing and checksummed construction, single-question DNS parsing, refusal responses, answer summaries with bounded compression handling, and domain rule validation.
- `device/DeviceIntegrity.kt`: lock, encryption, patch, debugging, build, root-indicator, user-CA, VPN, Private DNS and proxy observations through public APIs, plus one hardware key attestation per boot (throwaway key, fresh challenge, deleted after use).
- `watch/`: `AuditRunner` serializes foreground and background audits; `Watch` schedules a persisted periodic JobScheduler job, plus a coalesced one-shot job after package broadcasts while the process runs; `PackageManager.getChangedPackages` confirms removals; `Notifier` posts coalesced, lock-screen-private notifications.
- `network/DnsVpnService.kt`: DNS-only VpnService. Routes a single private resolver address (10.111.222.2/32), excludes Tessiv's own UID, forwards each lookup over a protected socket bound to the underlying network to that network's resolvers, refuses ruled lookups with NXDOMAIN, and resets TCP to the resolver address. App attribution uses `ConnectivityManager.getConnectionOwnerUid` (API 29+).
- `device/Vitals.kt`: RAM, storage, battery temperature and thermal status, battery level and charging, and traffic counters for the Home live status.
- `device/CacheCleaner.kt`: per-app and per-user cache measurement through StorageStatsManager (Usage access), and the Android 11+ `ACTION_CLEAR_APP_CACHE` dialog (All files access). Partial cleans are guided through each app's settings page because Android has no selective API.
- `network/NetworkMonitor.kt` and `Traffic.kt`: in-memory recent lookups and counters, rule cache, 15-second batched aggregation into `network_connection`, device-wide TrafficStats counters, and per-app NetworkStatsManager totals (requires user-granted Usage access).
- `engine/ScanChanges.kt`: baseline-aware audit comparisons for metadata, permissions, enabled roles and special access, plus Android-confirmed removals; changes and the replacement snapshot are stored atomically. Runs for manual scans and background checks. Risk priorities now distinguish informational/moderate/high and preserve explicit trust separately from no findings.
- `engine/ThreatDatabase.kt`: bounded versioned schema, exact SHA-256 matching, HTTPS attribution validation. Bundled database is empty.
- `engine/NetworkRules.kt`: packet metadata parsing, numeric address matching and an upload-window primitive. Numeric matching is used to reject IP literals as domain rules; the upload window is not yet connected.
- `data/SecurityDatabase.kt`: process-wide singleton SQLiteOpenHelper version 1 (shared by the React module, background job and VPN service) with ten entities, indexed history and package data, FK cascade, transactional scans, bounded retention. Future migrations must be explicit; no destructive migration fallback is allowed.
- `StorageAccess.kt`: bounded DocumentsContract queries, limited duplicate hashing and per-file deletion results after UI confirmation.
- `SecurityModule.kt`: capabilities, settings routing, picker lifecycle, audit events, optional notifications and diagnostics export.

Schema entities map to `installed_application`, `application_permission`, `security_finding`, `network_connection`, `traffic_sample`, `firewall_rule`, `security_event`, `trusted_application`, `threat_signature`, `application_settings`. `network_connection` holds DNS aggregates (one row per app UID and hostname) and `firewall_rule` holds DNS rules (`domain:` or `app:` targets). `traffic_sample` is unused. Device check results and the per-boot attestation cache live in `application_settings` and are excluded from the settings map sent to JavaScript. Threat matching currently reads the bundled JSON; update/import/mirroring into the threat table is not implemented.

Events cap at 5,000 retained rows / 500 returned per snapshot; connections cap at 10,000; traffic samples cap at 20,000. Time retention is 1/7/30/90 days, pruned during reads/writes. Application records hold the latest visible scan. Declared permission data can be larger on devices with many packages; paging is a future optimization to measure on-device.

The DNS monitor is deliberately DNS-only. Connection-level monitoring and IP enforcement still require a pinned, licensed maintained forwarding library, a protected local transport, IPv4/IPv6 TCP/UDP/DNS lifecycle tests, bounded native aggregation, actual IP enforcement and network change/revocation recovery. Research candidates include [HEV SOCKS5 tunnel](https://github.com/heiher/hev-socks5-tunnel) (MIT), but it is not bundled. Its SOCKS transport needs a protected, local forwarding implementation; an external proxy would violate this project's requirements. Background work uses framework JobScheduler rather than WorkManager, so no new dependency was added.

## AI Security Analyst (`ai/`)

- `AiCore.kt` (pure, JVM-tested):
  - the model catalog, the device capability check (arm64, at least 4 GB RAM, free memory before loading, storage before downloading) and the single availability state for the UI;
  - `Sanitizer`: redacts secrets, tokens, emails, URLs, IP addresses, phone numbers and hashes, and flattens attacker-controlled app names;
  - `FindingFacts`: an allowlist mapping from app records to risk level, signal codes and Tessiv's own explanations;
  - `EventDigest`: counts plus a few notable lines, so raw history is never sent.
- `Prompts.kt` (pure): the system prompt, plus rules that mark data inside `<tessiv_data>` as untrusted and Tessiv's risk levels as authoritative. Per-task instructions; a 5,200-character budget that shrinks the largest arrays first and marks `truncated`. A keyword/IDF retriever over `assets/security-knowledge.json` (24 entries).
- `ModelFiles.kt` (pure): verified finish (size, minimum size, SHA-256), atomic replacement, import and delete. `ModelDownloader` resumes with HTTP Range, requires HTTPS, and follows redirects manually so the token is sent only to the original host.
- `SecurityContext.kt`: assembles the facts for each task natively from SQLite. JavaScript sends only a task name and identifiers. Hostnames, certificates, file paths and raw network events are excluded; network data is counts and per-app daily megabytes only.
- `AiService.kt`:
  - LiteRT-LM `Engine` on the CPU backend, with 2,048 max tokens and 360 output tokens, on one dedicated thread.
  - Lazy loading, idle unload (1, 5, 15 or 30 minutes), unloading on `onTrimMemory`, and a fresh `Conversation` per request so context stays bounded.
  - Answers stream through `MessageCallback`, and `cancelProcess()` cancels them. Events reach JavaScript as the `TessivAi` device event: context, status, token, error and done.
  - `ModelDownloadService` is a `dataSync` foreground service with a progress notification; the token is passed in memory only.
- JavaScript: `useAiStatus` and `useAiAnswer` (`src/state/useAi.ts`), the `AiAnswer` panel (which shows exactly what was shared with the model), and the AiAnalyst and AskTessiv screens, with entry points on App details, Home, Activity and Settings.
- Runtime choice: LiteRT-LM is used, not a fallback. 0.16.1 ships Kotlin 2.3 class metadata, so the app module compiles with `-Xskip-metadata-version-check`. Version 0.8.0 is the only release this Kotlin 2.1 toolchain reads natively, and it is older than the model format. Upgrading the project's Kotlin would remove the flag.
