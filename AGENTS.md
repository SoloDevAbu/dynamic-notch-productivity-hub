# Development instructions

- Keep this stage limited to environment setup and the placeholder until the owner approves feature work.
- Use the existing checkout. Cloud tasks are isolated. Create a worktree only on explicit request.
- In Cloud run `bash scripts/cloud-install.sh` on first setup and source `scripts/cloud-env.sh` in each shell. Use Node 24, pinned pnpm and stable Rust. Keep both lockfiles current.
- Preserve offline runtime behavior. Bundle all fonts, icons and code. Avoid external APIs, telemetry, CDNs and new network capabilities. Keep smoke automation behind the Rust smoke feature.
- Run `pnpm build`, `pnpm test`, `pnpm test:rust` and `pnpm test:e2e` from the root. Inspect screenshots under test-results. See README.md for native WebView checks and installer commands.
- Inspect the run matching the branch and SHA with `gh run list` and `gh run view RUN_ID --log-failed`. Report platform failures and unrun checks separately. Keep generated reports, builds and credentials out of Git.
