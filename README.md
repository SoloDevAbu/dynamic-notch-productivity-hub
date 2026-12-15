# Dynamic Notch

An offline Tauri 2 desktop overlay for Windows x64 and Apple Silicon macOS. Phase 2 adds File Shelf, Clipboard Manager and Quick Notes to the notch. The other nine widgets are still demonstrations. No account, telemetry, CDN or network service is required.

## Use the notch

- **File Shelf** accepts files and folders through the native picker or a drop on the notch. Click to open, drag a row into another app, or right-click to reveal or copy its path. References leave the original in place. Managed mode applies to future additions. It creates a separate working copy. Removing or expiring that copy discards edits made to it. Pin entries to keep them.
- **Clipboard Manager** starts off. Enable Record clipboard in Settings → Clipboard. Hiding the widget keeps recording active. Use Pause or turn recording off to stop. Click to copy, or use the arrow keys and Enter within the list. Open the item menu to preview. Filters are fallible and storage is local plaintext. Pause before copying private material. Clearing history leaves the system clipboard unchanged.
- **Quick Notes** opens a new editor with Ctrl+Alt+N on Windows or Command+Option+N on macOS. Change or disable this independent shortcut in Settings → Quick Notes. Edit the title directly. Use Ctrl or Command with B, I or S to format Markdown or save. Native undo and redo work in the textarea. Use the eye for preview and TXT or MD to export to a new filename. Storage can export all saved notes.
- **Settings** provides sorting, retention, exclusions, storage usage and module resets. Defaults keep 100 unpinned shelf items and 200 unpinned clipboard items for seven days each. Pinned items survive expiration and count limits. Lowering limits can remove entries immediately. Back up important data separately.

## Run locally

Install Node 24, pnpm 11.25.0, stable Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). Use MSVC C++ Build Tools and WebView2 on Windows, or Xcode Command Line Tools and native ARM64 Rust on macOS.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm dev
```

The browser preview on port 1420 starts expanded on a fresh profile. Use the bottom strip to change state, switch between simulated macOS, MacBook and Windows displays, or reopen settings. The preview stores sample content and preferences in localStorage. Drop test files or paste text into the enabled history widget to simulate events. Use synthetic data. Desktop drag-out and background monitoring require Tauri.

Stop the preview and run `pnpm tauri dev` for the desktop app. It starts its own Vite server in desktop mode. Hover or click the notch, or press Ctrl+Shift+Space on Windows or Command+Shift+Space on macOS. Pin keeps the panel open. Escape dismisses a focused panel. Use the tray or menu bar for settings, a sample activity, visibility and quit.

Reopening the app brings up settings even when the tray is hidden. Use Display → Center on primary, then General → Enable notch and Show notch in the tray if needed. General → Restore defaults requires confirmation. Desktop preferences live in preferences.json in Tauri's app data directory for com.solodevabu.dynamicnotch.

## Codex Cloud

From /workspace/dynamic-notch-productivity-hub on the Debian x64 image, run `bash scripts/cloud-install.sh` on first use and when lockfiles change. Run `source scripts/cloud-env.sh` in each Bash shell. Use `pnpm dev --host 0.0.0.0` for the browser preview. The Cloud WebKit runtime may fail to start auxiliary processes. Use the native CI jobs to check desktop integration.

## Verification and builds

Run `pnpm lint`, `pnpm build`, `pnpm test`, `pnpm test:rust` and `pnpm test:e2e`. Desktop packaging uses `pnpm build:desktop` automatically. Install dependencies and packaging tools online. Runtime data, UI and preferences stay local. Windows bundles the offline WebView2 installer. macOS uses system WebKit.

- [Testing, CI and artifact downloads](docs/TESTING.md)
- [Architecture and adding widgets](docs/ARCHITECTURE.md)
- [Platform differences and limitations](docs/PLATFORM_SUPPORT.md)
- [Dependency decisions](docs/DEPENDENCIES.md) and [license inventory](docs/THIRD_PARTY_LICENSES.md)
- [Roadmap](docs/ROADMAP.md)
