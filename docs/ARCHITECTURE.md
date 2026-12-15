# Architecture

## Windows and state

Tauri creates a hidden transparent main window and a separate preferences WebView. The main view becomes visible after the first measured frame. Closing preferences hides the window. Single-instance activation brings it back. The AppKit adapter uses the regular Tauri NSWindow so the WebView, IPC and lifetime remain managed by Tauri.

src/engine/bridge.ts subscribes before fetching the initial Rust snapshot. Rust validates preference patches, applies OS changes, persists through the store plugin and publishes updates to both views. Integration failures return errors and attempt to roll back OS changes. During a slider drag the bridge coalesces pending fields. Shared defaults and ranges feed both validators. Settings version 0 migrates collapsedWidth to width. Malformed persisted data falls back to defaults with a local diagnostic. A subsequent successful save writes a validated document.

Only event listening and unlistening are granted to the two local windows. Native integrations run behind Rust commands. The overlay alone can request geometry and focus changes. Desktop mode excludes the preview module. No file system, shell or HTTP plugin is exposed to JavaScript.

## Interaction

The Zustand store separates destination mode from animation phase. The base is idle or compact. Hover starts a cancellable timer. Click, shortcut and tray can request immediate expansion. Leaving schedules a delayed return unless pinned or locked. Explicit dismissal takes precedence over pinning. A drag temporarily replaces the visible mode and restores the expanded or resting presentation. Visibility and full-screen policies gate presentation. Each move increments a generation so old completion callbacks cannot settle a newer transition.

An activity has a stable ID, title, priority, percentage and absolute expiration. Registration replaces earlier entries with the same ID. Highest priority wins with newest first on ties. One timer wakes at the visible item's deadline. Expanded and drop modes retain precedence. The sample transfer is illustrative.

Motion springs animate width, height and bottom radii. The native bridge keeps at most one in-flight bounds request and one latest frame. Rust maps logical units to physical coordinates and clamps to the chosen monitor. Reduced motion bypasses the springs. The shell samples display topology and full-screen state every three seconds because Tauri lacks a unified portable event. It skips disabled background work and only publishes changed snapshots.

## Adding a widget

1. Add a stable ID to defaults.json and register a name, Lucide icon, description, initial priority, compact text and expanded component in src/widgets/registry.tsx. Use lazy imports for large presentations.
2. The registry validates unique IDs at startup. The shared order provides the initial priority and user reordering overrides it. Disabled and hidden IDs are filtered before selection. Settings own detail visibility per ID.
3. Optional activate receives an activity publisher and returns cleanup on deselection or collapse. Declare capabilities and permissions in the descriptor. These declarations document requirements only. Review and grant any actual OS access separately before implementing a service.
4. Add typed widget options to both validators and migrate prior configuration when changing the schema or registry. Test registration, permissions, disposal, accessibility, offline behavior and compact and expanded layouts.

## Phase 2 local data

The Tauri productivity command accepts a tagged request. A blocking worker handles SQLite, dialogs, file metadata, exports and previews. Only native drop events and picker selections contribute shelf paths. Subsequent commands address stored IDs. Parameters are bound in SQL. Module names and sort keys come from validated choices. Global shortcut registration and native dialogs run outside the database lock.

The per-user Tauri local data directory contains productivity/hub.sqlite and productivity/objects/<uuid>/. The existing store remains separate. Version 1 creates shelf, clipboard, attachment, note and preference tables. Version 2 indexes note text via external-content FTS5 with transactional triggers. Each migration updates user_version in the same transaction. Quoted trigram queries support literal matches. One or two characters use substring search. Limited shelf and clipboard lists use substring matching to avoid duplicating sensitive history into an index. Results use 40-row pages with abbreviated clipboard text and fetch details on demand.

A mutex serializes a single SQLite connection and object ownership changes. Clip metadata and attachments commit together. Cleanup removes unpinned rows by age and count before unlinking app-owned UUID directories. Startup, manual and hourly sweeps retry orphan removal. Unknown schema versions and invalid preference data disable storage without rebuilding the database. Close the app and back up the whole productivity directory before investigating corruption. Restore the database and objects together.

The frontend queues note writes, debounces for 400 ms and flushes on blur or unmount. Each changed draft is staged in the local WebView profile and removed when the matching revision is acknowledged. Draft recovery depends on available WebView storage. Markdown renders with HTML disabled and replaces links and images with inert text. The desktop build excludes the in-browser simulator. Reference-counted interaction holds cover focused inputs, dialogs and native drag gestures. Operation results use the existing activity queue.

Clipboard monitoring starts only after explicit consent. The watcher is released when paused or disabled. BLAKE3 hashes distinguish formats and suppress self-writes. Images live in PNG attachments. The app sends change events without clipboard contents. The overlay requests visible records only when needed. Other WebViews refresh preferences through the same event bridge.
