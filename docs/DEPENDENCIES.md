# Dependency decisions

## Runtime

- React 19, Motion 12, Zustand 5 and Radix Switch 1 use MIT. Motion supplies interruptible springs and fades. Zustand keeps interaction state outside presentation. Radix provides accessible switch semantics. The local shadcn/ui button uses class-variance-authority, clsx and tailwind-merge. Lucide is ISC with Feather-derived notices. Tailwind 4 builds local styles.
- Tauri 2 and the official store, global-shortcut, single-instance and autostart plugins offer MIT or Apache-2.0. Rust calls the plugins directly. Serde and serde_json handle typed settings. objc2 and AppKit bindings cover screen and window APIs. windows-rs handles positioning, regions and foreground bounds. See the inventory for exact versions and license alternatives.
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
