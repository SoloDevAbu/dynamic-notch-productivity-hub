# Local security review

The desktop build uses bundled assets, system fonts and local IPC. CSP restricts connections to self and Tauri IPC. The development WebSocket is a development exception. Neither window has a general filesystem, process, shell or HTTP plugin grant. Both can listen and unlisten for events. Application commands remain a trusted IPC boundary. Rust validates settings, geometry, shortcut choices, IDs and operations. Only the overlay may resize or request interactive focus.

Markdown rendering excludes active HTML and remote content. URL shortcuts accept HTTP(S) with a host and without credentials. Website opening is an explicit handoff to the OS. Native picks, discovery and drops provide local paths. The shell receives paths via OS handlers without constructing command lines. The app rejects obvious network paths and several script formats. Executables, bundles, shell links and default handlers can still run code. Never open untrusted entries. Mounted storage or system handlers can have their own network behavior.

## Data handling

- SQLite uses bound parameters, transactional migrations and secure_delete. Unix storage uses a private directory and 0600 database. Windows inherits per-user ACLs. Linked roots, linked database files and Unix hard links to the database are rejected. System path aliases above the validated directory are canonicalized before SQLite NOFOLLOW. This cannot defend against a malicious process already controlling the account or racing path replacement.
- Managed files are staged under UUIDs. Deletion is queued by database triggers, with a reference check and retry. Unrecognized directories remain for recovery. Retention still discards unpinned copies. Export refuses to overwrite. Backup excludes clipboard and launch targets and has bounded size and transactional validation.
- Clipboard capture needs opt-in. Pause or disable it for secrets. Sensitive format hints, application hints, exclusions, credential patterns and numeric codes reduce exposure. Source detection is fallible, particularly on macOS. Unknown sources are rejected when exclusions are set. The app does not intentionally log clipboard or note bodies. Use disk encryption. Database, working copies, WebView drafts and JSON backups are plaintext.
- Preview fixtures are separated by build mode. CI checks desktop assets for known fixture strings. Playwright checks requests and offline interactions. Linux WebKit smoke runs without networking. Full packet capture of clean, installed Windows and macOS builds including OS services is pending. Do not infer that WebView, antivirus or signing services are offline.

## Dependency findings

The candidate scans found zero pnpm or RustSec vulnerabilities. The locked Rust graph also raises unmaintained warnings for chrono (RUSTSEC-2026-0543), proc-macro-error (2024-0370), zbus_names (2026-0371), zvariant (2026-0370) and zvariant_derive (2026-0372). glib has an unsoundness warning (2024-0429). None appeared in the resolved Windows MSVC or Apple ARM target trees checked with cargo tree. Do not suppress them. Recheck GTK/Tauri/drag compatibility on upgrades. Avoid untrusted Linux test data. Keep lockfiles pinned and rerun both audit commands before distribution.

Review future changes with pnpm audit, cargo audit, Clippy, the license inventory and native smoke tests. For a reported issue, preserve a sanitized reproduction, suspend distribution of affected artifacts, assess both targets, fix with a regression test and reverify new hashes. Never attach private profiles to a public report.

## File transformations

Do not grant generic filesystem or command execution access. New files use exclusive publication and numbered conflicts. Extraction stages a fresh sibling directory, rejects suspicious names, links, duplicates, unsupported methods, encryption and inconsistent archive records, and checks actual streamed bytes against declared limits. ZIP and GZIP enforce a 250× expansion guard with a 1 MiB allowance. Very compressible valid archives can hit this guard. Keep output folders private and stable during processing. Filesystem race protection is incomplete if other writers replace path components. The native parsers run in the app process. This is not a malware scanner or a sandbox for hostile documents. Treat extracted files and embedded data as untrusted.

## Phase 7 personal productivity

Only native picker selections grant ICS file access. Exports use no-clobber publication. Unsupported active calendar components fail closed. No external event writes or general command capability. Apple Shortcut names must match the current system list and a saved action. They are passed as one argument. Validate that the selected workflow is trusted before running it. Treat calendar files, backup contents and meeting destinations as untrusted.

## Phase 8 studio

Only install trusted, reviewed kit binaries in administrator-controlled directories. The helper runs as the user and is not an OS sandbox. FFmpeg parsers handle untrusted inputs. Keep patched builds and work on trusted local media. File-only protocols, explicit formats, checked parameters, stream limits, timeouts and bounded probe output reduce exposure. No script or command interface is added. Review [workflows](WORKFLOWS.md) and [extension permissions](EXTENSIONS.md). The Markdown renderer accepts known tokens and creates inert React elements without HTML injection or URL attributes.
