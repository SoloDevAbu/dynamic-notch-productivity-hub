# Development efficiency and CI

Phase 8.1 audit of merged c417e00. Revisit after material infrastructure changes or measured regressions. Use the [map](ARCHITECTURE.md#start-here), [verification and checkpoints](TESTING.md), [performance policy](PERFORMANCE_BUDGETS.md) and [release process](RELEASE_PROCESS.md) in normal work.

## Phase 8.3 execution contract

Every PR revision runs the full Windows x64 and macOS ARM64 matrix, including documentation changes. Superseded PR runs cancel within their workflow/event/ref group. Both jobs keep the default GitHub checkout, independent builds, tests, installer checks, comparisons, media workloads and uploads. Linux runs actionlint, CI fixtures, frozen audits and compliance on **every** event. Audit, native and release failures block acceptance. No path filters or changes to branch rules. Keep the existing audit and matrix check names stable.

| Event | Native work |
| --- | --- |
| PR, including forks | Both jobs, no trusted writes |
| Push to main | Both jobs unless all equivalence conditions below hold |
| Sunday schedule | Full extended validation |
| Manual Desktop checks | Always fresh, extended by default |
| Protected signing dispatch on main | Fresh extended Desktop checks on the caller SHA, then independent protected builds |

### What permits reuse

1. On PRs a separate job checks out GitHub's synthetic merge SHA with two levels of history. It verifies HEAD and both ordered parents against the event. It runs no repository script. The GitHub jobs API records `Source <checkout SHA>` and the final job name `Evidence pr-<number>-<base SHA>-<Git tree>`. The tree covers file modes, paths and blobs. The Actions run head SHA alone usually identifies the PR tip. It cannot establish the tested tree.
2. Only the first attempt of a non-forced main push can reuse. The checked-out main commit must equal the push target, still be current, have the previous main as its first parent and correspond to exactly one newly merged same-repository PR targeting that base within two hours. A second parent must be the PR head. A single squash or rebased commit can qualify. Multiple rebased commits, additional commits, concurrent base changes, ambiguous merges and direct pushes fall back.
3. Only ordinary source, tests, examples, README, changelog and documentation paths are eligible. Check both sides of renames. Changes to workflows, scripts, lockfiles, shipped notices, manifests, build settings, benchmark inputs or unknown paths require full main execution. Independently compare the PR workflow blob and head tree to main. Require the actual synthetic checkout tree and base in the GitHub verdict to match. A stale head therefore falls back even if merging it would be harmless.
4. Require the active Desktop workflow ID and path, exact repository, PR event, head and branch, a unique first-attempt run started within 24 hours and completed before merge, successful source and verdict jobs, audit and both exact native targets. Validate mandatory steps including budgets, installer, upgrade, history, smoke, browser, Rust and media. Check nine distinct live nonempty GitHub artifacts, their origin, expiry and SHA-256 metadata. Recheck run status and main before allowing omission. Errors, rate limits, truncated responses, mixed attempts, missing evidence and unknown skips force fresh validation. Keep the job and step inventory in `scripts/validation.mjs` aligned with the workflow.
5. The final job always checks dependencies. Only `Evidence reuse-<run ID>` on a main push permits an intentionally skipped matrix. Never require dynamic job names as branch checks. Read-only routing uses GitHub metadata, never PR-provided logs, reports or binaries. Only main receives the lookup token in the decision script. No signing secrets are forwarded to validation. Keep signing credentials in the protected environment.

### Retrieval, rollback and follow-up

Read the Source job summary or run `node scripts/ci-summary.mjs MAIN_RUN_ID`. For reuse it rechecks availability and prints the original PR run, tested SHA, links, digests and expiration dates. Use `gh run download ORIGINAL_RUN_ID -p 'installer-*' --dir reports/ci` with repository read access and check the packaged SHA-256 sidecars. The API digest covers the archive. PR artifacts remain unsigned and bound to their original run. There is no new main installer, copy or retention extension. PR checks and media diagnostics request 21 days. Installer and performance archives retain the repository default. For private use verify artifact access and retention, token read permissions, hosted minutes and signing environment protections first.

Force fresh work via Actions → Desktop checks → Run workflow or `gh workflow run desktop.yml --ref main -f extended=true`. If routing is suspect, use manual validation immediately. Disable the merge decision step in a reviewed fix, leaving the default full path and final gate intact. Alternatively revert this infrastructure change by reviewed PR. Preserve fresh release validation and the mandatory historical checks. No app or database rollback is needed.

This workflow change itself requires a full main run. Verify cache writes there. On the first later eligible merge compare both trees, main audit, intended omission, original download links and final verdict. Check restore duration and Rust step timing on an exact-key hit. Missing or rotated runner images wait for the next required trusted full main run or schedule. Never build just to warm the cache. Frozen pnpm, locked Cargo, debug-only dependencies and same-job asset receipts stay separate from the release compiler and protected signing path.

### Measured baseline and projection

PRs #6–11 had matching final head and merge trees. The final PR attempts consumed 532.72 summed desktop minutes. Main consumed 466.53 including a cancelled 15-minute Mac job, or 451.53 excluding it. [PR #11](https://github.com/SoloDevAbu/dynamic-notch-productivity-hub/actions/runs/50621487840) used 107.73 and [main](https://github.com/SoloDevAbu/dynamic-notch-productivity-hub/actions/runs/50627696910) used 112.67. These are elapsed job sums, excluding Linux, queueing and earlier attempts. All seven changes through #12 touched protected inputs. None would qualify under this policy. The goal depends on the share of future ordinary changes.

| Metric | Measured before | Projection per eligible merge |
| --- | ---: | ---: |
| Full PR #12 | 108.83 desktop + 0.50 audit min | Same coverage plus two small Linux jobs |
| Full main #11 | 112.67 desktop min | Zero desktop, fresh Linux audit and routing |
| Main Windows / Mac #11 | 61.13 / 51.53 min | 0 / 0 min |
| Duplicate frontend builds, Rust pipelines, packaging, benchmark suites on main | 4 frontend builds, 2 native pipelines, 2 installers, 2 suites | 0 of each |
| #12 PR installer loop, Windows / Mac | 1648 / 1466 s | Same fresh PR workloads, zero duplicate seconds |
| #11 trusted dependency cache save | Windows 720 MB in 29 s, Mac 547 MB in 18 s | Exact keys only, no save during reuse |
| #12 full artifact bytes | 409,267,620 including 199,516 audit | Only a new audit archive on equivalent main |

At 10 merges per month and 6–8 eligible, about 650–900 desktop minutes and 2.45–3.27 GB of duplicate uploads could be avoided. This is roughly 30–40% of paired desktop execution before Linux overhead, excluding retries, endurance and releases. At the historical eligibility rate the projected savings are zero. Measure actual results after rollout. No billing savings or cache speedup is assumed.

Each #12 native job downloaded six different historical installers once, taking 39 s on Windows and 10 s on Mac in total. Fresh serial measurements dominate. Avoid additional cache transfers, overlapping workloads or reusing timings. The new verifier streams SHA-256, derives the expected executable hash once, verifies one candidate DMG internally and rechecks its digest before remounting. It records clean, Phase 3 upgrade, Phase 4, 4.1, 5, 6, 7 and candidate seconds separately in `reports/perf/installer-stages.json`. Earlier runs did not expose individual stage times. [Main after #10](https://github.com/SoloDevAbu/dynamic-notch-productivity-hub/actions/runs/50620273920) exited on the first Windows Phase 3 launch before database seeding. Cause unknown. Isolate preferences as well as data and report stage, exit code, signal and database presence without retrying. Missing references now fail the job. Maintain their pinned runs and digests before expiration under the existing owner review policy.

## Phase 8.1 evidence and priorities

The snapshot on 2026-12-20 contained 47 Actions runs since December 14. Of 25 PR runs, 11 succeeded, 9 were cancelled and 5 failed. Seven early branch heads had both push and PR events. Current push coverage is already main-only. The two other repeated heads had deliberate schedule or dispatch runs. An event pair alone does not establish identical checkout trees or workloads. The main branch API reported no protection or active rules. Keep existing job names and avoid required-check path filters regardless.

[Phase 8 PR run](https://github.com/SoloDevAbu/dynamic-notch-productivity-hub/actions/runs/50591498410) gives the following elapsed seconds. Step boundaries include setup and wrappers. They do not separate Rust compilation from tests or packaging.

| Measured job or step | Windows | Mac |
| --- | ---: | ---: |
| Job | 3732 | 3014 |
| Frozen install / browser install | 5 / 20 | 5 / 9 |
| Browser compilation / React tests | 11 / 6 | 6 / 6 |
| Playwright / browser benchmarks | 87 / 53 | 175 / 96 |
| Rust tests / Clippy / smoke build and run | 242 / 89 / 66 | 155 / 56 / 93 |
| Release installer build / optimized DB | 587 / 116 | 335 / 118 |
| Reference replay / install and native measurement loop | 309 / 1667 | 252 / 1456 |
| Media kit and workload, excluding MSYS setup | 296 | 205 |

Linux audit took 25 seconds. Jobs overlap. Runner seconds, task wall time, command elapsed time, artifact bytes and model allowance are independent quantities. The managed setup calls scripts/cloud-install.sh. One warm invocation went from 1.106 to 0.828 seconds with pnpm reporting 621 and 493 ms respectively. These are two observations on existing stores. Cold provisioning time, account usage, model token attribution and the cause of the reported allowance depletion are unavailable. No savings rate is inferred. Repeated broad reads, raw logs, re-planning and fine-grained polling are avoidable context costs observed during earlier work. Run a focused check once, keep its evidence and use a single CI summary at the next decision point.

The only tracked instruction file shrank from 3,549 to 2,260 UTF-8 bytes. No nested AGENTS files were present. The permanent list remains in README. Documentation is linked on demand. This measures repository text only. Environment instructions and model input accounting are separate.

1. **High confidence, low risk.** Reuse one production browser build locally across browser tests and fresh performance fixtures. The combined command also runs the studio Vitest benchmark once. Keep the separate desktop build. One native matrix job now type-checks its candidate once and runs compliance and desktop Vite once. Both unsigned Tauri builds verify a fresh receipt covering the checkout, run attempt, tool runtime, tracked inputs, assets and notices. No cross-job bundle reuse. Ordinary Tauri and signing hooks remain self-contained.
   Tauri requests rebuilds when notices/ changes. Compliance still creates the complete inventory and compares generated license bytes on every invocation. A local optimized database test preparation immediately after desktop asset generation took 51.34 seconds when identical notices were rewritten. Repeating this pair with the write guard took 0.16 seconds for the Cargo preparation step and the fixture still ran. This is a warm local observation only.
2. **Potential benefit, measure on main.** Restore exact-key Cargo downloads and dependency objects under debug only. Save after successful smoke on trusted full main pushes and schedules. Exclude first-party crates, incremental state, tool binaries, Git credentials, release targets, signing inputs and synthetic data. Cache paths use individual child matches so the exclusions apply. The key includes OS, architecture, image, compiler and target, debug feature family, relevant flags, Cargo manifests, lock, configuration and workflow. Cargo still validates fingerprints. Smoke and normal binaries remain separate. There are no Git crates in this lockfile. Do not cache the unfiltered developer target tree, which exceeded 15 GiB here.
3. **Measured duplication.** Keep screenshots, traces, native logs, XML and raw performance evidence. Stop uploading the intermediate tool preview and duplicate performance tree in checks. Keep studio-web.json in performance. Dedicated media reports contain later media results. Only ordinary PR checks and media diagnostics request 21 days. Installer, upgrade, comparison, performance, audit, main, scheduled, manual and signing retention stay at project defaults. No historical artifacts were deleted.
4. **Retained intentionally.** The largest step exercises every retained installer with fresh samples. Preserve the pinned Phase 4 checkout, instrumented reference compilation using the existing target directory, hash-checked historical pairs and upgrade fixture. Reusing results, cross-OS binaries or downloaded installer caches risks invalidating comparisons or hiding expiry. Regenerate synthetic data. Avoid FFmpeg binary caches until redistribution rights are cleared. The 4–5 second pnpm install, 9–20 second browser install and short checks do not yet justify more cache transfers. Keep native filesystem, browser, type, lint and unit coverage on both platforms. Phase 8 found a case-insensitive import collision on both. Keep portable lockfile audits and workflow validation on Linux.

## Operating rules

- PR, main push, Sunday endurance and manual events retain event/ref concurrency. A newer run supersedes the same group. Manual dispatch defaults to extended. Production signing is a separate manual main-only environment. No release credentials in development. There is no paid runner or visibility change. Run full checks even for documentation. License Markdown is a shipped input and permanent regression requirements apply on every change.
- Public PRs are untrusted. GitHub scopes PR caches to their merge refs. The workflow only saves the new cache on a full main push or main schedule and never consumes PR outputs in signing. Do not use pull_request_target. Review cache paths and sizes whenever toolchains change. Before the change the API showed one 89,034,894-byte MSYS2 package cache. A cold PR cannot measure a future main hit. Compare restore, save and Rust step durations across equivalent runs after main seeds it. Remove the cache steps if net time or churn is unfavorable. Never seed from untrusted artifacts.
- Use `node scripts/ci-summary.mjs RUN_ID` and inspect warnings in the matching job annotations. Compare identical event types, revisions, feature sets and runner images. Review failures before retrying. For rollback revert this infrastructure PR in a new reviewed branch. To isolate frontend reuse, restore both default Tauri invocations together. To isolate caching remove the identify, restore and save steps together. No app, database, reference or billing migration is needed.

## Managed Cloud configuration

The inspected install configuration already runs the following. No remote configuration edit is required. If a separate maintenance hook becomes available use this same idempotent setup on image or dependency changes. No separate maintenance or persistent cache control was verified here.

```bash
set -e
cd /workspace/dynamic-notch-productivity-hub
bash scripts/cloud-install.sh
```

For a resumed task source scripts/cloud-env.sh and run bash scripts/cloud-health.sh. This checks presence, versions and offline Cargo metadata, without certifying dependency integrity. Run setup when missing or changed. The pinned package manager validates the frozen lock and prefers its local content store. Cargo fetch remains locked. Reuse the matching Chromium or Playwright revision, Linux native prerequisites and existing trusted incremental builds. The image must provide Debian x64, Node 24 and a compatible pnpm bootstrap. Recreate these stores on a new machine. Do not copy targets between platforms or toolchains. No automatic dev server or release build at initialization.

## Public now and private later

Standard hosted runners remain automated for public development. Treat even unsigned artifacts as externally accessible to signed-in users with repository read access. Short retention is not confidentiality. Keep out secrets, private fixtures, proprietary material and uncleared codec packages. Review public distribution rights before uploading any sensitive candidate. A later visibility change cannot recall downloads.

Consult [official billing rules](https://docs.github.com/en/billing/concepts/product-billing/github-actions), [runner pricing](https://docs.github.com/en/billing/reference/actions-runner-pricing) and [budgets](https://docs.github.com/en/billing/how-tos/set-up-budgets). The account plan and remaining shared usage were unavailable. Use current rates from the live SKU table. GitHub rounds each job up to a whole minute. A full PR or unsigned RC like the measured run represents 63 Windows, 51 Mac and 1 Linux minutes. Multiply each by its current private rate, sum, then deduct only the remaining applicable account compute allowance after other products and repositories. A rerun consumes its actual job time. Parallelism does not reduce summed minutes.

Storage accrues hourly in binary GB. Artifact and Packages usage share an allowance. Cache storage has a separate repository allowance. At inventory time 199 artifacts totaled 11,314,220,384 bytes. The example run generated 410,320,220 bytes, including 101,527,526 bytes of checks and media diagnostics. For steady-state estimates use runs per month × bytes per class × retention days / 30 / 2^30. Multiply average GiB by billing-period hours for GiB-hours. Estimate caches from distinct live keys × measured compressed bytes × actual residence hours. See the Phase 8.3 baseline above for initial save observations.

Original Phase 8.1 illustrative 30-day scenarios assume P full PR runs, P main runs and one ordinary manual candidate. These are planning inputs, not observed monthly activity. Storage assumes the observed 90-day reference retention for all classes except new PR diagnostic retention and holds bytes constant. Replace with actual policies and outputs. Figures exclude scheduled endurance, partial jobs, retries and signing. Add each separately using its own job timings, artifacts and frequency, including four or five Sundays per calendar month.

| P | Standard runs | Windows / Mac / Linux minutes | Prior → revised average artifact GiB |
| ---: | ---: | ---: | ---: |
| 4 | 9 | 567 / 459 / 9 | 10.32 → 9.45 |
| 12 | 25 | 1575 / 1275 / 25 | 28.66 → 26.05 |
| 30 | 61 | 3843 / 3111 / 61 | 69.93 → 63.41 |

Before a future private transition, review live usage reports by SKU, shared allowances, cache churn, access to old installer references and the signing environment. Configure included-usage alerts and owner-approved Actions spending limits with stop-at-budget where supported. Ensure exhausted budgets cannot silently pass required checks. Any private mode or scheduling change requires explicit review. Keep ordinary PR and native verification automatic.
