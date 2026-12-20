# Reproducing the performance suite

Use Node 24, the pinned pnpm and stable Rust. Start at the repository root with an empty reports/perf directory. On Cloud Linux first source scripts/cloud-env.sh. All records are synthetic. Runtime networking is unnecessary. Toolchain installation, audits and CI downloads need connectivity.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm perf
PERF_EXTENDED=true pnpm perf
```

In PowerShell use `$env:PERF_EXTENDED="true"` before `pnpm perf`. The component commands are `pnpm perf:web`, `pnpm build:desktop`, `pnpm perf:db`, `node --test scripts/comparison.test.mjs` and `node scripts/budgets.mjs`. Run in that order so size checks see desktop assets. Keep raw JSON with the SHA and runtime version. CI also produces side-by-side results for the immutable reference using scripts/reference.sh in a separate disposable checkout.

The combined `pnpm verify` command includes these workloads. Reuse its results on unchanged inputs. The unsigned matrix verifies one job-local desktop bundle twice, then samples fresh candidate and historical workloads. See [CI and retention](CI.md).

## Workloads

- Chromium uses optimized browser assets and isolated synthetic services. Only loopback requests are permitted. Warm six widgets, time 36 switches to the selected widget DOM, 30 pin responses and 32 searches to the requested first match with 10,000 labels. Dispatch 100 rapid inputs then assert the last result and bounded rows. Record rAF intervals across six full spring cycles, estimated missed 60 Hz slots and long tasks. These are event-to-DOM measurements sampled at animation frames. They exclude OS input delivery and presentation.
- Reload with reduced motion for lifecycle stress. After warmup, run five batches of ten or 200 expand/collapse and switch operations. Open and close settings every tenth cycle. Force GC between batches and capture DOM nodes, listeners, layouts and used JS heap. Require at most two overlapping widget layers. After settling in reduced-motion idle, check running animations and count rAF requests over three 500 ms windows without scheduling benchmark frames. Repeat full-motion and high-refresh checks on native displays separately.
- Rust uses release optimization and a new temp store with all migrations. Insert 10,000 each of shelf references, notes and launcher entries plus 50,000 clips, bypassing normal write retention. Exercise 40-row pages, text and trigram queries with expected totals, query plans, catalog serialization, retention cleanup, repeated previews of a 2048-square image, hash deduplication and oversize rejection. Warm once, then sample 7–21 times. Compare warm cache hits separately from initial decoding. Unit tests also advance a stopwatch through 86,400 seconds and repeatedly sample enabled sensors.

## Native runs

Run Desktop checks on a PR or dispatch after the workflow is on the default branch. The Sunday schedule runs endurance. Commands for an authorized disposable runner from the repository root follow.

```sh
gh workflow run desktop.yml --ref <branch> -f extended=true
gh run watch <run-id>
gh run download <run-id> -n performance-x86_64-pc-windows-msvc
gh run download <run-id> -n performance-aarch64-apple-darwin -D mac-results
```

Desktop checks builds Windows x64 NSIS and macOS arm64 DMG from locked source. Its `node scripts/verify-installer.mjs <installer> <release-binary> --measure` requires GitHub-hosted disposable profiles. Never run the install script on a personal machine or bypass the environment guard. The prior Phase 3 package tests migration. A separate SHA-256 checked Phase 4 artifact supplies paired timing until expiry. The verifier installs each package, starts with empty application settings and database, then removes the test installation. First profile launch is a cold-profile proxy. Prior install checks can warm OS and WebView caches. Three more launches give a warm median. A prestarted native observer measures process spawn to visible overlay width via EnumWindows or CGWindowListCopyWindowInfo at roughly 10 ms intervals. It reads no titles or screen pixels. This is window visibility, not first interactive paint. Unsupported observations remain NOT VERIFIED.

Sample idle, disabled and pinned System Monitor after 4.5 seconds of settling. Measure six 10-second intervals per mode, 18 for extended candidates. Extended mode adds the same idle profile with 80,000 synthetic records, pinned where necessary. Compare populated versus empty memory. Count process CPU time over actual elapsed time, as a percent of one logical CPU. Windows sums working sets of the release and descendant WebView2 processes. macOS sums RSS of descendants and newly appearing WebKit content, GPU and network helpers on the isolated runner. Shared pages can be counted repeatedly. Pre-existing helpers, unrelated launches and process churn can distort attribution. Changed membership invalidates CPU, absent helpers invalidate family memory. Compare only like platforms. Linux `pnpm tauri build --no-bundle -- --locked` followed by `PERF_EXTENDED=true bash scripts/measure.sh` uses a disposable offline namespace and proportional set size instead.

For controlled hardware repeat release measurements on a dedicated test account with no other WebViews. Record OS build, CPU, memory, scale, refresh, power mode and WebView versions. Use WPR/WPA or Instruments Time Profiler, Core Animation and Energy Log for 60/120 Hz, sleep recovery, ten cold/warm launches, long idle and active plateaus, foreground switches, synthetic clipboard traffic versus paused and battery drain on matching hardware. Verify zero outbound traffic with system tracing. Keep recordings private. Never infer these results from Chromium. See [budget policy](PERFORMANCE_BUDGETS.md).

## Permanent file processing workload

Run pnpm perf or run pnpm build followed by pnpm perf:tools and python3 scripts/verify-tools.py. Set PERF_EXTENDED=true for the 1,000-image and 1 GiB workloads. The default includes 100 small image conversions, generated 4K and 8K gradients, 2,000 ZIP entries, a 16 MiB stored stream, a 300-page merge and split, 20 mid-copy cancellations and cleanup checks. The archive verifier reads results via Python zipfile and gzip. Inspect sample.pdf and sample.png independently with pdfinfo and identify when available.

The entry-size check reads the module path in the generated HTML, since a lazy chunk can also begin with index-. The release fixture records wall time, file sizes, 50 ms sampled process memory and accumulated CPU time for each large-image series. Batch timing includes copying synthetic inputs and syncing outputs. Peak samples may miss spikes. Recovery is sampled after 300 ms. Concurrent switch latency measures click to a matching heading on a Chromium frame on the same host as a real Rust workload in a separate process. It does not measure a packaged WebView or graphics compositor. Report distributions and resource changes. Keep these checks alongside all earlier workloads in future phases.

## Live workloads

Run pnpm perf or PERF_EXTENDED=true pnpm perf. Desktop checks also run scripts/live-perf.mjs after the browser build and the Rust live_benchmark release fixture. live-web.json stores Chromium samples, synchronous dispatch cost, source selection to frame, click to observed fixture state, frame intervals and GC heap before, during and after synthetic playback. The workload includes two active downloads, a running timer, a file progress activity, 1,000 track changes with alternating playback, 100 disconnects and 1,000 queue updates. Extended mode uses one frame per change and a 60-second hold. Recovery measures player removal with the shell still open. Desktop media latency, audio-service energy and actual monitor refresh require physical measurements.

live.json records microseconds for 10,000 synthetic filesystem events across 100 paths, 10,000 battery edge checks, a 1600² thumbnail and 10,000 cache lookups. Tests exercise native folder delivery, malformed and oversized artwork and eviction. Installer runs measure disabled integrations and replay SHA-256-pinned Phase 5 alongside the original references while artifacts are retained. phase5-delta.json pairs available resource measurements with historical asset and browser figures from PR 7. Missing pairs remain unverified.

## Phase 7 personal productivity

Run pnpm perf and PERF_EXTENDED=true pnpm perf. The personal_benchmark release fixture creates 10,000 events including 1,000 recurring series, 10,000 tasks including 5,000 simultaneous alarms, checks grouped recovery, searches and filters, computes leap-year recurrences, imports 1,000 events and records twelve 25 ms channel waits and 100,000 deadline calculations. Wait lag measures the scheduler primitive, excluding OS notification presentation. See reports/perf/personal.json. Correctness tests cover travel, spring gaps and fall transitions.

scripts/personal-perf.mjs measures 1,000 keyboard-accessible DND button toggles, 80 month changes, 20 widget cycles and GC heap recovery alongside a focus timer, live fixtures and a reminder. Reports include frame-sampled p95 to the changed DOM and synthetic service state in personal-web.json. Extended mode holds for 60 seconds and retains the native extended idle profiles. Desktop checks add SHA-256 pinned Phase 6 installers when available. See phase6-delta.json. Retain all previous references.

## Phase 8 studio

Preserve benchmarks/phase7.json and its SHA-256 checked installer pair from run 50488832090 alongside all earlier references. The Node budget runner reports the candidate delta without moving the original hard ceilings.

Vitest writes reports/perf/studio-web.json. It measures 1,000 validated four-step dispatches with empty action bodies, 1,000 alternating profile switches using preview service adapters, 1,000 install, enable, registry and removal cycles and 1,000 settings serialization, validation and merge cycles. These numbers exclude native IPC, rendering and disk persistence.

Build the [separate kit](MULTIMEDIA.md), set NOTCH_TEST_MEDIA to its absolute bin directory, then run pnpm perf. Use PERF_EXTENDED=true for the scheduled workload. For an isolated run use pnpm build followed by pnpm perf:studio. The optimized Rust benchmark generates two-second 1080p and 4K inputs, converts to 720p, checks cancellation and cleanup, converts 120 seconds of audio and runs 100 individual one-second conversions on hard-linked inputs. Extended runs use sparse padding to 1 GB and 3,600 seconds of generated PCM. studio.json records child CPU time and sampled RSS, parent RSS before and after, wall time, output bytes, kit size and an optional native H.264 attempt. A successful API request alone cannot establish physical GPU use.

studio-ui.json compares idle and concurrent Chromium switches during the real worker fixture with simulated media playback and timer adapters. It measures host contention during the workload including setup. The native matrix builds a pinned test kit separately after installer checks. See media-tests artifacts for build flags, codecs, protocols, logs and measurements. No media kit in the local environment means that workload is explicitly unverified.

## V2.0 supplementary instrumentation

The unchanged visible-window and CPU/RAM measurements are authoritative for comparison. Native readings now include per-role MB and Windows private commit where supplied. See [accounting caveats](READINESS.md). On disposable hosted candidate cold and warm probes only, NOTCH_PROFILE_STARTUP=1 emits fixed labels and numbers to the inherited stderr pipe. Only numeric fields are retained. No application data or network transport. Inspect the after.json samples in the performance artifact and Startup and Footprint job notices.

Main, builder, plugin build completion, setup, preferences, shell, database, services, navigation, load, bootstrap, first show and interactive marks are elapsed milliseconds from Rust main. Some stages overlap. Evaluation (bridge module), mount (first resize request) and frame (after two animation frames) use WebView navigation time. The parent measures process spawn to interactive acknowledgement separately. This indicates a mounted visible notch with handlers after a paint opportunity. It is a proxy for readiness, not measured input latency or a guarantee all lazy panels have loaded. Missing markers remain unverified. No stage value replaces the existing geometry timings. No controlled profile or budget was changed.
