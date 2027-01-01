# Dynamic Notch

An offline Tauri 2 desktop overlay for Windows x64 and Apple Silicon macOS. Version 2.0.0-rc.2 is an unsigned internal candidate with twelve built-in widgets and local extensions. No account, telemetry, CDN or network service is required.

## Version 2 highlights

- Run [video and audio jobs](docs/MULTIMEDIA.md) in Quick File Tools. **Install the separate offline media kit first.** No FFmpeg binaries ship in this candidate.
- Build [workflows](docs/WORKFLOWS.md) in Settings and run them from Quick Actions. [Profiles](docs/PROFILES.md) switch the workspace without copying personal data.
- In Settings → Appearance, choose Metallic, Obsidian, Aurora, Brushed Titanium, Liquid Glass or Frosted Glass. Glass uses local shading and transparency. The desktop behind the window determines the final tint. Select a solid colour or reset the style to remove the material.
- Try Appearance, Extensions and Import & export in Settings. [Five example widgets](examples/widgets) demonstrate the [declarative format](docs/EXTENSIONS.md).
- See [testing](docs/TESTING.md), [performance](docs/BENCHMARKS.md) [release limits](docs/KNOWN_LIMITATIONS.md) and the [V2 readiness review](docs/READINESS.md).

## Use the notch

- **File Shelf** accepts files and folders through the native picker or a drop on the notch. Click to open, drag a row into another app, or right-click to reveal or copy its path. References leave the original in place. Managed mode applies to future additions. It creates a separate working copy. Removing or expiring that copy discards edits made to it. Pin entries to keep them.
- **Clipboard Manager** starts off. Enable Record clipboard in Settings → Clipboard. Hiding the widget keeps recording active. Use Pause or turn recording off to stop. Click to copy, or use the arrow keys and Enter within the list. Open the item menu to preview. Filters are fallible and storage is local plaintext. Pause before copying private material. Clearing history leaves the system clipboard unchanged.
- **Quick Notes** opens a new editor with Ctrl+Alt+N on Windows or Command+Option+N on macOS. Change or disable this independent shortcut in Settings → Quick Notes. Edit the title directly. Use Ctrl or Command with B, I or S to format Markdown or save. Native undo and redo work in the textarea. Use the eye for preview and TXT or MD to export to a new filename. Storage can export all saved notes.
- **Quick Launcher** opens with Ctrl+Alt+Space or Command+Option+Space. Type to search, use the arrows and Enter to open, and Escape to dismiss. Add a local item or HTTP(S) website with Add. The star saves a favourite. Right-click for pinning, ordering within a group, deletion or forgetting a launch. Refresh after installing or moving applications. Only the external browser handles website navigation.
- **Focus Timer** toggles with Ctrl+Alt+T or Command+Option+T. Reset or cancel an active timer before changing modes. Pomodoro defaults to four 25-minute sessions with five-minute short breaks and a 15-minute long break. Breaks and new sessions start on demand unless enabled in Settings. Countdown accepts 1–86,400 seconds. Stopwatch records up to 200 laps. A running or paused timer stays accessible after collapse. Adjust notifications, chime, compact visibility and shortcuts in Settings.
- **System Monitor** shows live local counters. Select a metric for hardware, volume or interface details. Choose up to three compact metrics in Settings. Sampling defaults to every two seconds when visible. Background sampling and all alerts start off. A dash indicates an unavailable or warming sensor. Browser preview data is simulated.
- **Quick File Tools** processes local images, archives and static PDFs. Select files directly, choose a shelf batch or drop files onto the open widget. Use the input count to change order. Run creates new files. Jobs shows progress, cancellation, retry, savings and output actions. See [formats and safety limits](docs/USER_GUIDE.md#quick-file-tools). Browser jobs simulate UI only.
- **Now Playing** follows supported Windows media sessions or running Music, Spotify and VLC players on Mac. Enable it explicitly. Pick a source or leave selection automatic. Commands vary by session.
- **Downloads** follows recognizable temporary file changes in Downloads and up to eight other selected folders. Enable watching to begin. Clear history removes references and leaves files alone.
- **Calendar** displays your day, week, month and next 30 days. Create recurring events, exchange local ICS files and join meetings explicitly. Apple calendar access is optional.
- **Reminders** manages lists, deadlines, repeating tasks and history. Keep the app running for alerts. Use the compact notch to snooze, complete or start focus.
- **Quick Actions** groups launcher favourites, app functions and OS controls. Pin, reorder, hide or assign Alt+Shift+1 through 9 in Settings.
- **Live activities** share the compact notch. Use the dots to switch, × to dismiss, and Settings → Live Activities to choose priorities. Battery alerts are separately opt-in. See the [guide](docs/USER_GUIDE.md) and [platform matrix](docs/PLATFORM_SUPPORT.md).
- **Settings** provides sorting, retention, exclusions, storage usage and module resets. Defaults keep 100 unpinned shelf items and 200 unpinned clipboard items for seven days each. Pinned items survive expiration and count limits. Lowering limits can remove entries immediately. Back up important data separately.

Use Settings → Storage to back up saved notes, completed focus sessions, local events, lists and tasks to a private JSON file. Restore adds missing records only. Before upgrading, quit and back up your full local profile as explained in the [installation guide](docs/INSTALLATION.md).

## Run locally

Install Node 24, pnpm 11.25.0, stable Rust (1.95 or newer) and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). Use MSVC C++ Build Tools and WebView2 on Windows, or Xcode Command Line Tools and native ARM64 Rust on macOS.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm dev
```

The browser preview on port 1420 starts expanded on a fresh profile. Use the bottom strip to change state, switch between simulated macOS, MacBook and Windows displays, or reopen settings. The preview stores sample content and preferences in localStorage. Drop test files or paste text into the enabled history widget to simulate events. Use synthetic data. Desktop drag-out and background monitoring require Tauri.

Stop the preview and run `pnpm tauri dev` for the desktop app. It starts its own Vite server in desktop mode. Hover or click the notch, or press Ctrl+Shift+Space on Windows or Command+Shift+Space on macOS. Pin keeps the panel open. Escape dismisses a focused panel. Use the tray or menu bar for settings, visibility and quit.

Reopening the app brings up settings even when the tray is hidden. Use Display → Center on primary, then General → Enable notch and Show notch in the tray if needed. General → Restore defaults requires confirmation. Desktop preferences live in preferences.json in Tauri's app data directory for com.solodevabu.dynamicnotch.

## Codex Cloud

From /workspace/dynamic-notch-productivity-hub on the Debian x64 image, run `bash scripts/cloud-install.sh` on first use and when lockfiles change. Run `source scripts/cloud-env.sh` in each Bash shell. Use `bash scripts/cloud-health.sh` to check a resumed environment. Keep the existing stores and targets within a trusted checkout. Reuse a running project preview or start `pnpm dev --host 0.0.0.0` when needed. For a network-isolated Linux WebView test, build the debug smoke binary as described in [Testing](docs/TESTING.md) and run `bash scripts/cloud-smoke.sh`. The Windows and macOS jobs cover the release platforms.

## Verification and builds

Use [focused checks or the combined verification command](docs/TESTING.md). See the [CI audit and usage model](docs/CI.md). Standalone desktop packaging runs `pnpm build:desktop` automatically. Install dependencies and packaging tools online. Runtime data, UI and preferences stay local. Windows bundles the offline WebView2 installer. macOS uses system WebKit.

- [Testing, CI and artifact downloads](docs/TESTING.md)
- [Architecture and adding widgets](docs/ARCHITECTURE.md)
- [Platform differences and limitations](docs/PLATFORM_SUPPORT.md)
- [Dependency decisions](docs/DEPENDENCIES.md) and [license inventory](docs/THIRD_PARTY_LICENSES.md)
- [User guide](docs/USER_GUIDE.md), [troubleshooting](docs/TROUBLESHOOTING.md) and [known limitations](docs/KNOWN_LIMITATIONS.md)
- [Performance](docs/PERFORMANCE.md), [security](docs/SECURITY.md), [privacy draft](docs/PRIVACY.md) and [EULA draft](docs/EULA.md)
- [Release process](docs/RELEASE_PROCESS.md) and [candidate notes](CHANGELOG.md)
- [Roadmap](docs/ROADMAP.md)

## Permanent performance requirements

These apply to every change and future phase. See [benchmarks](docs/BENCHMARKS.md) and [budgets](docs/PERFORMANCE_BUDGETS.md).

1. Preserve versioned performance budgets.
2. Run the permanent regression suite on each change.
3. Add benchmarks for each new feature to the shared suite.
4. Minimize idle CPU and memory, including helper processes.
5. Prefer event-driven work.
6. Load expensive functionality on demand.
7. Bound caches, queues and background concurrency.
8. Keep blocking work off UI and native main threads.
9. Prefer efficient, commercially compatible open-source libraries.
10. Check maintenance, licenses, transitive costs and measured performance.
11. Preserve offline operation and privacy.
12. Test synthetic scale before shipping data-heavy features.
13. Include performance changes, evidence and limitations in every PR.
14. Never disable checks, weaken budgets or replace references to pass CI.
15. Suspend inactive and disabled features while preserving required timers and explicitly enabled services.

Run `pnpm perf` with Chromium installed for the production browser, optimized database and desktop size checks. Use `PERF_EXTENDED=true pnpm perf` for endurance. See [results](docs/PERFORMANCE.md) and the per-target performance artifacts in Desktop checks.
