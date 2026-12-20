# V2.0 candidate review

2.0.0-rc.2, Apple build 10302, is an internal unsigned candidate. Distribution remains blocked. Start from Phase 8.1 merge 7304f36. Preserve the brand, per-user installation and com.solodevabu.dynamicnotch identity. No schema change, new permission, credential store or public release. See the Phase 8.2 PR for head-specific measurements and validation.

## Memory and startup

[Phase 8.1 PR evidence](https://github.com/SoloDevAbu/dynamic-notch-productivity-hub/actions/runs/50621487840) showed 265.45 MB idle working set on Windows with 23.851 MB in the app. Mac RSS was 173.98 MB including 92.258 MB in the app. Helpers alone accounted for about 242 MB and 82 MB respectively by difference of summary values. The Windows sum already exceeds the target even with app memory excluded. This does not establish a universal framework minimum or a leak. Compare real devices and a matched minimal WebView shell before declaring a technical floor.

- Preserve the original process-family definition, geometry probe, prelaunch snapshots, modes, settling periods and paired references. Windows follows descendants in the sampled WebView2 family. macOS also attributes new WebKit processes outside the PID tree. Other new WebViews can inflate that figure. Pre-existing helpers can be missed. CPU pairs spanning changed process membership remain invalid.
- Working sets and RSS can double-count shared pages. New role totals retain that overlap. Windows private commit is an additional nonresident-inclusive measure. Neither is proportional set size. Native heap allocations, proportional resident pages, GPU device memory and SQLite resident cache bytes are not isolated by these counters. Chromium heap and retained node/listener checks cover the browser fixture only. Codec peak measurements are separate.
- One overlay is necessary. Settings is created on demand and destroyed on close. Native smoke now exercises three opens and two intervening closes. Launcher discovery is demand-driven. All twelve expanded implementations are lazy. Outgoing layers stay bounded at two. Thumbnail and app-icon caches expire after two minutes of inactivity via the existing worker, with 3 MiB / 96 thumbnail and 1 MiB / 128 icon bounds. Artwork remains bounded at eight scaled images. Backups stream notes and focus rows into the bounded JSON buffer. Planner records are still materialized.
- No fixed two-second delay was found on the visible path. Seven overlay listener registrations previously waited in series. Registration is now concurrent, with partial failure cleanup before bootstrap. Recovery, timers, planner wakeups, shortcuts and consent checks remain in place. Profile on real Apple hardware before assigning any remaining WebKit launch cost to a specific allocator or plugin.
- The synthetic React profiler measured 20 unnecessary expanded-panel commits for 20 persistent job progress changes. A regression test requires zero. Only displayed activity titles drive that panel. Visibility observers ignore unrelated progress, statistics and elapsed ticks. Large catalogs skip impossible candidates using disjoint substrings for single-pattern Fuse queries. The original ranker orders survivors. Longer patterns use the full index. No frame-rate cap or animation-duration change.

## Service and trust boundaries

| Surface | Controls and remaining verification |
| --- | --- |
| Shelf, History, Notes | Page queries and bounded thumbnails. Originals remain references unless managed copies are explicitly selected. Clipboard requires opt-in, respects pause and rechecks preferences after capture. Filtering cannot exclude all secrets. Test cross-app drag and clipboard formats on physical desktops. |
| Launcher, Focus, Monitor | Demand-based catalog, local validated targets, deadline waits and timer restart recovery. Hidden sampling is disabled by default and throttled when requested. Check wake, clocks, battery saver and display changes on hardware. |
| Tools, Media, Downloads | Opaque handles, local paths, staged output, archive link and traversal checks, bounded workers, direct media argv and cancellation with child reaping. Live events use bounded channels and generation checks. Check external players, encoders, cancellation recovery and long download bursts on each OS. |
| Calendar, Reminders, Actions | External calendars are opt-in and read-only. Deadline-driven waits, scoped listener teardown and action confirmation. Test revoked calendar access, recurring alarms across sleep and OS shortcut conflicts. |
| Studio and profiles | Typed actions, declarative manifests, explicit grants and disabled new widgets. Import removes shortcuts on replaced profiles and workflows. It cannot re-enable suppressed monitored integrations. Restoring a previous local snapshot is a separate user action. Profile changes use existing services. No arbitrary scripts or new Tauri permissions. |

## Recovery and privacy

Use disposable profiles. Preserve a complete, access-controlled offline copy of the closed application profile, local database and managed objects before upgrade. Include preferences, local WebView storage for pending drafts and original source files separately. Backups and local data can contain private text.

- Portable JSON restores saved notes, completed focus sessions, planner records and lists additively in one transaction. Existing IDs win. It excludes clipboard history, managed files, shelf metadata, external calendars and running timer state. Preserve those local records via the full profile. The active timer is recovered locally from SQLite.
- Configuration export covers selected presentation, layouts, profiles, workflow and extension data. Review labels and content. Permissions, device bindings and launch steps are excluded. The last pre-import settings snapshot can be restored. Invalid settings are quarantined when possible. Interrupted sync, disk-full simulation and interrupted migration tests do not certify recovery after physical power loss.
- There are no application credentials to migrate. Keep account-free operation. If credentials become necessary, use the user’s macOS Keychain or Windows Credential Manager through reviewed platform bindings. Do not put secrets into ordinary preferences, exports or logs. Those stores do not encrypt bulk SQLite data. Full-disk encryption and account isolation are recommended. Additional database encryption would require a reviewed key-recovery and migration design.

## Dependency findings

The locked production-target Cargo graphs for x86_64-pc-windows-msvc and aarch64-apple-darwin omit the six warned versions. Recheck using cargo tree with each target after lock changes. Keep RustSec warnings visible.

| Advisory | Assessment |
| --- | --- |
| RUSTSEC-2024-0429 | glib 0.18.5 VariantStrIter unsoundness on the Linux GTK development chain. A fixed 0.20+ version cannot be substituted directly in GTK 0.18. No direct use found in app code. Track upstream GTK/Tauri support. |
| RUSTSEC-2024-0370 | Unmaintained proc-macro-error 1.0.4 via GTK and glib macros. Upgrade with the upstream development stack. |
| RUSTSEC-2026-0370, 0371, 0372 | Unmaintained zvariant, zbus_names and zvariant_derive via Linux D-Bus tooling. Track plugin updates. |
| RUSTSEC-2026-0543 | Unmaintained chrono 0.4.46 in lock resolution through serde_with. Absent from the checked active graphs. Avoid adding direct use. |

See [notices](THIRD_PARTY_LICENSES.md). No forced dependency upgrades or warning suppressions. The media test kit remains a separate build with explicit protocol and format selection. Installed payload checks reject common codec tools and libraries by filename. This does not certify static linkage, codec patents or redistribution. Keep the existing MINGW64 deprecation visible until a separate UCRT64 kit trial verifies Media Foundation, toolchain runtime dependencies and real-codec parity. Do not ship the kit.

## Owner gates

1. Approve product identity, publisher, copyright, three platform icon assets, local chime rights and final support terms. The app uses system typography and library icons. Verify all asset provenance and MPL source delivery. Approve the [EULA](EULA.md), [privacy policy](PRIVACY.md), notice supplements, WebView2 and any separate multimedia distribution.
2. Verify per-user NSIS upgrades, offline WebView2 provisioning, SmartScreen and Authenticode on clean Windows x64. Verify macOS 12+ Apple Silicon, supported WebKit CSS, Gatekeeper, Developer ID, hardened runtime, notarization, stapling and quarantine. Review private transparency API eligibility. No minimum Windows build, RAM floor or hardware acceleration guarantee has been certified.
3. Complete [physical-device checks](PLATFORM_SUPPORT.md), high-refresh and mixed-DPI sessions, disconnected installs, constrained disk, long-duration memory and energy profiling, and performance sign-off under an approved controlled profile. Green hosted checks alone cannot clear these gates.
4. Follow [release controls](RELEASE_PROCESS.md). No signing, tag, publication or distribution is authorized by this report. For rollback revert the review commits on a separate branch, rebuild and use a protected pre-upgrade profile copy if required. Never delete user data to downgrade.
