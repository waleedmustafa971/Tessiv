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

[VpnService](https://developer.android.com/reference/android/net/VpnService) generally allows one VPN per profile. A future enable flow must show explicit coexistence confirmation before Android's VPN permission dialog. Socket protection is required to prevent loops. Creating TUN alone is not forwarding; this build has no VpnService declaration. No IP/domain blocks, traffic statistics, reliable attribution or unusual-upload events are available. Encrypted DNS/QUIC/TLS may prevent hostname inspection even with future forwarding; no hostname or app identity should be inferred without evidence.

UsageStatsManager/NetworkStatsManager special access is not requested because those APIs alone cannot provide a dependable per-connection monitoring replacement. No hidden APIs or unverified Shizuku access are used.

SAF folder selection honors scoped storage. Android may deny Downloads roots and protected folders. Recursion is limited to six levels, 2,500 folder visits and 500 files; child listings are bounded. SHA-256 duplicate analysis considers same-size files up to 4 MB each and 32 MB total. Larger duplicate analysis, MediaStore-wide Downloads listing and persistable folder selection are incomplete. No total-device storage claim is made.

HyperOS background killing, lock/network changes, permission revocation and battery impact remain untested. No continuous monitoring service currently runs, so the app cannot detect real monitoring interruptions. Battery settings guidance never disables unrelated protections.
