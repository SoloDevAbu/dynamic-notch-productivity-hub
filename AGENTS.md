# Dynamic Notch development

- Phase 8 prepares 2.0.0-rc.1 for internal testing. Preserve the Phase 7 pair and studio workloads. Keep the media kit separate, use generated fixtures and enforce the declarative widget and workflow boundaries. Keep the twelve approved widgets in scope. Preserve the Phase 6 installer pair and personal stress tests. Only test disruptive actions with controlled adapters. Keep EventKit read-only and opt-in. Preserve Phase 5 comparisons and live activity stress tests. Keep new integrations opt-in, artwork local and sessions ephemeral. Preserve the Quick File Tools workloads and the Phase 4.1 references alongside the original regression checks. No new modules, tags, publishing, production signing or merge without owner approval. See docs/RELEASE_PROCESS.md. Preserve explicit consent and never log clipboard or note contents. Run system clipboard tests only on disposable desktops.
- Work from the isolated checkout. Only add worktrees when explicitly requested. Use Node 24, the pinned pnpm and stable Rust. See README.md for Cloud initialization.
- Use the browser target for visual work. Keep simulator imports behind the Vite desktop build boundary. Never fall back to simulated native services in a desktop build.
- Keep OS calls in Rust, React interactions in src/engine and settings defaults in src/settings/defaults.json, src/hub/defaults.json, src/hub/tools.json src/live/defaults.json, src/personal/defaults.json and src/utilities/defaults.json. Update validation on both sides. Require a migration for incompatible preference changes.
- Preserve offline operation and minimum permissions. Review direct and transitive licenses and update docs/THIRD_PARTY_LICENSES.md when adding dependencies.
- Run pnpm lint, pnpm build, pnpm test, pnpm test:rust, pnpm test:e2e, Cargo fmt and Clippy as documented in docs/TESTING.md. Inspect screenshots and the matching Actions SHA. Distinguish native smoke results from real hardware verification.
- Run node scripts/compliance.mjs, pnpm audit and cargo audit --file src-tauri/Cargo.lock for release changes. Review missing licenses and protect the manual signing environment. Installer automation is for disposable GitHub-hosted runners only.
- Preserve original data, reject links at managed boundaries and back up the full profile before migration testing. Keep backup restore transactional and additive.
- Keep generated test results, credentials and installers out of Git.

## Permanent performance requirements

These apply to every release, including Phases 5–8 and beyond. See [benchmarks](docs/BENCHMARKS.md) and [budgets](docs/PERFORMANCE_BUDGETS.md).

1. Preserve versioned performance budgets.
2. Run the permanent regression suite on each change.
3. Add benchmarks for each new feature to the shared suite.
4. Minimize idle CPU and memory, including helper processes.
5. Prefer event-driven work.
6. Load expensive functionality on demand.
7. Bound caches, queues and background concurrency.
8. Keep blocking work off UI and native main threads.
9. Prefer efficient, commercially compatible open-source libraries.
10. Check maintenance, licenses, transitive costs and measured performance.
11. Preserve offline operation and privacy.
12. Test synthetic scale before shipping data-heavy features.
13. Include performance changes, evidence and limitations in every PR.
14. Never disable checks, weaken budgets or replace references to pass CI.
15. Suspend inactive and disabled features while preserving required timers and explicitly enabled services.
