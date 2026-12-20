# Internal release procedure

## Prepare

1. Use a review branch and a clean checkout. Keep productName, identifier, Windows bundle options, icons, macOS bundleVersion and descriptions in src-tauri/tauri.conf.json. Obtain approved bundle.publisher and bundle.copyright before distribution. Review installer upgrade identity when adding the publisher. Keep the identifier stable. Review the matching description and metadata in Cargo.toml. Update the application version in package.json, Cargo.toml, the root package entry in Cargo.lock, tauri.conf.json, browser fixture and notices together. Increment the numeric Apple build version. Retain a prerelease suffix until approval for 2.0.0.
2. Update CHANGELOG.md. Verify the approved tray and menu-bar image, installer images, asset rights and acknowledgements. Resolve missing notices, provide corresponding MPL sources as required and review the privacy and EULA drafts. Require a clean device profile and a recoverable upgraded profile.
3. Follow [Testing](TESTING.md) with Node 24, pinned pnpm, stable Rust and platform SDKs. Run `pnpm audit`, `cargo audit --file src-tauri/Cargo.lock` with cargo-audit 0.23.0, and `node scripts/compliance.mjs`. Resolve new findings. Build tools and CI need network access to acquire their inputs.

## Unsigned verification

Desktop checks runs for PRs, main, scheduled endurance and manual dispatch. See [CI isolation and public artifact exposure](CI.md). The unsigned matrix uses a single job-local verified frontend. Manual signing always rebuilds independently without these caches. Build locally on the corresponding host with the following command.

```sh
pnpm tauri build --target x86_64-pc-windows-msvc --bundles nsis -- --locked
pnpm tauri build --target aarch64-apple-darwin --bundles app,dmg -- --locked
```

Look under src-tauri/target/TARGET/release/bundle. CI checks the installer in a disposable session. Update the previous run ID and expected schema in desktop.yml and scripts/verify-installer.mjs to a trusted, retained main build when changing baselines. The Phase 3 baseline is main 921f5b1, run 49733669910. Expired references block full validation. Preserve the original artifacts and follow the benchmark approval process before replacing any reference. Review annotations, XML, native logs, screenshots, security reports and checksums for the exact SHA. Collect artifacts with `gh run download RUN_ID --dir reports/ci`. GitHub retention and repository access apply. Keep credentials and personal data out of reports.

## Optional signing after approval

The sign workflow has no PR or tag trigger. Its first job calls the full extended desktop workflow at the exact dispatch SHA without passing signing secrets. Only after that succeeds may the environment-gated rebuild proceed. A reused main result is never release acceptance. Confirm the approved revision still matches the dispatch SHA before approval. Configure a **release-signing** GitHub environment with required independent reviewers, no self-approval and deployment branches restricted to protected main. Keep secrets exclusively in that environment. Restrict write access, review the full workflow, pinned actions and build inputs, and verify passing Desktop checks on the approved main SHA before manually dispatching. Never run signing on an untrusted branch.

- Windows requires environment secrets WINDOWS_PFX_BASE64 and WINDOWS_PFX_PASSWORD and the WINDOWS_TIMESTAMP_URL environment variable for an approved HTTPS RFC 3161 service. The workflow imports a temporary current-user signing certificate, sets Tauri SHA-256 and timestamp options, installs silently, and checks Authenticode, signatory thumbprint and timestamp on both installer and installed executable. Use an approved hardware or cloud signing provider instead if the issuing policy prohibits PFX export. That provider integration would need separate validation.
- Apple requires APPLE_CERTIFICATE (base64 Developer ID Application P12), APPLE_CERTIFICATE_PASSWORD, APPLE_SIGNING_IDENTITY, APPLE_TEAM_ID, APPLE_ID and APPLE_PASSWORD (app-specific). Use an authorized team account. The workflow creates an ephemeral keychain. Tauri signs under the hardened runtime and handles app notarization. Validate the app ticket with stapler and assess with spctl. Sign the final DMG, submit with notarytool, wait for acceptance, staple, validate and run Gatekeeper assessment. No broad custom entitlements are requested. Reinspect the mounted signed app and ticket before release.

The workflow only creates internal artifacts and SHA256SUMS. The signing path is untested without credentials. Re-run clean offline install, upgrade, restart and uninstall on signed packages including quarantine and publisher checks.

## Distribution gate

Obtain explicit final owner approval for the exact version, signed SHA-256 hashes, release notes, support terms and distribution channel. Archive logs, SBOM, notices, corresponding sources, signed installers, checksums and rollback packages. Verify hashes after transfer. Only then may an authorized release manager publish the approved files and checksums via the approved channel and record provenance. No workflow creates a release, tag, automatic update or payment flow. Withdraw faulty downloads, preserve evidence and follow [rollback](INSTALLATION.md) for affected profiles.
