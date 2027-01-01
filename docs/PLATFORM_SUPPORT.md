# Platform support

## Apple Silicon macOS 12+

NSScreen safeAreaInsets and auxiliary top areas supply physical cutout dimensions. The shell converts Tauri's scaled top-left coordinates to AppKit's global bottom-left coordinate system. Automatic mode prefers a detected housing, then the primary display. A virtual notch is available on displays without a housing or by user choice. The camera area stays clear of controls in physical mode.

The overlay uses accessory activation, status window level and all-Spaces, stationary, full-screen auxiliary collection behavior. It uses Tauri's macOSPrivateApi flag for WebView transparency. This affects Mac App Store eligibility. System presentation options are an application-wide full-screen hint and can miss individual Spaces. macOS controls hit testing at transparent corners. No accessibility or screen recording permission is requested.

## Windows x64

Use a top-centered virtual notch within the monitor work area. SetWindowPos applies physical size and position without activation on initial placement and layout changes. Hover and collapse keep the WebView2 surface in place. A GDI region limits drawing and input to the current notch area. Large offsets are clamped so the entire panel can open around the same center. The tray provides access while the overlay is excluded from the taskbar. Full-screen detection compares the foreground window rectangle to the monitor and excludes shell windows. Borderless apps, auto-hidden taskbars and exclusive games can behave differently.

## Shared limits

Hover preserves the active application. Click or shortcut requests focus so Escape and focus loss can dismiss. A global shortcut conflict leaves tray recovery available. Reopening the executable activates settings. Launch-at-login can be restricted by OS policy. Changes after hot-plug, full-screen or wake can take one sampling interval. Manual monitor selection uses name and position and may revert to primary after rearrangement.

Test physical alignment, mixed DPI, sleep/wake, Spaces, task switching, transparent hit testing, hotkey conflicts, login behavior and signed distribution on actual devices. CI uses unsigned packages and a scripted desktop smoke check. Linux is a Cloud development host only.

## Files, notes and clipboard

- Tauri receives Finder and Explorer drops over the actual overlay. Outgoing drags use the drag crate in copy mode through AppKit or Windows OLE. Destinations choose which formats they accept. Local paths are required. App sandbox rules, permissions, elevated targets, offline cloud files and virtual files can prevent transfers. Missing references are flagged on refresh. Re-add the new location after a move.
- Managed copies have a 512 MiB and 10,000-entry limit per selection item. Nested symlinks are unsupported. Reference folders are never crawled for sizes. Thumbnail support covers PNG, JPEG, WebP and GIF up to 32 MiB with decode limits. Unsupported media keeps an icon. Some readers can hold a managed file open and defer cleanup.
- Windows uses clipboard change notifications and attempts to resolve the owner executable. macOS checks pasteboard changeCount every 750 ms by default and estimates the source from the frontmost application. Very fast changes can be missed. Exclusions match comma-separated name fragments without regard to case. With exclusions configured, unknown owners are skipped. Concealed, transient and confidential formats and known password manager names are filtered where detectable. Optional text heuristics can miss secrets or skip ordinary text. Neither filters nor app attribution are guarantees.
- Clipboard data and notes are unencrypted. The app uses a private directory and restricts Unix modes to 0700 for the root and 0600 for SQLite. Windows inherits the user's local app data permissions. SQLite secure_delete reduces residual data, but backups, WebView drafts, disk snapshots and other clipboard services can retain copies. Enable OS disk encryption when appropriate. Saved clipboard item size is measured after conversion, so temporary decoding memory can exceed it.
- Notes are limited to 250,000 editor code units and 1 MiB on save. Single exports write the body. Bulk exports write the title and body into numbered files in a fresh directory. The app refuses to overwrite an existing file. The settings view reports logical payload sizes separately from the database file.

## Everyday utilities

| Area | Windows x64 | Apple Silicon macOS |
| --- | --- | --- |
| Discovery | Common and user Start Menu Programs folders, Shell Link COM resolution and eligible packaged identities from AppsFolder | /Applications, /System/Applications and ~/Applications, including nested app folders |
| Opening | OS associations for desktop links and files. Application Activation Manager for package IDs without command arguments | Launch Services through the OS opener, including .app bundles |
| Elapsed clock | GetTickCount64 | CLOCK_MONOTONIC |
| Icons | Shell image factory for file-backed entries | NSWorkspace for file-backed entries |

Portable apps outside these roots need a custom shortcut. AppsFolder availability depends on OS policy and package registration. A package or unresolved shell item may have a generic icon. Shortcuts and default handlers can run software, so select trusted files only. Only website opens intentionally hand an address to the external browser. Local paths, website targets, recent launches, timer state and session history share the same plaintext database as the Phase 2 modules.

Sleep-inclusive clocks measure active elapsed time while the process lives. Restart recovery depends on the system clock while the app was closed. A manual clock change during that gap can affect the restored time. The OS can suppress notifications and WebView audio playback. Shortcuts can be unavailable when already registered by another app. A hidden monitor with background sampling off cannot generate alerts.

CPU and network rates need a baseline. Traffic sums per-interface deltas across the current collection session, including virtual adapters where exposed. Session totals restart when collection is suspended. Storage shows the first reported mounted volume with other volumes in details. The first readable battery supplies charge and state. External power is inferred from charge state. Health, time to empty, cycles, temperature and GPU load require hardware and OS support. Virtual machines often expose none of these. No probing of internet connectivity or remote sensor service is performed.

## Candidate verification boundaries

The Windows package installs per user and carries the offline WebView2 installer. macOS uses system WebKit. The bundle minimum is macOS 12. Certify CSS container queries, modern color functions and keyboard navigation on each supported WebKit version before advertising minimum-version support. Windows and macOS both require an interactive account for the tray, clipboard, shortcuts and dialogs. The Linux Cloud host is a development target.

Verify real housing alignment and virtual positioning separately. Test Retina and fractional Windows DPI, negative display offsets, hot-plug, rotation, scaling, taskbar placement, menu-bar auto-hide, Spaces and full-screen transitions. Check edge hit testing, focus return, native drags, shortcut conflicts, launch at login, system sleep, audio, notification delivery, shutdown, restarts and retention on upgraded hardware profiles. Compare measured battery, thermals and GPU with system tools. Log the device, OS, scale and actual outcomes without personal data.

## File tools

Windows x64 and Apple Silicon use the same Rust transformations. Native dialogs provide inputs and destinations. Cross-app drag uses the existing Windows and macOS adapter. Linux is a development target. Browser preview simulates operations with local fixtures and cannot produce user files.

## V1.2 integration matrix

| Surface | Windows x64 | macOS Apple Silicon |
|---|---|---|
| Media | Public GSMTC session broker. Edge, Chrome, Spotify, VLC, Apple Music and other players depend on their Windows media transport integration and current content. | Public Apple events via JavaScript for Automation for Music, Spotify and VLC. Permission per player. No universal browser media API. |
| Controls | Session flags gate transport, seeking, repeat and shuffle. App activation requires a validated packaged identity. No per-session volume. | Music and Spotify scripting dictionaries offer track, transport, volume, shuffle and repeat. VLC uses its play toggle, next/previous and available timing. Commands can be rejected by player or content. |
| Artwork | Session thumbnail streams only, subject to size and decoder limits. | Placeholder. Remote artwork URLs and private frameworks are excluded. |
| Files | ReadDirectoryChangesW through notify | FSEvents through notify. Downloads access may require permission. |
| Power | Battery library and system power status | Battery library and NSProcessInfo for Low Power Mode |

Player names describe integration candidates, not a validated player/version matrix. Verify on interactive desktops with local tracks, multiple sessions, streams without duration, denied/revoked consent, seek restrictions, sleep/wake, battery hardware and adapter changes before shipping. The generic battery provider identifies external versus battery supply where known. Adapter model and wattage are unavailable.

Download recognition uses direct children ending in .crdownload, .part, .partial, .download or .opdownload and a corresponding final name. Other files, randomized temporary names, direct writes, nested files, events missed during shutdown or coalesced away by the OS can be missed. A manually created matching pattern may look like a download. No reliable byte total, ETA, percentage or provider commands are available through this interface. Use local folders only. Reconnect unavailable directories and retry. Linux is a development host without a production media adapter.

## Phase 7 personal productivity

Both desktop targets use local SQLite events and reminders. Windows uses ICS for calendar exchange. Windows appointment and task APIs depend on host capabilities, providers and identity, so this unpackaged app does not claim universal calendar or task access. macOS EventKit calendar reading is optional. Native Reminders would need separate authorization and reconciliation. No native task provider is connected. Reminders rely on the running app and the system notification service. OS delivery, focus policies, sleep and permission changes need physical verification.

Windows uses Core Audio endpoint volume, LockWorkStation, SetSuspendState without forcing suspension and ms-settings links. Policy can deny sleep. Mac uses fixed system commands for volume, mute, sleep and appearance, plus the system shortcuts CLI. Appearance can require Automation permission. Mac lock opens Lock Screen settings. Bluetooth, Wi-Fi, display, brightness, sound and OS Focus open settings where supported. Settings URLs vary by OS release. There is no automatic DND synchronization. Linux preview has no production system actions.

## Phase 8 studio

Windows x64 and macOS arm64 share application features and require a separate reviewed local FFmpeg kit for audio and video. H.264 requests the Media Foundation or VideoToolbox encoder where available. Native acceleration, external playback, drag-out, display transitions, global shortcut conflicts and physical notch fit need verification on real hardware. Linux supports software processing for development. Browser preview simulates services and file results.
