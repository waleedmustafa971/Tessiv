# Security model

Tessiv inspects data Android makes accessible to the installed app. It cannot certify a device as safe. Requested permission combinations, a non-Play installer, active accessibility/admin roles and installation capabilities are review signals. An unknown installer stays unknown. User trust reduces review counts but preserves findings.

No VPN interface is established, no firewall control promises enforcement, and no protection-active claim is emitted in this build. Primitive packet/firewall tests do not establish forwarding correctness. No data-loss or sensor-access observations are invented.

Local database files live in Android's app-private sandbox. Backup is disabled. No credentials or private encryption keys are stored, so there is currently no secret-storage requirement; a future authenticated feed or protected secret must use Android Keystore, not ordinary settings. App metadata and events are not independently encrypted at rest beyond Android's device encryption and sandbox. An unlocked/root-compromised device is outside that protection boundary.

Release cleartext communication is disabled. Debug permits HTTP only for the Metro development requirement; debug builds are development artifacts, not hardened release distributions. No app code uploads logs or inventories. Diagnostic export is user-initiated through SAF and includes build/device/capability metadata only, not package lists, events or browsing records. Native error messages omit file names, packet data and personal inventory.

Network-derived parsing primitives validate lengths, fragment conditions and transport header sizes; unsupported IPv6 extensions return unavailable. No DNS-message parser or packet payload storage exists. Numeric firewall validation rejects hostnames, zones and invalid octets, avoiding unintended DNS resolution. Counters guard overflow; upload heuristics would produce investigation warnings only.

Bundled threat signatures use a versioned, bounded schema and no fabricated real-world indicators. Exact known-hash matching is supported during on-demand APK hashing, but the empty bundle provides no malware coverage. Remote updates are not implemented. Future updates must validate a signed database against a pinned publisher key, enforce monotonic version/integrity bounds and use HTTPS; TLS alone does not authenticate a threat publisher.

Cleanup inspects only a picker-selected folder, selects nothing automatically and shows the chosen file names/total before confirmation. Native deletion accepts only URIs observed in that picker session, validates all entries before mutation, checks metadata again, uses supported provider deletion and reports actual results. A provider may reject deletion; file metadata races cannot be fully eliminated by third-party SAF clients. No private app caches or protected directories are bypassed.

Notifications are optional, coalesced and privacy-preserving on the lock screen. There is no high-frequency polling, telemetry, recording, accessibility service, root request, bootloader modification or privilege escalation.
