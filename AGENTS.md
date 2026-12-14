# Dynamic Notch development

- Phase 1 covers the offline overlay, widget contracts and settings. Keep productivity features behind the owner's next phase approval. All widget content in this phase is illustrative.
- Work from the isolated checkout. Only add worktrees when explicitly requested. Use Node 24, the pinned pnpm and stable Rust. See README.md for Cloud initialization.
- Use the browser target for visual work. Keep simulator imports behind the Vite desktop build boundary. Never fall back to simulated native services in a desktop build.
- Keep OS calls in Rust, React interactions in src/engine and settings defaults in src/settings/defaults.json. Update validation on both sides. Require a migration for incompatible preference changes.
- Preserve offline operation and minimum permissions. Review direct and transitive licenses and update docs/THIRD_PARTY_LICENSES.md when adding dependencies.
- Run pnpm lint, pnpm build, pnpm test, pnpm test:rust, pnpm test:e2e, Cargo fmt and Clippy as documented in docs/TESTING.md. Inspect screenshots and the matching Actions SHA. Distinguish native smoke results from real hardware verification.
- Keep generated test results, credentials and installers out of Git.
