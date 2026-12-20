# Release performance policy

[Machine limits](../benchmarks/budgets.json) and [pinned reference](../benchmarks/baselines.json) apply to every PR. The first reference is the merged 1.0.0-rc.1 source and its release artifacts. Comparisons use the same browser and database fixtures on both builds. The original, versioned executable and installer byte counts are independent of artifact ZIP sizes. Missing native reference artifacts leave paired costs NOT VERIFIED. Never silently promote the latest result. Changing a reference requires owner review, a reproducible SHA, equivalent workloads, raw samples, a justification and explicit review of any regression. No controlled timing profile has been approved yet.

| Metric | Release target |
|---|---|
| CPU including helpers | Below 0.5% of one logical CPU over 60 seconds idle. Hidden as near zero as practical |
| Idle / normal active memory | Below 100 / 150 decimal MB where technically achievable |
| Cold / warm startup | Below 1,500 / 500 ms |
| Interaction / switch / representative search p95 | Below 50 / 100 / 50 ms |
| Frame delivery | Consistent 60 and 120 Hz where supported |
| Sustained unexplained growth, unnecessary idle rendering, background network requests | Zero |

## Decision rules

- Hard gates include release fixture correctness, index selection, the 24-row launcher bound, offline request checks, lifecycle counts, accumulated listener or node retention and desktop entry, aggregate gzip JS, executable and installer sizes. Each size has a cap of the reference plus 10%. No timing threshold is inferred from a smaller test dataset.
- Use nearest-rank p95 for interaction and search, median for typical costs and interval-weighted means for CPU. Assess sustained changes with paired observations in workload order. A one-sided exact sign test counts observations exceeding their reference by more than 10%. Flag p below 0.05 only when the median paired difference above that margin is positive in every third. Require six pairs. Autocorrelation, multiple comparisons and shared hardware make this a triage signal. Short startup runs report absolute targets without a significance claim.
- After warmup, rising listener counts over ten or node counts over 100 across all steady batches fail the structural gate. Monotone heap or native memory increases over 10% trigger investigation. These noise filters do not authorize leaks. Inspect retained objects and repeat on quiet hardware. A short flat trace cannot prove absence of leaks.
- On hosted hardware display target failures and sustained timing regressions without failing the job on noise. For a controlled machine add an owner-approved entry under approvedProfiles with platform, arch and per-metric reference arrays in samples. Use the raw observation format in scripts/native-perf.mjs and scripts/budgets.mjs. Run with PERF_PROFILE set to that key. Controlled timing misses, sustained regressions and flagged growth fail. Unknown or incompatible profiles are rejected. No runner acquires access to release secrets.
- Missing samples or unbudgeted descriptive metrics have status NOT VERIFIED. The separate regression column assesses change. Neither a successful CI job nor a browser result certifies native responsiveness, power usage or release readiness. See [methodology](BENCHMARKS.md).

## Phase 6 additions

Keep all existing thresholds. Synthetic live checks cap p95 synchronous event and queue cost at 50 ms each, post-disconnect retained heap growth below 8 MiB, 10,000-event filesystem and power batches below 500 ms each and a 1600² decode below two seconds. These are gross regression guards. Record frame delivery and UI latency separately. Real player command latency is not inferred from fixture timing.

## Phase 7 personal productivity

Keep prior gates. Additional hard checks require 1,000 action responses, 80 month changes, less than 8 MiB retained Chromium heap growth, search medians below 500 ms, the large range below two seconds and each grouped recovery and import batch below ten seconds. These gross bounds complement the original release latency targets. Hosted timing remains observational.

## Phase 8 studio

Retain all limits, baseline files and historical installer checks. Track kit size separately because it is never included in the installer. Keep studio execution counts, invalid input tests, media output validation and the existing concurrent switch target. Report sampled memory, throughput and encoder availability alongside platform details. There is no approved hardware-specific throughput baseline yet.
