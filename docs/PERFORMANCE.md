# Phase 4.1 performance audit

The reference is merged Phase 4 at ca24b70. [Workloads](BENCHMARKS.md), [decision rules](PERFORMANCE_BUDGETS.md) and the [architecture](ARCHITECTURE.md) are permanent requirements. Negative changes are savings. Raw readings are kept out of source control.

## Windows x64 and macOS Apple Silicon

Desktop checks generates a separate before/after table for each OS in the job summary and in comparison.md and comparison.json in each performance artifact. Use the PR's matching SHA. Check the reference installer digest and the hardware in before.json and after.json. The fixed reference is 12,877,312 bytes for the Windows executable and 302,922,177 for NSIS including offline WebView2. The arm64 executable was 13,509,168 bytes and the DMG was 5,091,972. A missing measurement is NOT VERIFIED. Physical battery impact, first interactive paint, native input-to-presentation, display scaling and sustained 60/120 Hz delivery require hardware validation.

## Supporting Cloud measurements

Debian 13 x64, Xeon Platinum 8573C, five visible logical CPUs with four CPU quota, 32 GiB cgroup memory, Xvfb and software WebKitGTK. Release binaries under a private PID and network namespace. One pair, no claim of statistical significance. Warm idle includes 60 seconds of CPU time after settling. Memory is the median PSS in MiB across the application and WebKit processes. Compare decimal MB for targets. Active means pinned System Monitor at default cadence. Startup is time to expected window geometry on a fresh and then reused profile.

| Linux release | Before | After | Change | Target | Status |
|---|---:|---:|---:|---:|---|
| Idle CPU | 0.183% | 0.233% | +0.050 pp | <0.5% | PASS |
| Hidden CPU | 0.133% | 0.250% | +0.117 pp | near zero | NOT VERIFIED |
| Active CPU | 1.532% | 1.499% | −0.033 pp | observe | NOT VERIFIED |
| Idle memory | 237.2 | 233.1 | −4.1 MiB | <100 MB | FAIL |
| Active memory | 318.4 | 313.0 | −5.4 MiB | <150 MB | FAIL |
| Cold profile | 1,672 ms | 977 ms | −695 ms | <1,500 ms | PASS |
| Warm profile | 737 ms | 623 ms | −114 ms | <500 ms | FAIL |
| Executable | 15,929,136 B | 15,921,968 B | −7,168 B | ≤10% growth | PASS |

Idle main-process PSS decreased from 81.5 to 79.1 MiB. Helpers alone accounted for about 154 MiB afterward. Their cost dominates this software display, and destroying the overlay would lose the live input surface. Idle PSS stayed within 0.1 MiB across six samples, active PSS rose 6.8 MiB as charts filled. Check longer plateaus. The CPU increases represent about 30 and 70 ms extra CPU time across a minute. Investigate on quiet hardware before attributing either to code. The native topology fallback still wakes every three seconds and the WebView has its own scheduling.

## Components

First local implementation pair, Chromium 156 on the optimized browser target and release Rust. Timing is milliseconds. Browser p95 includes frame waits. Concurrent checks can disturb browser cadence. See CI for repeated same-host paired samples with exact widget selectors.

| Workload | Before | After | Change | Target | Status |
|---|---:|---:|---:|---|---|
| Desktop JS entry gzip | 123,833 B | 110,368 B | −10.9% | ≤10% growth | PASS |
| All desktop JS gzip | 238,617 B | 225,385 B | −5.5% | ≤10% growth | PASS |
| Chromium frame p95 | 16.7 | 16.8 | +0.1 | consistent 60 Hz | FAIL |
| Pin response p95 | 17.0 | 16.8 | −0.2 | <50 | PASS |
| Widget switch p95 | 20.2 | 19.8 | −0.4 | <100 | PASS |
| Launcher search p95 | 34.9 | 33.3 | −1.6 | <50 | PASS |
| Clipboard search p95 | 17.43 | 10.18 | −7.25 | <50 | PASS |
| Clipboard page median | 61.75 | 0.214 | −99.7% | ≤10% growth | PASS |
| Shelf page median | 11.49 | 0.186 | −98.4% | ≤10% growth | PASS |
| Notes page median | 8.56 | 0.168 | −98.0% | ≤10% growth | PASS |
| Repeated shelf preview median | 99.98 | 0.0016 | cache hit | ≤10% growth | PASS |

The biggest win was removing per-row window totals and full preview sorts. SQLite now scans clip_age, shelf_age and notes_recent for common pages with a small final tie sort. An intermediate filtered implementation scanned text twice and took 20.7 ms. Materializing matching IDs once restored a 9.8 ms median. Initial thumbnail decoding remains expensive. Payloads are bounded, offscreen requests are cancelled and full-size previews bypass the cache. Hash and catalog costs remain worth watching. No runtime package was added or removed.

Deferred search reduced the maximum observed long task from 1,772 to 139 ms for 100 synchronous edits. There were three estimated missed slots in 382 frame intervals versus zero in 384 earlier. That calls for high-refresh hardware traces. Across the final five steady endurance snapshots after 1,000 cycles, listeners and DOM nodes stayed at 257 and 666, while post-GC JS heap rose 373 kB. No confirmed unbounded leak was isolated. The implementation removes specific retention risks in wake queues, stale image requests and cached inactive launchers. Multi-hour memory stability remains NOT VERIFIED.

Follow up on first-launch scans, remaining rapid-input work, native compositor overhead, clipboard image acquisition before decoding limits and long-session energy use. Treat the performance suite as a release gate for new work. Owner acceptance of outstanding hardware findings is required before advancing.
