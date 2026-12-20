# Dependency decisions

## Runtime

- React 19, Motion 12, Zustand 5 and Radix Switch 1 use MIT. Motion supplies interruptible springs and fades. Zustand keeps interaction state outside presentation. Radix provides accessible switch semantics. The local shadcn/ui button uses class-variance-authority, clsx and tailwind-merge. Lucide is ISC with Feather-derived notices. Tailwind 4 builds local styles.
- Tauri 2 and the official global-shortcut, single-instance and autostart plugins offer MIT or Apache-2.0. Rust calls the plugins directly. Serde and serde_json handle typed settings. objc2 and AppKit bindings cover screen and window APIs. windows-rs handles positioning, regions and foreground bounds. See the inventory for exact versions and license alternatives.
- Use the existing Tauri runtime and a single low-frequency fallback for topology checks. No direct Tokio dependency is needed. Local diagnostics display startup failures without persistent activity logs or a logging service.

## Alternatives

Keyboard-accessible move buttons avoid dnd-kit and conflicts with external file drags. Positioner and window-state cannot own physical safe areas or transient animation bounds. Restoring the last raw frame can strand a window after display changes. A replacement NSPanel would require additional window ownership and focus handling. The existing NSWindow supports the selected collection behavior. Logging plugins and tracing were deferred until service diagnostics justify retention and filtering.

## Review

Reviewed reference metadata and representative source or project documentation on 2026-12-14. NotchDrop's safe-area approach, qnotch's compact overview, openNook's extensible island and V-Notch's DPI-aware placement informed the design. No reference implementation was vendored.

- [NotchDrop](https://github.com/Lakr233/NotchDrop) — MIT
- [qnotch](https://github.com/Somafet/qnotch) — MIT
- [openNook](https://github.com/prodBirdy/openNook) — MIT
- [V-Notch](https://github.com/w0otdev/V-Notch) — Apache-2.0

Checked registry versions and peer constraints against React 19 and Tauri 2. Selected stable plugin releases over 3.x alphas. Verify updates with pnpm licenses list --json and cargo metadata --format-version 1 --locked --manifest-path src-tauri/Cargo.toml. Review target-specific binaries and OS components independently. The inventory includes MPL-2.0 CSS tooling, Unicode data, CC-BY-4.0 browser data and permissive alternatives. No GPL or AGPL dependency was selected. System WebViews and the Windows offline runtime have separate platform terms. Review distributable notices before public release.

The bundled landscape is an original generated image used as the preview wallpaper and sample thumbnail.

## Phase 2 review

Reviewed published crate and package metadata, release histories, licenses and APIs for the locked versions. NotchDrop, qnotch and openNook informed file transfer and compact interaction decisions. [arboard](https://github.com/1Password/arboard) offers MIT or Apache-2.0 for text and image support. No reference source was copied.

- clipboard-rs 0.3.6 (MIT) provides text, file lists, images and change watchers in one crate. It uses clipboard-win (Boost Software License 1.0) and AppKit. The existing windows and objc2 bindings supply source hints. BLAKE3 uses its Apache-2.0 option.
- Tauri dialog and opener, drag 2.1.1, image, uuid, base64 and tempfile offer MIT or Apache-2.0. Walkdir offers MIT and dunce offers Apache-2.0. Use Rust file operations with picker and drop authority. The dialog plugin depends on the filesystem plugin internally. No general WebView file permissions were added. Metadata refresh avoids permanent filesystem watchers. Extensions and decoder checks suffice without MIME guessing.
- Native drag currently brings GTK 0.18 into Cargo resolution. Tauri 2.13 uses GTK 0.19 which conflicts with the native link settings. The lockfile uses Tauri 2.12.7 with matching 2.12 CLI and JS API. Recheck GTK compatibility and upstream fixes before upgrading.
- rusqlite 0.44 (MIT) bundles public-domain SQLite and FTS5. Bound queries and indexed note search avoid another SQL bridge or fuzzy index. Standard library timestamps and Intl cover dates. Marked 18.4.2 (MIT, zero runtime dependencies) loads on demand. Only its lexer runs. The React renderer drops HTML and never resolves links or images. Native textarea editing avoids a rich text runtime.

## Phase 3 review

Checked the locked package manifests, license expressions, upstream releases, Rust compatibility and native APIs. The Phase 3 lock resolved 587 external Cargo packages across all targets. The r-efi releases offer MIT or Apache-2.0 as alternatives to LGPL. Use MIT. No GPL or AGPL license was selected. See the inventory for development-only tools and OS variants.

| Dependency | License choice | Use and compatibility |
| --- | --- | --- |
| [Fuse.js 7.5.0](https://github.com/krisk/Fuse) | Apache-2.0 | Local fuzzy ranking, lazy-loaded with the launcher |
| [sysinfo 0.40.5](https://github.com/GuillaumeGomez/sysinfo) | MIT | Selected system, disk, network, component and GPU features. Requires Rust 1.95 |
| [starship-battery 0.12.0](https://github.com/starship/rust-battery) | ISC | Maintained battery fork with Darwin and Windows adapters. Requires Rust 1.89 |
| [file_icon_provider 1.0.3](https://github.com/IohannRabeson/file_icon_provider) | MIT | Windows and macOS only. Shell image factory and NSWorkspace. Requires Rust 1.92 |
| [tauri-plugin-notification 2.8.1](https://github.com/tauri-apps/plugins-workspace) | MIT | Official Tauri 2 native notifications invoked from Rust |
| url 2.5.9 and libc 0.2.191 | MIT | Explicit URL parsing and Darwin clock access, already in the resolved graph |

Reused Tauri opener, dialog, global shortcuts, windows-rs, walkdir, rusqlite, Motion and Lucide. First-use discovery and explicit refresh avoid permanent filesystem watchers. Native monotonic clocks, SQLite local dates and numeric duration formatting cover the timer without adding direct chrono or date-fns dependencies. Small SVG traces plot bounded samples without a charting package. The included WAV is an original synthesized chime.

## Release audit

Removed tauri-plugin-store. The existing tempfile dependency now supports atomic preferences and no-overwrite exports. Rust release builds strip symbols and optimize for size. No new runtime library was added. Build-only GitHub actions are pinned to commits. Desktop builds run scripts/compliance.mjs against installed pnpm packages and locked all-target Cargo metadata. The browser wallpaper and simulation code stay outside desktop bundles. Existing application artwork still needs owner provenance confirmation.

The Linux inventory has 586 external crates and 289 installed JS entries. The automated allowlist rejects unknown license terms and selects MIT for the two dual-option r-efi releases with an LGPL alternative. No GPL or AGPL requirement was found. This check cannot establish compliance for embedded source, OS SDK terms or binary redistribution. The generated CycloneDX 1.5 inventory includes build dependencies and platform alternatives. It is broader than the distributed runtime.

The generated notices combine root license files and pinned upstream texts for 38 packages in scripts/upstream-licenses.json. Review reports/licenses.json on every target. Fourteen Linux inventory entries lacked a collected package license file, including file_icon_provider (MIT author and terms supplied in the manual notices), Servo selectors (MPL sources linked), r-efi, non-target support crates and build tools. Resolve distribution scope, verify source availability and preserve required copyright notices before shipping. Review Lucide/Feather, the synthesized sound, icon provenance, the Xcode/Apple SDK notice and Microsoft WebView2 redistribution terms.

cargo-audit 0.23.0, pnpm audit and Clippy cover advisories and static lint. cargo-deny was considered for source and license policy and cargo-about for crate notices. The current cross-ecosystem script handles the exact resolved expressions, supplemental notices and component report without another release tool. Reconsider a full SPDX solver before accepting additional complex expressions. See [security](SECURITY.md) for residual advisories and limits.

## Phase 4.1 evaluation

The lockfiles and package set are unchanged. The existing windows crate (MIT or Apache-2.0) exposes System Power and objc2 (MIT) accesses the public NSProcessInfo power policy on macOS 12+. Motion (MIT) loads domAnimation and m components. The paired desktop gzip entry decreased by about 11%. Fuse.js (Apache-2.0) keeps existing ranking. An index is constructed only on demand.

Existing 24/40 item pages cap DOM size. TanStack Virtual and react-window would add measurement and focus management to already short lists. Criterion is useful for microbenchmarks but the release fixture needs the real Db, cleanup triggers and IPC representations. Rust Instant, SQLite EXPLAIN, Node gzip, browser PerformanceObserver and Playwright CDP cover those needs without new packages. React Profiler can diagnose component commits separately from production measurements. Use cargo-bloat or flamegraphs for a traced binary regression and Instruments or WPR/WPA for native attribution. Those profilers were not installed as dependencies. Continue lockfile audits and the build-time SPDX and notice review, including unresolved upstream notices.

## Quick File Tools

The release lockfile adds MIT zip 9.9.0 with DEFLATE only, MIT lopdf 0.48.0 without defaults and BSD-2-Clause kamadak-exif 0.6.2. Reuse image 0.25.10 and flate2 1.1.11 under MIT or Apache-2.0, TIFF 0.11.3 under MIT, and libc 0.2.191 under MIT or Apache-2.0. See the lockfile inventory, upstream license supplements and generated notices. The C ABI on Apple and Linux enables exclusive directory rename. Windows uses native directory rename. No JS runtime packages were added.

Use the existing Lanczos3 filter and encoders to avoid a second resizer, PNG optimizer or native JPEG/WebP build. The existing SQLite, Tauri worker runtime, walkdir, notification, opener, drag and tempfile integrations suffice. The PDF library writes static image pages as well as manipulating documents. An additional renderer, AVIF encoder, TAR stack and parallel pool would add size, licensing or resource costs. No speed advantage over alternative codecs is claimed. Audit both locks on every update. Review upstream notices for packages whose archives omit license files, including the Dropbox allocator supplement pinned to its crate source revision.

## V1.2 review

The only new direct dependency is [notify 9.0.0](https://crates.io/crates/notify/9.0.0), CC0-1.0. This maintained release requires Rust 1.91 and provides native nonrecursive watches. New resolved packages are notify-types (MIT or Apache-2.0), inotify and inotify-sys (ISC), kqueue and kqueue-sys (MIT), objc2-core-services (Zlib, MIT or Apache-2.0) and xxhash-rust (Boost Software License 1.0). The lockfile and generated inventory include all targets. The existing objc2 upstream license supplement covers the new framework binding.

Reuse windows-rs 0.62 (MIT or Apache-2.0) with Media Control, collections, streams and WinRT features, objc2 and Apple scripting, starship-battery (ISC), image, BLAKE3, Zustand and Motion. No additional JS dependencies. Public power APIs and the existing battery sampler avoid a second IOKit loop. Folder events cover common browsers without coupling the app to a provider-specific transfer API.

Reviewed [mediaremote-adapter](https://github.com/ungive/mediaremote-adapter) (BSD-3-Clause), [qnotch](https://github.com/Somafet/qnotch) and [openNook](https://github.com/prodBirdy/openNook) (MIT) as active references. No code or assets imported. The private MediaRemote approach carries OS compatibility and distribution risk. The supported adapter uses the public per-player scripting surface.

## Phase 7 personal productivity

Jiff 1.1.1 and cc 1.14.0 were already locked. Jiff supplies civil times, IANA zone transitions and DST disambiguation under MIT. All platforms use the same jiff-tzdb 1.0.0 data under MIT. The build script uses the existing flate2 library under MIT or Apache-2.0 to compress the complete database. Only local TZif slices reach Jiff. cc is a build-only MIT or Apache-2.0 compiler driver for the small ARC EventKit adapter. No new npm packages or Cargo package versions. The existing windows-rs bindings add shutdown and Core Audio features. Native frameworks remain system-provided. The Objective-C boundary keeps EventKit authorization and observer lifetimes together. No separate objc2-event-kit graph is required.

Prefer Jiff to the existing transitive chrono with a maintenance advisory or a second chrono-tz database. Intl covers presentation. The limited VEVENT grammar rejects nested components and complex recurrence instead of pulling in full ical and rrule support. No scripting plugin, service, calendar framework or date-fns dependency. Run both audits and compliance on the exact locks. Inventory approval concerns license expressions. Missing license texts and platform distribution terms still need review.

## Phase 8 studio

The Marked 18.4.2 lexer replaces react-markdown and remark-gfm. It uses MIT with additional upstream attribution in THIRD_PARTY_LICENSES.md. The project targets Node 24 and pins its lockfile. No additional Rust crate or desktop runtime permission is needed. The separate FFmpeg n8.1.4 source build uses an LGPL configuration. It is outside the Cargo and pnpm audit scope. See [license and patent review](MULTIMEDIA.md). Build tools, optional encoders and platform runtimes require their own review. MSYS2 is used only on the Windows test runner.
