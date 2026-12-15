# Dynamic Notch

An offline Tauri 2 desktop overlay for Windows x64 and Apple Silicon macOS. Phase 1 provides the notch, activity presentation, widget navigation and a separate preferences window. The twelve widgets display samples. Dragging demonstrates a drop target and leaves files untouched.

## Run locally

Install Node 24, pnpm 11.25.0, stable Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). Use MSVC C++ Build Tools and WebView2 on Windows, or Xcode Command Line Tools and native ARM64 Rust on macOS.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm dev
```

The browser preview on port 1420 starts expanded on a fresh profile. Use the bottom strip to change state, switch between simulated macOS, MacBook and Windows displays, or reopen settings. The preview stores preferences in localStorage.

Stop the preview and run `pnpm tauri dev` for the desktop app. It starts its own Vite server in desktop mode. Hover or click the notch, or press Ctrl+Shift+Space on Windows or Command+Shift+Space on macOS. Pin keeps the panel open. Escape dismisses a focused panel. Use the tray or menu bar for settings, a sample activity, visibility and quit.

Reopening the app brings up settings even when the tray is hidden. Use Display → Center on primary, then General → Enable notch and Show notch in the tray if needed. General → Restore defaults requires confirmation. Desktop preferences live in preferences.json in Tauri's app data directory for com.solodevabu.dynamicnotch.

## Codex Cloud

From /workspace/dynamic-notch-productivity-hub on the Debian x64 image, run `bash scripts/cloud-install.sh` on first use and when lockfiles change. Run `source scripts/cloud-env.sh` in each Bash shell. Use `pnpm dev --host 0.0.0.0` for the browser preview. The Cloud WebKit runtime may fail to start auxiliary processes. Use the native CI jobs to check desktop integration.

## Verification and builds

Run `pnpm lint`, `pnpm build`, `pnpm test`, `pnpm test:rust` and `pnpm test:e2e`. Desktop packaging uses `pnpm build:desktop` automatically. Install dependencies and packaging tools online. Runtime UI, sample data, preferences and diagnostics stay local. Windows bundles the offline WebView2 installer. macOS uses system WebKit.

- [Testing, CI and artifact downloads](docs/TESTING.md)
- [Architecture and adding widgets](docs/ARCHITECTURE.md)
- [Platform differences and limitations](docs/PLATFORM_SUPPORT.md)
- [Dependency decisions](docs/DEPENDENCIES.md) and [license inventory](docs/THIRD_PARTY_LICENSES.md)
- [Roadmap](docs/ROADMAP.md)
