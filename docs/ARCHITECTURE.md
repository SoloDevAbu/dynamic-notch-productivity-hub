# Architecture

## Start here

Trace a change left to right. Frontend paths are under src, native paths under src-tauri/src. Browser specs live in tests and unit cases sit beside implementations.

| Surface | React and defaults | IPC and native owner | First tests |
| --- | --- | --- | --- |
| Window and activity lifecycle | main.tsx → App.tsx → Notch.tsx, engine/state, bridge, animation, activities | main.rs commands, geometry.rs, shell.rs and platform.rs | App.test, setup and release |
| Navigation and preferences | widgets/Panel and registry, settings/Settings, model, defaults.json and ranges.json | bootstrap, update and transfer_settings → config.rs, shell shortcuts | setup, advanced |
| Shelf, clipboard, notes | widgets, hub/api, hub/defaults.json | productivity → hub/mod.rs, files, clipboard, db and backup | hub.test, productivity |
| Launcher, timer, monitor | utilities/api and utilities/defaults.json | utility → hub/utilities, launcher, timer, monitor | utilities |
| Files and multimedia | widgets/FileTools, hub/fileTools, hub/tools.json | file_tools → hub/tools queue, process and media | fileTools.test, tools and studio |
| Playback, downloads and alerts | live/api and live/defaults.json | live_action → hub/live adapters and workers | live |
| Planner and actions | personal/api, run and personal/defaults.json | personal → hub/personal and platform adapters | personal |
| Workflows, profiles, appearance, extensions and transfer | studio/model, runner, profiles, Look, packages, portable | existing action and file IPC, config.rs and shell.rs | studio.test, bench.test and advanced |

Review hub/db.rs and module migrations for SQLite changes. Check permission boundaries in src-tauri/capabilities, config, managed paths and launcher targets. Trace background subscriptions through App and the relevant API cleanup. Vite desktop mode excludes src/preview. Follow package.json through scripts, .github/workflows/desktop.yml and src-tauri/tauri.conf.json for packaging. See [testing](TESTING.md), [measurement entry points](BENCHMARKS.md) and [protected signing](RELEASE_PROCESS.md).

## Windows and state

Tauri creates a hidden transparent main window. Settings is created on demand on a blocking worker with serialized creation to avoid duplicate WebViews and synchronous WebView2 callbacks. The main view becomes visible after the first measured frame. Closing preferences releases its WebView. A second launch opens or raises Settings. The AppKit adapter uses the regular Tauri NSWindow so the WebView, IPC and lifetime remain managed by Tauri.

src/engine/bridge.ts subscribes before fetching the initial Rust snapshot. Rust validates preference patches, applies OS changes, writes and syncs a private temporary file then atomically replaces preferences.json and publishes updates to both views. Integration failures return errors and attempt to roll back OS changes. During a slider drag the bridge coalesces pending fields. Shared defaults and ranges feed both validators. Settings version 0 migrates collapsedWidth to width. Version 2 removes demo IDs while retaining real widget order and preferences. Unreadable files are moved to a unique .saved sibling before using defaults with a local diagnostic. A subsequent successful save writes a validated document.

Only event listening and unlistening are granted to the two local windows. Native integrations run behind Rust commands. The overlay alone can request geometry and focus changes. Desktop mode excludes the preview module. No file system, shell or HTTP plugin is exposed to JavaScript.

## Interaction

The Zustand store separates destination mode from animation phase. The base is idle or compact. Hover starts a cancellable timer. Click, shortcut and tray can request immediate expansion. Leaving schedules a delayed return unless pinned or locked. Explicit dismissal takes precedence over pinning. A drag temporarily replaces the visible mode and restores the expanded or resting presentation. Visibility and full-screen policies gate presentation. Each move increments a generation so old completion callbacks cannot settle a newer transition.

An activity has a stable ID, title, priority, percentage and absolute expiration. Registration replaces earlier entries with the same ID. Highest priority wins with newest first on ties. One timer wakes at the visible item's deadline. Expanded and drop modes retain precedence. Simulated transfers exist only in browser preview. Expanded views use lazy loading. Launcher keyboard traversal renders at most 24 entries per page.

The browser transitions width, height and the Bézier clip path together. The material rim uses the same curve and timing where SVG path interpolation is supported. The overlay reads the shell’s own animations once per change and settles on completion or cancellation. Reversals invalidate earlier callbacks. Equal endpoints and reduced motion can settle immediately. The native overlay reserves the larger input region before expansion and releases it after collapse. Windows changes the region inside a fixed window to avoid exposing the previous WebView2 surface at a new screen origin. Contents stay at their final size throughout the reveal. The native bridge keeps at most one in-flight bounds request and one pending size. Rust maps logical units to physical coordinates and clamps to the chosen monitor. Reduced motion skips the transition and the puppy’s timed expressions. Idle expressions use one scheduled timeout until sleep at 60 seconds, followed by three short sleep pulses. Hover wakes the puppy without an intermediate resize. The clock tracks interaction with the notch only. The shell samples display topology and full-screen state every three seconds because Tauri lacks a unified portable event. It skips disabled background work and only publishes changed snapshots.

## Adding a widget

1. Add a stable ID to defaults.json and register a name, Lucide icon, description, initial priority and expanded component in src/widgets/registry.tsx. Use lazy imports for large presentations.
2. The registry validates unique IDs at startup. The shared order provides the initial priority and user reordering overrides it. Disabled and hidden IDs are filtered before selection. Settings own detail visibility per ID.
3. Optional activate receives an activity publisher and returns cleanup on deselection or collapse. Declare capabilities and permissions in the descriptor. These declarations document requirements only. Review and grant any actual OS access separately before implementing a service.
4. Add typed widget options to both validators and migrate prior configuration when changing the schema or registry. Test registration, permissions, disposal, accessibility, offline behavior and compact and expanded layouts.

## Phase 2 local data

The Tauri productivity command accepts a tagged request. A blocking worker handles SQLite, dialogs, file metadata, exports and previews. Only native drop events and picker selections contribute shelf paths. Subsequent commands address stored IDs. Parameters are bound in SQL. Module names and sort keys come from validated choices. Global shortcut registration and native dialogs run outside the database lock.

The per-user Tauri local data directory contains productivity/hub.sqlite and productivity/objects/<uuid>/. The main JSON settings file remains separate. Version 1 creates shelf, clipboard, attachment, note and preference tables. Version 2 indexes note text via external-content FTS5 with transactional triggers. Each migration updates user_version in the same transaction. Quoted trigram queries support literal matches. One or two characters use substring search. Limited shelf and clipboard lists use substring matching to avoid duplicating sensitive history into an index. Results use 40-row pages with abbreviated clipboard text and fetch details on demand.

A mutex serializes a single SQLite connection and object ownership changes. Clip metadata and attachments commit together. Cleanup removes unpinned rows by age and count before unlinking app-owned UUID directories. Migration 4 introduces pending_cleanup. Object staging records a UUID before copying. Insert triggers claim it and delete triggers queue removal. Sweeps retry queued objects after confirming no current references. Unidentified folders are preserved for recovery. Unknown schema versions and invalid preference data disable storage without rebuilding the database. Close the app and back up the whole productivity directory before investigating corruption. Restore the database and objects together.

The frontend queues note writes, debounces for 400 ms and flushes on blur or unmount. Each changed draft is staged in the local WebView profile and removed when the matching revision is acknowledged. Draft recovery depends on available WebView storage. Markdown renders with HTML disabled and replaces links and images with inert text. The desktop build excludes the in-browser simulator. Reference-counted interaction holds cover focused inputs, dialogs and native drag gestures. Operation results use the existing activity queue.

Clipboard monitoring starts only after explicit consent. The watcher is released when paused or disabled. BLAKE3 hashes distinguish formats and suppress self-writes. Images live in PNG attachments. The app sends change events without clipboard contents. The overlay requests visible records only when needed. Other WebViews refresh preferences through the same event bridge.

## Phase 3 utilities

The tagged `utility` command runs on blocking workers. Each application process owns one timer and one monitor worker in `hub/utilities.rs`. Two WebViews share preferences and launcher changes via Tauri events. Only the overlay subscribes to timer ticks, chimes and measurements. Browser fixtures are loaded exclusively outside desktop mode. The desktop workflow checks emitted JavaScript for simulator markers.

Migration 3 preserves versions 1 and 2. It adds launcher targets with stable IDs, ordered favourites, launch timestamps, the active timer snapshot and completed focus history. Validated utility preferences share the existing preferences table under a separate key. The widget registry lazy-loads each presentation. Settings updates are serialized in the WebView and validated again in Rust before commit.

### Launcher

A serialized first-use, discovery-setting or manual scan updates availability in one transaction. Scans visit standard app roots to depth six, skip symlinks and stop at macOS bundle boundaries. Removed entries survive when saved or recently used. Custom local paths come from a native picker. JavaScript gets labels and opaque IDs. The Rust boundary checks local targets on open and parses HTTP(S) addresses without credentials. There is no arbitrary executable-and-arguments API. OS associations handle local opens and the user's browser handles website navigation. The icon cache holds up to 128 PNGs and clears on refresh. Search constructs a Fuse index only when the catalog or search mode changes.

### Timer

A blocking channel wakes a single timer worker. Each command or active tick accounts for elapsed monotonic milliseconds. Visible clocks update on second boundaries. Hidden stopwatches block and hidden countdowns wait up to 15 seconds or until their deadline. This limits wake latency after suspend on clocks whose timeout excludes sleep. Idle and paused states block without polling. A command or transition commits the snapshot and any completed sessions together. Restart adds the nonnegative wall-clock gap since the last committed running snapshot. Stopped time never counts. Phase transitions carry excess elapsed time into the next automatically started phase, with catch-up limited to one unattended cycle. Completed sessions are grouped by local completion day for today and a rolling seven calendar days. Skipped sessions do not count.

### Monitor and activities

The overlay derives sampling visibility from the selected widget, notch mode and compact timer precedence. A capacity-one signal and shared latest view prevent obsolete requests from accumulating. Disabled monitoring releases collectors. The expanded view requests enabled metrics every 1–60 seconds and compact mode uses at least two seconds. Detected battery power or OS power saving imposes floors of 3, 10 and 60 seconds for expanded, compact and background sampling. Background samples drive alerts without streaming charts to the WebView. Compact mode collects only its selected metrics and enabled alert sources. With no visible monitor it drops collectors and waits unless background monitoring is enabled, in which case it uses at least 30 seconds. Network rates use differences of OS byte counters over actual elapsed time. New interfaces establish a baseline. Resets cannot produce negative traffic. The overlay holds up to 300 samples within the selected history window. No metric history goes to SQLite.

A persistent compact face survives widget switches and temporary activities. Timer completion has priority 5 and monitor alerts use 3. Temporary events expire, the active timer takes precedence over selected compact metrics, and drag state retains control until the drop ends. Compact-to-activity transitions share geometry and only cross-fade. Each system alert has its own monotonic cooldown. Charging is edge-triggered.

## Portable recovery

The desktop-only backup request opens a native file dialog off the UI thread. SQLite reads happen under the shared lock. Export uses a temporary sibling with no overwrite. Version 1 plaintext JSON has a 32 MiB limit and carries notes and completed focus sessions only. The importer rejects unknown fields, invalid UUIDs, invalid timestamps and oversized content. It inserts both collections in one transaction and skips conflicting note IDs or completion times. Successful restore refreshes lists and statistics. No launch targets, executable instructions, file paths or clipboard history can be restored through this format.

## Permanent performance requirements

These apply to every release, including Phases 5–8 and beyond. See [benchmarks](BENCHMARKS.md) and [budgets](PERFORMANCE_BUDGETS.md).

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

### Lifecycle and contention

The overlay subscribes to geometry and mode independently of the selected tab. Motion coordinates presence and reads reduced motion. CSS fades inert faces and widget layers, and transitions the focus ring. Compositing hints apply only during a reveal or collapse. The filtered glass glow is excluded from the moving path. Widget crossfades retain the current and at most one inert outgoing view, dropping older transitions on interruption. Visibility messages share a single outstanding request and a replaceable latest value. During transitions the region covers the larger endpoint. Once settled it fits the notch with the puppy silhouette inside the configured width. On Windows the outer window stays large enough for the configured panel and widest compact activity. The work area constrains the shared center and top edge once. Only the centered GDI region receives input. Other platforms resize the host at the boundaries. Panels, activities and camera cutouts reserve up to 24 logical pixels per side for the curved shoulders. A mirrored Bézier path interpolates on the same clock as layout. On Windows only the top of the native input region extends into that margin. Equal pixel geometry is skipped within an unchanged display snapshot and offsets. A blocked main loop can have only one queued topology check.

Launcher consumers share one request per WebView, a dirty flag, a weakly keyed search index and a 30-second reuse window. First use populates the index. Later scans update changed and missing records transactionally. The two-slot image queue drops offscreen work. Shelf previews share a serialized decoder and a 96-entry, 3 MiB encoded payload cache keyed by path, length and modification time. Full previews and clipboard images bypass that cache. Filesystems with coarse timestamps can briefly return stale thumbnails after a same-size rewrite.

Clipboard acquisition and PNG encoding run outside the database lock. Preferences are checked again before insertion. Clipboard changes invalidate clipboard pages independently. Notes skip list queries while editing. Pages use prepared statements with a scalar total and indexed ordering. Filtered reads materialize matching row IDs once. Expiry on capture only prunes clipboard rows and managed cleanup checks indexed IDs. No schema, security or durability setting changed.

## Quick File Tools

Widget order migrates from schema 2 to 3. The command file_tools accepts tagged requests and opaque input tokens. Native pickers and existing shelf IDs grant input access. The output folder comes from a native picker or the original parent. Validated defaults use a separate fileTools row in SQLite preferences, leaving the data schema unchanged. No raw image or PDF bytes cross IPC. The shared thumbnail cache and visibility queue handle previews. React loads the module on demand and subscribes while mounted. Preview jobs stay outside the desktop target.

The Rust book retains one selection, up to eight unfinished jobs and twelve reports total. One or two blocking workers run only on demand. A shared permit serializes large image and PDF decoding. Processing uses an immutable plan per job, cooperative cancellation, 150 ms progress throttling, activity IDs per job and terminal notifications. Results are paged in groups of 30 and ZIP previews in groups of 40. Managed inputs read the shelf copy. Newly published outputs use references even under managed shelf mode. Shelf retention applies independently. Selection cleanup releases temporary handles after queueing. Failure and cancellation always discard staged data through tempfile guards. Job reports, retries and selection are memory-only.

## Live services

Shell settings v4 append media and downloads to v3 order. A separate validated live row in the existing SQLite preferences table holds settings from src/live/defaults.json, additional directories and retained downloads. No schema change. Rust owns the allowlisted live_action endpoint. New folders come from the native picker. Completed-file operations use opaque IDs and recheck parent, link policy, size and modification time before delegating to existing file handlers. Keep OS trust decisions in place when opening files. These checks cannot eliminate local filesystem races.

One app-managed runtime reconciles opt-ins against enabled and visible widgets. Generation checks discard obsolete worker results. Weak callback senders allow shutdown by dropping the owning sender. The Windows MTA thread revokes event subscriptions and reads metadata on changes. Controls go to the session owner via a bounded channel. On Mac, NSWorkspace checks for running supported players every 12 seconds when idle or four when sessions exist. Scripting runs only for available players and reuses metadata by track ID. Media and transfer updates use separate small event payloads. Denied players are skipped until retry. Timeline rendering is local to mounted views. Thumbnail keys cross IPC with metadata and only the visible image is requested.

The folder worker coalesces events for 220 ms in a bounded set. It tracks at most 100 temporary files, correlates same-directory final events with disappearance and expires stale partials. It never enumerates folder contents. Battery edge detection runs on the original monitor worker with a battery-only fallback when other sampling sleeps.

The Zustand engine retains 32 activities, replacing by ID and expiring via one nearest-deadline timeout. It groups active downloads and each batch job, caps indicators at five, protects persistent entries from ordinary queue pressure and keeps an explicitly dismissed task suppressed until its lifecycle ends. One compact face renders at a time. Editor holds, drops and expanded panels retain control. Browser fixtures require an explicit test flag and are excluded from desktop builds.

## Phase 7 personal productivity

Shell v5 appends calendar, tasks and actions after existing choices, preserving explicit opt-outs. Live preferences merge three default priorities before validation. SQLite user_version 5 adds planner and task_lists in a single transaction. Typed record JSON holds event metadata, zone, civil anchor, recurrence, priority, snooze and completion. Indexed columns cover dates, task order, agenda and next alarm. Completed recurring tasks become independent history records. The existing preferences table stores validated personal settings and action IDs. JSON backup v2 supports v1 reads, validates incoming records, rebuilds deadlines and inserts only missing IDs and lists. No external events, integrations, commands or shortcut mappings are activated by restore.

The build script deduplicates TZif aliases and compresses the pinned database. The app loads it on first use and retains at most 16 parsed zones. Updating zone rules requires an app update.

One Rust worker receives coalesced writes on a capacity-one channel. It sleeps indefinitely without deadlines. With deadlines the wait is bounded to one minute to recheck wall time after resume or clock adjustments. No periodic database reads. Batches of 128 advance reminder, lead, start and end states transactionally before emitting a grouped alert. A crash after commit can lose a toast. The due task stays available. The overlay receives the current event, next event and latest overdue task. Compact countdowns update only while displayed. Range expansion jumps from the original civil time and skips invalid recurrence dates. Calendar queries span up to 50 days, retain 80 rows and up to 4,096 marker instants. Task pages hold 40 records. The three panels and settings load on demand.

The native bridge uses the existing blocking command pool and validates requests in Rust. A macOS EventKit adapter observes calendar changes with 300 ms coalescing. System commands use a fixed allowlist. Shortcut mappings reuse existing registered-key handling and launcher IDs.

## Phase 8 studio

Studio uses the existing shell settings document with additive defaults for old version 5 profiles. A bounded studio v1 payload holds profile snapshots, display geometry, workflows and declarative manifests. The existing SQLite schema stays at v5. Portable v2 is a separate whitelist of shareable fields. It stages layout overrides in the same atomic shell write so importing never needs a cross-database transaction. Native profile switching coordinates live and planner updates with a shell commit and compensating writes on rejection. A process crash between services can require reapplying a profile.

The Quick File Tools queue keeps file handles and output paths native. It resolves completed outputs into the next job, bounds active work and streams media through a local, on-demand subprocess. Main webview sequences consume status events. Compact activity arbitration remains in the notch engine. Installed manifests resolve alongside the built-in registry. The host lazily renders approved widgets only. See [workflows](WORKFLOWS.md), [profiles](PROFILES.md) and [widgets](EXTENSIONS.md).
