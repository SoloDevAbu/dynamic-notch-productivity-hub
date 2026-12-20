# Phase 4.1 performance audit

The reference is merged Phase 4 at ca24b70. [Workloads](BENCHMARKS.md), [decision rules](PERFORMANCE_BUDGETS.md) and the [architecture](ARCHITECTURE.md) are permanent requirements. Negative changes are savings. Raw readings are kept out of source control.

## Windows x64 and macOS Apple Silicon

Desktop checks generates a separate before/after table for each OS in the job summary and in comparison.md and comparison.json in each performance artifact. Use the PR's matching SHA. Check the reference installer digest and the hardware in before.json and after.json. The fixed reference is 12,877,312 bytes for the Windows executable and 302,922,177 for NSIS including offline WebView2. The arm64 executable was 13,509,168 bytes and the DMG was 5,091,972. A missing measurement is NOT VERIFIED. Physical battery impact, first interactive paint, native input-to-presentation, display scaling and sustained 60/120 Hz delivery require hardware validation.

## Supporting Cloud measurements

Debian 13 x64, Xeon Platinum 8573C, five visible logical CPUs with four CPU quota, 32 GiB cgroup memory, Xvfb and software WebKitGTK. Release binaries under a private PID and network namespace. Final app code at 9325f01 with the initial fixture path, no claim of statistical significance. Warm idle includes 60 seconds of CPU time after settling. Memory is the median PSS in MiB across the application and WebKit processes. Compare decimal MB for targets. Active means pinned System Monitor at default cadence. Startup is time to expected window geometry on a fresh and then reused profile.

| Linux release | Before | After | Change | Target | Status |
|---|---:|---:|---:|---:|---|
| Idle CPU | 0.183% | 0.216% | +0.033 pp | <0.5% | PASS |
| Hidden CPU | 0.133% | 0.183% | +0.050 pp | near zero | NOT VERIFIED |
| Active CPU | 1.532% | 1.997% | +0.465 pp | observe | NOT VERIFIED |
| Idle memory | 237.2 | 233.1 | −4.1 MiB | <100 MB | FAIL |
| Active memory | 318.4 | 314.4 | −4.0 MiB | <150 MB | FAIL |
| Cold profile | 1,672 ms | 797 ms | −875 ms | <1,500 ms | PASS |
| Warm profile | 737 ms | 554 ms | −183 ms | <500 ms | FAIL |
| Executable | 15,929,136 B | 15,922,096 B | −7,040 B | ≤10% growth | PASS |

Idle main-process PSS decreased from 81.5 to 79.0 MiB. Helpers alone accounted for about 154 MiB afterward. Their cost dominates this software display, and destroying the overlay would lose the live input surface. Idle PSS stayed within 0.1 MiB across six samples, active PSS rose 4.8 MiB as charts filled. Check longer plateaus. The idle and hidden increases represent about 20 and 30 ms extra CPU time across a minute. Monitor CPU varied from 1.499% in the first implementation run to 1.997% here. Investigate on quiet hardware before attributing either to code. The native topology fallback still wakes every three seconds and the WebView has its own scheduling.

A populated profile with 80,000 synthetic records used 233.0 MiB PSS idle versus 233.1 MiB empty. It averaged 0.266% CPU over 60.08 seconds with three processes. Storing more data caused no visible idle memory increase in this pair. The subsequent fixture-only fix supplies a volume-qualified temporary path on Windows. It leaves runtime code unchanged.

## Components

Chromium 156 on the optimized browser target with the same precise foreground selector on the reference and candidate. Rust uses release optimization. Timing is milliseconds. Browser p95 includes frame waits. See the matching CI run for independent native and Chromium observations.

| Workload | Before | After | Change | Target | Status |
|---|---:|---:|---:|---|---|
| Desktop JS entry gzip | 123,833 B | 110,531 B | −10.7% | ≤10% growth | PASS |
| All desktop JS gzip | 238,617 B | 225,556 B | −5.5% | ≤10% growth | PASS |
| Chromium frame p95 | 16.8 | 16.7 | −0.1 | 60 Hz proxy | PASS |
| Pin response p95 | 18.0 | 16.8 | −1.2 | <50 | PASS |
| Widget switch p95 | 166.5 | 17.7 | −148.8 | <100 | PASS |
| Launcher search p95 | 26.0 | 34.5 | +8.5 | <50 | PASS |
| Clipboard search p95 | 17.43 | 11.40 | −6.03 | <50 | PASS |
| Clipboard page median | 61.75 | 0.191 | −99.7% | ≤10% growth | PASS |
| Shelf page median | 11.49 | 0.182 | −98.4% | ≤10% growth | PASS |
| Notes page median | 8.56 | 0.170 | −98.0% | ≤10% growth | PASS |
| Repeated shelf preview median | 99.98 | 0.0016 | cache hit | ≤10% growth | PASS |

The biggest win was removing per-row window totals and full preview sorts. SQLite now scans clip_age, shelf_age and notes_recent for common pages with a small final tie sort. An intermediate filtered implementation scanned text twice and took 20.7 ms. Materializing matching IDs once restored a 9.8 ms median. Initial thumbnail decoding remains expensive. Payloads are bounded, offscreen requests are cancelled and full-size previews bypass the cache. Hash and catalog costs remain worth watching. No runtime package was added or removed.

Checking the requested widget at the front of the stack exposed six delayed switches in 36 on the reference. Limiting overlapping layers to two removed those stalls. The revised search uses one normalized field per entry. Deferring search work trades some individual query latency for better burst responsiveness. The maximum observed long task fell from 2,083 to 75 ms for 100 synchronous edits. Track isolated search tails separately. The final trace showed no missed slots in 384 intervals, but earlier trials dropped frames. Idle requested zero frames in three half-second windows and had no running animations. Neither result verifies compositor delivery on native displays.

Across the last five steady endurance snapshots covering 1,000 cycles, listeners and DOM nodes stayed at 257 and 666, while post-GC JS heap rose 402 kB. No confirmed unbounded leak was isolated. The implementation removes specific retention risks in wake queues, stale image requests and cached inactive launchers. Multi-hour memory stability remains NOT VERIFIED.

Follow up on first-launch scans, remaining rapid-input work, native compositor overhead, clipboard image acquisition before decoding limits and long-session energy use. Treat the performance suite as a release gate for new work. Owner acceptance of outstanding hardware findings is required before advancing.

## Phase 5 measurements

The desktop workflow retains the Phase 4 replay and all existing gates. It adds a hash-checked Phase 4.1 installer pair where still retained. Phase 4.1 shipped no transformation engine. For these new workloads, tools.json and tools-ui.json establish initial observations. phase41-delta.json records pairs of prior and current measurements. Browser and size comparisons use the historical run in benchmarks/phase41.json. Native resource pairs use the same runner. Missing fixtures stay unverified. Hosted timing is observational. Do not infer product readiness from a green CI status alone.

## Phase 6

The permanent workload includes live-web.json, live.json and phase5-delta.json. See [methodology](BENCHMARKS.md). Default installations start with no media or file watcher worker. The existing monitor blocks until needed. Decoder input is capped at 4 MiB and 4096 pixels per edge with a 48 MiB allocation limit, eight cached 144-pixel thumbnails and lazy image IPC. Active transfers keep a bounded set with a three-second housekeeping wake and 15-minute inactivity timeout. Browser timings represent synthetic state delivery. Use the exact candidate run for measured platform results.

## Phase 7 personal productivity

Calendar and task panels load on demand. The worker remains blocked without deadlines and watches only the nearest deadline with a bounded resume check. A read-only EventKit adapter queries only requested ranges. The permanent workload stores personal.json, personal-web.json and phase6-delta.json. Use paired installer observations from the matching CI run and inspect the full family, including WebView helpers. See BENCHMARKS.md for units and limitations.

## Phase 8 studio

Media processes exist only for a requested probe or operation. Single-thread mode reduces codec and filter threads. The regular setting allows two per codec. The decoder gate, queue pressure and streaming writes limit contention. See [studio measurements](BENCHMARKS.md) for workload scope. Count the optional kit separately. Markdown now uses a lazy lexer and a small React renderer to keep the entire desktop JavaScript payload within budget.
