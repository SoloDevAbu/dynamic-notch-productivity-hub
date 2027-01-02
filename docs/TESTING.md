# Verification

## Fast feedback and completion

Start at the [project map](ARCHITECTURE.md#start-here). Check status and the relevant diff. Search tracked sources with targeted paths. Use a direct test during development. Examples below assume Node 24, the pinned pnpm version and stable Rust.

| Change | First checks |
| --- | --- |
| Notch and lifecycle | `pnpm test src/App.test.tsx` and Playwright setup and release |
| Widget, workflow, extension | `pnpm test src/studio` or the mapped folder, then matching specs |
| Rust service | `pnpm test:rust FILTER` and corresponding IPC tests |
| Storage | Rust migration and recovery tests, then `pnpm perf:db` |
| Media | Generated real-codec tests below, studio and tools specs, then workloads |
| CI, build or global settings | `pnpm test:ci`, actionlint, full verification and both native jobs |

For focused UI checks build once with `pnpm build`, then use `pnpm test:e2e advanced.spec.ts` or a focused Playwright filter. Rebuild after input changes. Tests serve dist. Never reuse a desktop build for browser checks. Expand on shared, security, native or uncertain impact.

Start with an empty reports/perf directory as described in [benchmarks](BENCHMARKS.md). Archive previous measurements outside that folder before collecting new evidence. Run **`pnpm verify`** on the final tree with NOTCH_TEST_MEDIA pointing to the [reviewed test kit](MULTIMEDIA.md). This runs the suite below plus automation fixtures, the permanent performance suite, compliance inventory and desktop frontend build. The studio benchmark explicitly warns when the kit is absent. Such a run alone is incomplete. Also run the dedicated media correctness tests, `python3 scripts/verify-tools.py`, the security audits, native smoke and release checks below. CI independently covers both native targets. Use PERF_EXTENDED=true when specified below. Avoid repeating `pnpm perf` or the individual checks on identical inputs after a successful combined run. Its internal interaction and worker stages require the fresh browser dist produced by the parent command.

For diagnosis, the individual commands are

```sh
pnpm lint
pnpm build
pnpm test
pnpm test:rust
pnpm test:e2e
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --all-features --locked -- -D warnings
```

Vitest exercises the engine, settings and registry. Rust tests check timers, storage, migration, serialization, invalid values, monitor selection and scaled geometry. Playwright serves the browser build on port 4173. It checks offline interaction, settings persistence, hover, pin, drop, simulated displays and navigation. Inspect test-results for screenshots and failure traces. Use pnpm exec playwright test --ui on a graphical machine.

## Desktop

```sh
pnpm tauri build --debug --no-bundle --features smoke -- --locked
node scripts/native-smoke.mjs
```

On the Debian Cloud image, use `bash scripts/cloud-smoke.sh` in place of the Node command after building. The wrapper uses Bubblewrap with read-only library mounts so WebKit can find its helper executables, a private temporary home, Xvfb, a D-Bus session and no network. This requires user namespaces, read-only overlay support, xauth and a recent Bubblewrap. The script leaves the host filesystem unchanged apart from the native test log.

Close any running instance first. The smoke-only script clicks a collapsed overlay, waits for expanded widget content, then verifies native dimensions, decoration status, visibility, topmost level, tray registration and three Settings openings with intervening window teardown. The runner requires a success message and zero exit. Smoke mode uses defaults and bypasses foreground full-screen suppression to isolate the test from runner state.

Build the matching installer on its target OS.

```sh
pnpm tauri build --target x86_64-pc-windows-msvc --bundles nsis -- --locked
pnpm tauri build --target aarch64-apple-darwin --bundles dmg -- --locked
```

Desktop checks use windows-2022 x64 and macos-26 Apple Silicon. Full checks run on PRs, Sunday endurance, manual dispatch, pre-signing validation and all main pushes without [verified equivalent evidence](CI.md#phase-83-execution-contract). A verified main push keeps its fresh audit. Use the linked original PR run for native artifacts. For a fresh full run use `gh workflow run desktop.yml --ref main -f extended=true`. Use `node scripts/ci-summary.mjs RUN_ID` for a single snapshot with the SHA, job times, slow steps and live artifact bytes. Exit 2 means pending, 1 means failed or incomplete. See [CI policy](CI.md). Match the commit with gh run list, inspect gh run view RUN_ID --log-failed and retrieve artifacts with gh run download RUN_ID --dir reports/ci. The checks archives include XML, build and native logs, browser screenshots and any failure traces. Installer archives contain the EXE or DMG.

## Manual verification

On both platforms, launch twice, open and close settings, change the shortcut, test tray actions, disable and recover the overlay, and confirm preferences after restart. Check pointer behavior in the transparent corners, Escape after keyboard activation, file drag cancellation and automatic collapse. Test login, sleep, monitor removal, full-screen switching and a real camera housing on a MacBook. Compare idle CPU and memory using Activity Monitor or Task Manager with settings closed, then during repeated expansion. Browser screenshots cannot establish those results.

## Phase 2 verification

Vitest covers nested interaction locks and draft recovery including stale write acknowledgments. Rust uses isolated temporary databases and synthetic files for migrations, storage safety, thumbnails, expiration, filters, persistence, literal search, managed copies and export protection. The indexed search test prints a local timing with cargo test --manifest-path src-tauri/Cargo.toml indexed_page -- --nocapture.

Playwright uses browser fixtures. The checks archives include expanded, grid, files-added, clipboard, copied, notes, editor, markdown and settings screenshots. Check the production boundary after pnpm build:desktop by verifying dist has no mock, Desktop or alpine assets. Run pnpm build again before Playwright.

CI explicitly runs the ignored system_clipboard test on disposable Windows and macOS runners. It overwrites and clears the system clipboard. Keep this test off personal desktops. It exercises a change notification and native capture and restoration with synthetic contents. The Tauri smoke feature uses a separate temporary database, checks default recording and shortcut registration and exercises note save, search and deletion over IPC.

On actual machines, drag multiple files and folders into the collapsed notch, cancel a drag, drop a row into Finder or Explorer and another app, and verify the source still exists. Repeat in managed mode. Move a reference and reopen the panel. With synthetic data only, check exclusion behavior, image and file restoration, pause and resume, global note hotkey delivery, editor focus, draft recovery on restart, and canceled and conflicting exports. Verify the installed packages offline. These checks require interactive desktop sessions.

### Notch interactions

- Hover, leave and re-enter during both directions at 50%, 100% and 180% speed. Verify that the mouth stays inside the idle shape and that the top curves meet the screen on both sides. Check display scaling, a camera cutout and reduced motion.
- Leave the notch idle for one minute. Watch for a smile, a yawn and sleep. Check that animation stops after the short sleep pulses and that hovering wakes the puppy.
- Open the actions for Clipboard Manager, Quick Notes and Quick Launcher. Compare their alignment with File Shelf, then click inside the notch outside the menu. Check native dropdown chevrons at narrow and normal widths.
- In a new reminder, toggle the calendar twice, try a leap day, edit the time and confirm. Reopen, change the day, then dismiss with Escape. Check the original value is intact.

### File Shelf interactions

Exercise the following with synthetic media and an empty disposable profile on both native targets. The browser cases in `tests/productivity.spec.ts` check the layout, dismissal and guide flow. OS drag negotiation and picker stacking require native checks.

- Hover from idle and leave during opening. Check the header, search field and icons stay at their final sizes, including at fractional display scaling. Repeat with reduced motion.
- From Explorer or Finder drag a file and a directory onto the collapsed notch. Move into the middle of the expanded target before release. Check both rows appear exactly once and originals remain. Repeat with an already open shelf, then cancel a drag.
- Choose Add files and Add folders. Each picker should appear in front of the notch. Cancel one and confirm the shelf is usable immediately.
- Open More actions, dismiss via backdrop and Escape, then choose Quick File Tools on a video. Only the select control should open a menu. Click elsewhere in the same row to dismiss. Without a kit, open the installation guide offline, close it and confirm the previous selection remains.

## Phase 3 verification

- Run the full suite above. Browser tests in tests/utilities.spec.ts cover the launcher, all timer modes, compact controls, switching, settings and monitor details. Playwright writes launcher, pomodoro, countdown, stopwatch, completion, timer-compact, system-monitor, system-compact and three settings images into test-results. These use browser fixtures. CI includes them in the checks archives.
- Rust tests use temporary databases, synthetic timestamps and interface counters alongside real CPU and memory collection. Run the compiled test executable with `--exact hub::monitor::tests::sustained_sampling` under a process profiler for six readings at one-second spacing. This measures the isolated sampler and test runtime. Use Task Manager and Activity Monitor for full application numbers, including WebView children.
- Native smoke creates a disposable profile, refreshes the application catalog, adds and deletes a website without opening it, exercises stopwatch commands and checks for a real RAM measurement in the rendered monitor. Native notifications are suppressed in smoke builds. The installed build still needs a device check for real launches, default handlers, packaged applications, shortcut conflicts, native icon quality, chime, notification permissions, sleep and restart recovery.
- On a laptop, compare CPU, RAM, battery and storage with OS tools. Verify interface reconnects, unplug and reconnect power, set a temporary low alert threshold, check cooldown and restore defaults. Compare visible sampling with paused and opt-in background behavior. Avoid collecting private data in screenshots or logs.

## Release candidate

Run the full commands above and check both workflow YAML files with actionlint. Run pnpm audit, cargo audit --file src-tauri/Cargo.lock and node scripts/compliance.mjs. Use fresh synthetic profiles. Release tests exercise all twelve widgets at 380 × 250, rapid switching, keyboard recovery, reduced motion and offline network assertions. Timer completion must have one compact face throughout the state change. Review every screenshot and switch-performance.json. See [performance](PERFORMANCE.md) for the isolated desktop comparison.

Rust cases cover old schemas, malformed settings quarantine, linked paths, interrupted staging, unknown objects, attached images, clipboard filters, oversize or invalid data and additive restore rollback. To check native backup UI manually, create a note and completed focus session, export, edit the note, import and verify the conflict is skipped. Test cancel, a read-only destination, a truncated file and import into a second empty test account.

On disposable hosted runners scripts/verify-installer.mjs silently installs NSIS or verifies and mounts the DMG and copies the app into a temporary folder. It compares binary bytes including Tauri’s NSIS marker, checks bundled notices, launches the release, checks a second process exits, inserts a synthetic note, terminates and relaunches, verifies schema and integrity, then runs the uninstaller or removes the temporary app. It requires the pinned Phase 3 main artifact to check an in-place upgrade with a seeded v3 database. Missing historical references fail validation. Inspect reports/perf/installer-stages.json for separate elapsed seconds, including preparation and uninstall. Inspect the Upgrade annotation. The test terminates its own process. Graceful tray quit, real user interaction, Gatekeeper and zero-network installation still require manual checks.

The Windows smoke build exercises a hover, leave and click sequence. It checks the actual HWND rectangle, WebView viewport and GDI region through expansion and return. The startup probe measures visible region width, falling back to window bounds for unshaped windows. For physical review, record the top of the display at 125% scaling. Check the first and last frames of repeated reveals for horizontal displacement or a missing puppy. Confirm that clicking beside and below the settled notch reaches the desktop.

## Required performance checks

Use `pnpm perf` for a standalone performance run or `pnpm verify` for the combined suite. Review `reports/perf/comparison.md`, raw samples and the per-platform Actions summaries. Run `PERF_EXTENDED=true pnpm perf` for lifecycle and retention changes. Use the extended Desktop checks dispatch for native populated-profile endurance. See [reproduction](BENCHMARKS.md) and [failure policy](PERFORMANCE_BUDGETS.md). Installer verification and synthetic clipboard writes require disposable machines. Keep personal profiles untouched. The release benchmark is ignored in ordinary Cargo tests and explicitly run in CI.

## File tools

Run the [file benchmarks](BENCHMARKS.md#permanent-file-processing-workload). Installed-platform smoke builds also convert a synthetic shelf PNG to WebP via production IPC, check dimensions, persisted preferences and the new shelf reference. Browser tests cover contextual selection, changes of order, settings persistence, cancellation and offline switching using preview services. Unit tests inject disk-full and permission error kinds. On Linux the suite also writes through /dev/full and tests denied output creation as a non-root user. Separately exercise an actual full drive and a read-only destination, cross-app dragging, notification permissions, shutdown and folder removal on disposable machines. Check that signed, interactive and animated inputs fail closed and inspect page order, profiles and output dimensions with other readers.

## Live activities

Use tests/live.spec.ts with the preview build only. Explicit local fixtures exercise session changes, partial capabilities, rejected access, concurrent tasks, transfers, file actions and settings. Inspect test-results/live-* screenshots. Native tests cover filesystem notifications, battery edges, media command validation and image limits. Windows also probes the session broker. macOS invokes its scripting bridge with all players excluded. Smoke checks cover live IPC defaults, preferences and rejection of inactive controls. These checks cannot establish player compatibility or verify physical charging events.

## Phase 7 personal productivity

Run the shared suite and inspect personal.spec.ts screenshots. Native smoke exercises disabled calendar permission, preference saving, leap-day offsets, event and task creation, snooze and deletion in temporary storage. Never grant live permissions or run disruptive controls in CI. On disposable accounts verify permission denial and revocation, system sleep, time zone changes, realistic calendar data, hotkey conflicts and notifications. Check original notes and clipboard remain unchanged after conversion.

## Phase 8 studio

Run the standard suites first. For the real media tests, build the [pinned kit](MULTIMEDIA.md), set NOTCH_TEST_MEDIA and run `cargo test --locked --manifest-path src-tauri/Cargo.toml media_ -- --include-ignored`. Preserve the [permanent benchmarks](BENCHMARKS.md). Test time-sensitive workflows on disposable profiles. The browser suites validate interactions and capture images using local adapters. Native kit tests decode generated sources and validate actual outputs. Manually test GPU selection, default applications, shortcut conflicts, display switching and file handoff on physical targets before shipping.

## Continue efficiently

Use `bash scripts/quiet.sh pnpm test src/studio` for short feedback on non-sensitive commands. It privately captures full output in a fresh temporary log and propagates failures. Quote pipelines inside `bash -o pipefail -c '...'`. Never capture credentials or user content. Diagnose the first actionable error, separate environment problems from defects, fix the cause, then rerun the affected check. Avoid blind reinstalls and cleans.

For long phases save a short checkpoint in the existing PR description or task handoff at meaningful boundaries. Use the authorized review branch for durable code. A temporary log or uncommitted change may disappear.

```text
Phase / milestone · branch @ SHA · base
Done · decisions · touched modules
Checks @ SHA · configuration · evidence link
Failures / blockers · remaining scope · next action
```

On resume verify status, HEAD, base, diff and Actions SHA. Reuse valid results only for matching inputs and environments. Keep reasoning suited to the problem. Do not automatically lower model effort or split off duplicate investigations.
