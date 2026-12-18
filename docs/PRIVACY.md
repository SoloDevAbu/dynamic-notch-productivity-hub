# Draft privacy policy — owner review required

This draft describes the desktop candidate. The owner must provide the responsible entity, contact, effective date, applicable rights and regional disclosures before distribution.

Dynamic Notch processes data locally for features you use. It has no sign-in, analytics, advertising, cloud sync, automated crash uploads or online update checks. It reads display geometry and foreground application hints to manage the overlay. It scans standard application locations, keeps a local index, and can store paths, URLs, favourites and recent launches. It stores shelf references or optional copies, notes and recovery drafts, preferences, timer state and completed focus sessions. Local system readings, network interface counters and bounded chart samples are held in memory.

Clipboard recording is off by default. When enabled it may read text, code, links, images, file lists, format hints and an application name or identifier for filtering. The source may be inferred. Filtering cannot detect every secret. Pause before copying sensitive data. Disabling recording retains past entries. Hiding Clipboard keeps recording active. Hiding Now Playing or Downloads stops its worker.

Unpinned clipboard and shelf entries default to seven days and limits of 200 and 100 respectively. Pinned items survive these limits. Other saved data persists until edited, cleared or removed. See [data controls](USER_GUIDE.md) and [profile removal](INSTALLATION.md). Files, SQLite records and exports are not encrypted by the app. Protect your account, disk and backups. Deletion may leave copies in backups, snapshots, system history or caches.

The app hands explicitly selected destinations to system handlers. Browsers, external applications, mounted volumes, OS notifications, clipboard services, WebViews and security services have their own privacy and connectivity behavior. The hub does not fetch shortcut website content. Notifications can appear on a lock screen.

## File tools

Decoding, processing and previews stay local. Settings include a selected destination path. Output references may be added to the local shelf. Disable this in Quick File Tools preferences if desired. A folder synced by the operating system may independently upload files. Use a local unsynced volume when required. The hub does not upload outputs.

## Optional live services

Media metadata, controls and thumbnails stay in bounded memory. No listening history or audio capture. A preferred source is saved when chosen. Mac players may ask for Automation access. Downloads uses direct folder events without browser history, browser databases or traffic inspection. The local SQLite preferences row contains selected folders and up to 100 completed file references with an ID, path, size and modification timestamp for validation. The default is 20. Clearing this list or disabling retention removes those references. Disabling monitoring pauses new collection. Battery alerts retain only the latest sample and cooldowns in memory. All three services start off. No web artwork lookup or service account is used.
