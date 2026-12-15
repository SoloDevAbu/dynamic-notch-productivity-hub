# Verification

Use the setup in README.md. Run from the repository root.

```sh
pnpm lint
pnpm build
pnpm test
pnpm test:rust
pnpm test:e2e
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --all-features --locked -- -D warnings
```

Vitest exercises the engine, settings and registry. Rust tests check activity validation, migration, serialization, invalid values, monitor selection and scaled geometry. Playwright serves the browser build on port 4173. It checks offline interaction, settings persistence, hover, pin, drop, simulated displays and navigation. Inspect test-results for screenshots and failure traces. Use pnpm exec playwright test --ui on a graphical machine.

## Desktop

```sh
pnpm tauri build --debug --no-bundle --features smoke -- --locked
node scripts/native-smoke.mjs
```

Close any running instance first. The smoke-only script clicks a collapsed overlay, waits for expanded widget content, then verifies native dimensions, decoration status, visibility, topmost level, tray registration and settings window visibility. The runner requires a success message and zero exit. Smoke mode uses defaults and bypasses foreground full-screen suppression to isolate the test from runner state.

Build the matching installer on its target OS.

```sh
pnpm tauri build --target x86_64-pc-windows-msvc --bundles nsis -- --locked
pnpm tauri build --target aarch64-apple-darwin --bundles dmg -- --locked
```

Desktop checks run on pushes, pull requests and manual dispatch. Match the commit with gh run list, inspect gh run view RUN_ID --log-failed and retrieve artifacts with gh run download RUN_ID --dir reports/ci. The checks archives include XML, build and native logs, browser screenshots and any failure traces. Installer archives contain the EXE or DMG.

## Manual verification

On both platforms, launch twice, open and close settings, change the shortcut, test tray actions, disable and recover the overlay, and confirm preferences after restart. Check pointer behavior in the transparent corners, Escape after keyboard activation, file drag cancellation and automatic collapse. Test login, sleep, monitor removal, full-screen switching and a real camera housing on a MacBook. Compare idle CPU and memory using Activity Monitor or Task Manager with settings closed, then during repeated expansion. Browser screenshots cannot establish those results.

## Phase 2 verification

Vitest covers nested interaction locks and draft recovery including stale write acknowledgments. Rust uses isolated temporary databases and synthetic files for migrations, storage safety, thumbnails, expiration, filters, persistence, literal search, managed copies and export protection. The indexed search test prints a local timing with cargo test --manifest-path src-tauri/Cargo.toml indexed_page -- --nocapture.

Playwright uses browser fixtures. The checks archives include expanded, grid, files-added, clipboard, copied, notes, editor, markdown and settings screenshots. Check the production boundary after pnpm build:desktop by verifying dist has no mock, Desktop or alpine assets. Run pnpm build again before Playwright.

CI explicitly runs the ignored system_clipboard test on disposable Windows and macOS runners. It overwrites and clears the system clipboard. Keep this test off personal desktops. It exercises a change notification and native capture and restoration with synthetic contents. The Tauri smoke feature uses a separate temporary database, checks default recording and shortcut registration and exercises note save, search and deletion over IPC.

On actual machines, drag multiple files and folders into the collapsed notch, cancel a drag, drop a row into Finder or Explorer and another app, and verify the source still exists. Repeat in managed mode. Move a reference and reopen the panel. With synthetic data only, check exclusion behavior, image and file restoration, pause and resume, global note hotkey delivery, editor focus, draft recovery on restart, and canceled and conflicting exports. Verify the installed packages offline. These checks require interactive desktop sessions.
