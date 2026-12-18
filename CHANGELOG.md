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
