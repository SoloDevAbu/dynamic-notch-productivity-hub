# Architecture

## Windows and state

Tauri creates a hidden transparent main window. Settings is created on demand on a blocking worker with serialized creation to avoid duplicate WebViews and synchronous WebView2 callbacks. The main view becomes visible after the first measured frame. Closing preferences releases its WebView. A second launch opens or raises Settings. The AppKit adapter uses the regular Tauri NSWindow so the WebView, IPC and lifetime remain managed by Tauri.

src/engine/bridge.ts subscribes before fetching the initial Rust snapshot. Rust validates preference patches, applies OS changes, writes and syncs a private temporary file then atomically replaces preferences.json and publishes updates to both views. Integration failures return errors and attempt to roll back OS changes. During a slider drag the bridge coalesces pending fields. Shared defaults and ranges feed both validators. Settings version 0 migrates collapsedWidth to width. Version 2 removes demo IDs while retaining real widget order and preferences. Unreadable files are moved to a unique .saved sibling before using defaults with a local diagnostic. A subsequent successful save writes a validated document.

Only event listening and unlistening are granted to the two local windows. Native integrations run behind Rust commands. The overlay alone can request geometry and focus changes. Desktop mode excludes the preview module. No file system, shell or HTTP plugin is exposed to JavaScript.

## Interaction

The Zustand store separates destination mode from animation phase. The base is idle or compact. Hover starts a cancellable timer. Click, shortcut and tray can request immediate expansion. Leaving schedules a delayed return unless pinned or locked. Explicit dismissal takes precedence over pinning. A drag temporarily replaces the visible mode and restores the expanded or resting presentation. Visibility and full-screen policies gate presentation. Each move increments a generation so old completion callbacks cannot settle a newer transition.

An activity has a stable ID, title, priority, percentage and absolute expiration. Registration replaces earlier entries with the same ID. Highest priority wins with newest first on ties. One timer wakes at the visible item's deadline. Expanded and drop modes retain precedence. Simulated transfers exist only in browser preview. All six expanded views are lazy. Launcher keyboard traversal renders at most 24 entries per page.

Motion springs animate width, height and bottom radii. The native bridge keeps at most one in-flight bounds request and one latest frame. Rust maps logical units to physical coordinates and clamps to the chosen monitor. Reduced motion bypasses the springs. The shell samples display topology and full-screen state every three seconds because Tauri lacks a unified portable event. It skips disabled background work and only publishes changed snapshots.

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

A serialized startup or manual scan updates availability in one transaction. Scans visit standard app roots to depth six, skip symlinks and stop at macOS bundle boundaries. Removed entries survive when saved or recently used. Custom local paths come from a native picker. JavaScript gets labels and opaque IDs. The Rust boundary checks local targets on open and parses HTTP(S) addresses without credentials. There is no arbitrary executable-and-arguments API. OS associations handle local opens and the user's browser handles website navigation. The icon cache holds up to 128 PNGs and clears on refresh. Search constructs a Fuse index only when the catalog or search mode changes.

### Timer

A blocking channel wakes a single timer worker. Each command or active tick accounts for elapsed monotonic milliseconds. Ticks refresh the display once per second. Idle and paused states block without polling. A command or transition commits the snapshot and any completed sessions together. Restart adds the nonnegative wall-clock gap since the last committed running snapshot. Stopped time never counts. Phase transitions carry excess elapsed time into the next automatically started phase, with catch-up limited to one unattended cycle. Completed sessions are grouped by local completion day for today and a rolling seven calendar days. Skipped sessions do not count.

### Monitor and activities

The overlay derives sampling visibility from the selected widget, notch mode and compact timer precedence. The worker samples enabled metrics every 1–60 seconds. Compact mode collects only its selected metrics and enabled alert sources. With no visible monitor it drops collectors and waits unless background monitoring is enabled, in which case it uses at least 30 seconds. Network rates use differences of OS byte counters over actual elapsed time. New interfaces establish a baseline. Resets cannot produce negative traffic. The overlay holds up to 300 samples within the selected history window. No metric history goes to SQLite.

A persistent compact face survives widget switches and temporary activities. Timer completion has priority 5 and monitor alerts use 3. Temporary events expire, the active timer takes precedence over selected compact metrics, and drag state retains control until the drop ends. Compact-to-activity transitions share geometry and only cross-fade. Each system alert has its own monotonic cooldown. Charging is edge-triggered.

## Portable recovery

The desktop-only backup request opens a native file dialog off the UI thread. SQLite reads happen under the shared lock. Export uses a temporary sibling with no overwrite. Version 1 plaintext JSON has a 32 MiB limit and carries notes and completed focus sessions only. The importer rejects unknown fields, invalid UUIDs, invalid timestamps and oversized content. It inserts both collections in one transaction and skips conflicting note IDs or completion times. Successful restore refreshes lists and statistics. No launch targets, executable instructions, file paths or clipboard history can be restored through this format.
