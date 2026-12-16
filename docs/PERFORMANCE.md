# Candidate performance observations

One paired Linux x64 Cloud comparison of the Phase 3 release executable and the first 1.0.0-rc.1 build (4bd1962). The later platform fixes change database path normalization, packaging and notices. The measurements below are for the stated builds. They do not establish battery life or target-platform performance.

| Measurement | Phase 3 | Candidate |
| --- | ---: | ---: |
| Release executable, bytes | 28,397,488 | 15,930,160 |
| Fresh profile to collapsed window | 1,663 ms | 1,138 ms |
| Reopen to collapsed window | 1,107 ms | 710 ms |
| Warm idle process count | 4 | 3 |
| Warm idle PSS | 303.5 MiB | 235.2 MiB |
| Warm idle CPU | 0.8% | 0.6% |
| Expanded monitor PSS | 380.4 MiB | 311.5 MiB |
| Expanded monitor CPU | 3.59% | 4.00% |

Settings now creates its WebView on demand. Symbols are stripped and Rust uses size optimization. The measured executable shrank 44%. Monitor CPU rose by 0.41 percentage points in this short sample. Repeat under sustained real workloads before attributing that change to a particular optimization. No long-duration leak, energy or physical display test has been completed.

## Reproduction

Run `source scripts/cloud-env.sh`, build with `pnpm tauri build --no-bundle -- --locked`, then run `bash scripts/measure.sh path/to/executable` once per build with compilation stopped. The script requires Linux /proc, xwininfo, Xvfb, Bubblewrap, D-Bus, WebKit and Python 3. Each run creates a private networkless desktop. It probes window size at roughly 20 ms intervals, waits four seconds and samples CPU ticks over ten seconds with end-of-window proportional set size for the app and WebKit. CPU is relative to one logical processor. The monitor uses default metrics, two-second sampling, pinned open. Fresh profile does not flush the OS cache. Window detection does not time the first usable paint.

## Component observations

- Vitest verbose output measured a mean 4.19 ms per synthetic Fuse search across 1,000 apps over 30 queries. Keyboard traversal now renders only the selected page of 24 entries.
- Linux debug SQLite measured 118.4 ms for 100 indexed 40-row queries over 1,000 notes. Five real sampler calls ranged from 1.03 to 9.86 ms. These are elapsed times, including scheduling.
- The Chromium small-panel run recorded 24 switches at 28.5–92.3 ms through two animation frames with reduced motion. See switch-performance.json in test results. This includes frame waits. Playwright also checks spring settlement, interruptions and collapse. Native dropped-frame counts remain unverified.
- CI reports installer and executable byte counts, synthetic clipboard capture time and system sampling durations. A single clipboard write is insufficient to characterize steady-state observer cost.

On both targets compare ten launches, idle and monitor CPU, working set including WebViews and ten minutes of synthetic clipboard changes versus recording paused. Profile expansion at 60/120 Hz. Record the device, scaling, power mode, OS, release SHA and median and p95 before setting budgets.
