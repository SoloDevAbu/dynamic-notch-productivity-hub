# Dynamic Notch development

- Phase 4 prepares 1.0.0-rc.1 for internal testing. Only the six production widgets are in scope. No new modules, tags, publishing, production signing or merge without owner approval. See docs/RELEASE_PROCESS.md. Preserve explicit consent and never log clipboard or note contents. Run system clipboard tests only on disposable desktops.
- Work from the isolated checkout. Only add worktrees when explicitly requested. Use Node 24, the pinned pnpm and stable Rust. See README.md for Cloud initialization.
- Use the browser target for visual work. Keep simulator imports behind the Vite desktop build boundary. Never fall back to simulated native services in a desktop build.
- Keep OS calls in Rust, React interactions in src/engine and settings defaults in src/settings/defaults.json, src/hub/defaults.json and src/utilities/defaults.json. Update validation on both sides. Require a migration for incompatible preference changes.
- Preserve offline operation and minimum permissions. Review direct and transitive licenses and update docs/THIRD_PARTY_LICENSES.md when adding dependencies.
- Run pnpm lint, pnpm build, pnpm test, pnpm test:rust, pnpm test:e2e, Cargo fmt and Clippy as documented in docs/TESTING.md. Inspect screenshots and the matching Actions SHA. Distinguish native smoke results from real hardware verification.
- Run node scripts/compliance.mjs, pnpm audit and cargo audit --file src-tauri/Cargo.lock for release changes. Review missing licenses and protect the manual signing environment. Installer automation is for disposable GitHub-hosted runners only.
- Preserve original data, reject links at managed boundaries and back up the full profile before migration testing. Keep backup restore transactional and additive.
- Keep generated test results, credentials and installers out of Git.
