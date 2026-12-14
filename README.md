# Dynamic Notch

Offline desktop setup for Windows x64 and Apple Silicon macOS. The placeholder has one action. **Run local check** exercises Rust IPC on desktop and local React state in the browser. No productivity features are implemented.

## Development

Install Node 24, pnpm 11.25.0 and stable Rust. Follow the [Tauri 2 platform prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS. Windows requires the MSVC C++ build tools and WebView2. macOS requires Xcode Command Line Tools and the ARM64 Rust toolchain.

Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm dev
```

Vite serves the browser preview on port 1420. Stop it before running `pnpm tauri dev`, which starts Vite itself. The shadcn/ui component source is in `src/components/ui`. Tailwind v4 runs through Vite.

## Codex Cloud

On the Debian x64 Cloud image, use the existing checkout in /workspace/dynamic-notch-productivity-hub. Run `bash scripts/cloud-install.sh` once and after lockfile changes. Run `source scripts/cloud-env.sh` in each shell. The script selects workspace-local Rust and WebKit dependencies and system Chromium. Use `pnpm dev --host 0.0.0.0` for browser development. The Cloud image supports compilation and mock IPC testing. Full native UI checks require a working system WebView and graphical session.

## Verification

```sh
pnpm build
pnpm test
pnpm test:rust
pnpm test:e2e
```

The production build runs TypeScript checks. Playwright serves dist on port 4173, blocks external requests, switches offline and clicks the button. Inspect screenshots in test-results and JUnit XML in reports. Run `pnpm exec playwright test --ui` for interactive inspection on a graphical machine.

On a desktop with the platform prerequisites, run the packaged WebView smoke test.

```sh
pnpm tauri build --debug --no-bundle --features smoke -- --locked
node scripts/native-smoke.mjs
```

The smoke build clicks the button inside the native WebView, waits for the Rust response and exits. Its test-only exit command is excluded from normal builds.

## Packaging and CI

Pushes, pull requests and manual runs trigger Desktop checks. Both jobs verify the runner architecture, run tests, then build unsigned installers. Run the matching command on the target OS.

```sh
pnpm tauri build --target x86_64-pc-windows-msvc --bundles nsis -- --locked
pnpm tauri build --target aarch64-apple-darwin --bundles dmg -- --locked
```

Download installer-* and checks-* from the Actions run. The latter contains browser screenshots, test reports, native logs and failure traces when available. With GitHub CLI and Actions read access, use `gh run list --workflow desktop.yml`, `gh run view RUN_ID --log-failed` and `gh run download RUN_ID --dir reports/ci`.

Dependency installation and packaging need network access. The Windows installer embeds the offline WebView2 installer. macOS uses system WebKit. The app bundles its assets locally and uses no external services, telemetry or CDN. Unsigned builds may trigger platform trust prompts.
