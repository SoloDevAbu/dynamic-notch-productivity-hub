# Dynamic Notch 2.0.0-rc.2

Unsigned internal review. Expire idle image caches, reduce backup copies and avoid unrelated widget renders. Preserve fuzzy ranking while narrowing large searches. Harden portable imports and check interrupted saves. Supplement license texts and native performance diagnostics. No schema or application identity change. See [readiness](docs/READINESS.md).

# Dynamic Notch 2.0.0-rc.1

Unsigned internal validation candidate.

- Add video and audio operations through a separately installed offline media kit.
- Add typed workflows, workspace profiles, appearance presets, local declarative widgets and portable settings with rollback.
- Retain the existing settings and database versions with additive defaults. Use the MIT Marked lexer and a React renderer for inert Markdown previews.
- Extend regression testing with the Phase 7 pair, generated media and 1,000-cycle studio workloads.

# Dynamic Notch 1.3.0-rc.1

Unsigned internal validation candidate.

- Add offline Calendar, Reminders and Quick Actions. Share existing focus, launcher, notifications, shortcut and live activity services.
- Read user-selected Apple calendars on request. Support a bounded ICS subset on both platforms.
- Upgrade shell settings and SQLite to version 5. Back up local planner records in additive JSON v2.
- Add synthetic deadline, navigation, shortcut and storage workloads and the Phase 6 installer comparison.

# Dynamic Notch 1.2.0-rc.1

Unsigned internal test candidate.

- Add optional local media controls, download watching and battery activities.
- Share the compact notch between background jobs, alerts, playback and focus timers. Customize priorities and quiet mode.
- Migrate widget order and retain existing app data. Extend offline, resource and installer comparisons with Phase 5.

# Dynamic Notch 1.1.0-rc.1

Internal test candidate.

- Add Quick File Tools for still images, ZIP, GZIP and static PDF pages.
- Extend File Shelf selection, background job activities and local settings.
- Add offline processing, safety and performance regression fixtures.

# Dynamic Notch 1.0.0-rc.1

Internal release candidate for Windows x64 and Apple Silicon. Owner approval, signing, rights clearance and hardware testing remain open. Use only on a test profile.

- The notch offers the six working widgets. Legacy demo selections migrate to available widgets.
- Settings opens on demand. Small panels, keyboard search, compact activities and reduced motion have been refined.
- Settings writes are atomic. Damaged settings are preserved. Cleanup tracks managed copies and leaves unidentified directories alone.
- Settings → Storage backs up notes and completed focus sessions as plaintext JSON. Restore skips existing IDs and session times. Clipboard, files, settings and shortcuts stay outside this export.
- Local launch and file checks reject additional unsafe paths and script types. Clipboard filtering covers more credential patterns.
- CI builds per-user NSIS and ARM64 DMG candidates with SHA-256 checksums, test evidence and dependency reports.

Quit before updating. Preserve a private copy of the entire app profile first. Database schema 4 and settings schema 2 require the corresponding application version. Restore the prior copy with the prior binary to roll back.
