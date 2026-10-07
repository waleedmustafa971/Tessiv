# Android limitations

USB authorization, updated APK installation/launch and application audit were verified on Xiaomi model 24117RN76G, Android 15/API 35, with arm64-v8a/armeabi-v7a/armeabi support. Re-detect connection and properties each session; HyperOS version and background behavior were not established. See HANDOFF.md for the exact APK, current runtime checks and remaining test gaps.

PackageManager metadata is a scan-time snapshot. `QUERY_ALL_PACKAGES` is declared because broad application inspection is core to this personal sideloaded utility. System policies/profile isolation can still restrict visibility. Private APK parts may be unreadable. Grant flags do not describe historical access or every AppOps restriction. Cross-profile apps and enabled-service settings may be inaccessible. Unreadable packages are counted, not reported safe. Scan-to-scan first-observed/update events are observations, not a complete installation broadcast history.

Ordinary Android apps cannot use AppOps callbacks to observe arbitrary apps' complete camera/microphone histories. [AppOpsManager](https://developer.android.com/reference/android/app/AppOpsManager) callbacks describe operations tracked for the calling app; third-party access to system-wide events has permission restrictions. [Android's privacy controls](https://developer.android.com/training/permissions/explaining-access) provide system indicators and Privacy Dashboard. Tessiv audits requested/granted permissions and opens the public privacy settings action; the user selects Privacy Dashboard there. There is no universal verified public intent that directly opens every OEM's dashboard. Unsupported settings intents fall back to main Settings. No recording permissions are requested.

Capability modes:

| Mode | Actual status |
| --- | --- |
| STANDARD | Implemented package/permission audit, local storage, SAF and settings routing; earlier scan/navigation/persistence smoke checks passed, exhaustive/new-source runtime checks pending |
| ADB_ASSISTED | Not implemented/verified |
| SHIZUKU_ASSISTED | Not implemented/verified |
| ROOT_ASSISTED | Not implemented; root never requested |

[VpnService](https://developer.android.com/reference/android/net/VpnService) generally allows one VPN per profile. Tessiv's DNS monitor asks for confirmation before replacing another active VPN. It never calls `VpnService.prepare()` outside an explicit start, because for an already-approved app that call silently takes the VPN slot from another app. The monitor only routes its private resolver address. Strict Private DNS, app-level DNS over HTTPS and hard-coded addresses bypass it. Cached answers are not looked up again, so not every connection produces a lookup. App attribution needs Android 10+, and lookups the system makes for itself appear under system UIDs. DNS over TCP to the monitor is reset, so truncated UDP answers can fail. There is no IP-level blocking and no unusual-upload detection yet.

Device checks: Play Protect has no public on-device API and is reported unavailable. Wireless debugging uses a non-public setting key and may be unreadable. Root indicators can be hidden by root-hiding tools. Key attestation availability and root of trust vary by device; a chain that does not verify to a pinned Google root is reported unavailable, and revocation is not checked.

Per-app data totals come from NetworkStatsManager after the user grants Usage access. Android records them in roughly two-hour buckets, so they lag live traffic. They are totals, not connections. No hidden APIs or unverified Shizuku access are used.

SAF folder selection honors scoped storage. Android may deny Downloads roots and protected folders. Recursion is limited to six levels, 2,500 folder visits and 500 files; child listings are bounded. SHA-256 duplicate analysis considers same-size files up to 4 MB each and 32 MB total. Larger duplicate analysis, MediaStore-wide Downloads listing and persistable folder selection are incomplete. No total-device storage claim is made.

HyperOS background killing, lock/network changes, permission revocation and battery impact remain untested for the DNS monitor and background watch. Package broadcasts reach Tessiv only while its process runs, because Android 8+ does not deliver them to manifest receivers; otherwise changes are found at the next periodic check, whose timing Android controls. `getChangedPackages` sequence numbers reset at reboot, so removals before a reboot are not confirmed. Battery settings guidance never disables unrelated protections.

Cache cleaning: since Android 6, apps cannot delete other apps' caches. Android 11+ offers one clear-all-cache dialog, available only to apps with All files access, and it always clears every app; there is no supported way to exclude apps from it. Clearing only some apps therefore goes through each app's settings page. HyperOS closed that dialog silently in testing; see PROGRESS.md. Cache sizes come from StorageStatsManager and need Usage access. CPU temperature and CPU load are not readable by ordinary apps, so the dashboard's heat reading is the battery sensor plus Android's thermal status.

Automatic cache cleaning depends on the text and layout of Settings screens. It is tested in unit tests against AOSP and HyperOS wording, but a ROM or language change can make it skip apps (it times out safely). Android 13+ may require "Allow restricted settings" before a sideloaded app's accessibility service can be turned on.
