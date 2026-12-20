# Using Dynamic Notch

Hover to see the panel without activating it. Click or use Ctrl+Shift+Space (Command+Shift+Space on a Mac) to interact. Pin to keep it open. Escape dismisses it. Find Settings in the top row or tray. Reopening the app also opens Settings. Appearance includes reduced motion. Widgets controls ordering, visibility and default selection.

| Widget | Everyday workflow |
| --- | --- |
| File Shelf | Drop a local file or use Add. Click to open, right-click for actions, drag a row out to another app. References depend on the original. Managed mode copies new additions. Save changes elsewhere before removing a copy. |
| Clipboard Manager | Opt in under Clipboard. Choose formats, exclusions, retention and filtering. Pause before sensitive work. Click an item or use arrows and Enter to copy it back. Pin to retain. Hiding the panel keeps recording active. |
| Quick Notes | Use Ctrl+Alt+N or Command+Option+N. Edit the title and body, preview Markdown and save with Ctrl/Command+S. Wait for saved status. Export to a new filename. Use the note menu to delete individual notes. |
| Quick Launcher | Use Ctrl+Alt+Space or Command+Option+Space. Type part of a name, choose with arrows and press Enter. Add only trusted destinations. Use the star and menu to favourite, pin, move or forget entries. Refresh after apps change. |
| Focus Timer | Choose Pomodoro, countdown or stopwatch. Ctrl+Alt+T or Command+Option+T toggles the timer. Use the compact pause button during another task. Reset before changing modes. Adjust breaks, notifications, statistics and clear history in Settings. |
| System Monitor | Expand a metric for details. Choose compact readings, update interval, alerts and thresholds. A dash indicates missing data or an initial sample. Enable background sampling only if alerts are needed while hidden. |

Temporary alerts take precedence over compact readings. Expanding the notch keeps the underlying task available. The pinned panel can still be dismissed manually.

## Data controls

Storage shows approximate usage. Clean up enforces retention and retries pending file removal. Clear shelf removes unpinned entries. Check pinned items individually. Clipboard controls allow clearing all recorded items. The OS clipboard is separate. Export notes for human-readable copies.

Back up saves **saved notes, completed focus sessions, local events, lists and tasks** in a plaintext JSON file up to 32 MiB. Choose an unused local name. Restore merges missing IDs and completion times into the current database. Existing records win even if the backup has newer edits. Only import trusted files. Check the reported count and open restored notes. Keep originals and full profile backups as described in [Installation](INSTALLATION.md).

## Quick File Tools

Choose Files or Folders, select several items under Shelf, or use the File Shelf item menu. Drop onto the open tools widget to replace the selection. A regular drop also offers a File tools action in the shelf footer. For large batches use the native picker to avoid shelf retention limits. Choose up to 1,000 items. The count button lists the inputs and lets you move or remove rows. Settings apply to new selections. Choose a destination for this job or keep the default. Grouped operations save beside the first item by default.

- **Images** accept static PNG, JPEG, WebP, BMP, GIF and TIFF. Choose Convert, Resize, Compress, Remove metadata or Images to PDF. Fit keeps proportions within a box. Fill trims to the box, Crop takes the center without scaling and Stretch unlocks proportions. Percentage uses the original proportions. JPEG quality trades detail for size. WebP and PNG compression are lossless for supported pixel types and can produce larger files. GIF limits colors. JPEG, BMP, GIF and image PDFs require explicit white flattening when transparency is present. Multi-frame input is refused.
- **Privacy**. Remove metadata outputs PNG with orientation applied and no EXIF or GPS tags. The color profile may remain. Do not rely on this to anonymize pixels, filenames or proprietary metadata. Other conversions can drop tags even with EXIF removal off. Metadata detection depends on the decoder.
- **Archives**. ZIP accepts folders and mixed inputs. Choose one combined archive or one per input. Level zero stores ZIP entries without compression. For one ZIP check individual entries or leave all unchecked to extract everything. GZIP handles a single stream per file and saves decompressed data with an .out extension. Choose the correct extension before opening it.
- **PDFs**. Inspect page counts and use the input list for merge order. Split every one or N pages, or set the interval to zero and enter groups like 1-3,4-6. Extract, remove and reorder accept comma-separated pages and ascending ranges. Reorder requires every page once. Rotate accepts a blank field for all pages. Compression only saves a smaller lossless stream rewrite. Use static documents. Editing would invalidate signatures, so detected signed documents are rejected. Page operations can discard document properties, bookmarks and attachments.

**Jobs** continues while the widget is closed. Cancel stops at a safe checkpoint. Already completed outputs remain. Retry processes failed and unstarted inputs. Open, reveal or drag a completed output into another application. Dismissing a job only forgets its report. Quit ends the queue. Always keep your own backups and check results before sharing.

## Media, downloads and live activities

Enable each service in Settings. Enable media only if you want track names visible in the notch. On Mac allow Automation for the players you use. Retry after changing permissions. Select a running session in Now Playing to override automatic choice until that session closes. Settings → Media Controls can persist a preferred player. Try the timeline or ten-second buttons on seekable media. A note icon means local cover art is unavailable.

In Download Monitor choose Downloads or add local folders. Watching starts with new file events. The striped mark indicates an unknown total. An observed write rate measures changes in bytes on disk. It can differ from network throughput. On a completed row use the arrow to open a trusted file, the folder to reveal, the plus to add to File Shelf or the files icon to start Quick File Tools with a supported input. The latter adds a shelf entry and respects managed copies. Setting retention to zero prevents keeping new completed rows. Clearing history leaves the files and any shelf entries alone.

In Battery Activities choose low and critical cutoffs and a cooldown per event. The service takes over basic battery alerts from System Monitor. In Live Activities set individual priorities to Off or levels 1–5. Higher levels generally show first, with a temporary boost for short notices. Do Not Disturb and full-screen quieting suppress temporary notch events. Independent OS notifications have their own settings. Turn off automatic dismissal to keep notices until dismissed or displaced. Use the dots to cycle and × or Escape to dismiss the visible activity. Dismissing a running task leaves it running.

## Phase 7 personal productivity

Choose Calendar and select a day or switch views. Today resets navigation. Search the visible range or filter by colour. Select + to enter the title, local start, duration, IANA zone such as America/New_York, recurrence and optional link. Event times display in the device zone. Select an event to edit the whole series, create a separate task or confirm deletion. Join sends a validated HTTP(S) URL to your browser. Check the destination before opening.

Import and Export use native file pickers. Choose a new .ics filename. Use UTF-8 VCALENDAR with UID, SUMMARY, DTSTART and optional DTEND, LOCATION, DESCRIPTION, URL, hex COLOR and simple FREQ values DAILY, WEEKLY, MONTHLY or YEARLY. Bounds are 2 MiB, 5,000 events, minute precision, seven days per event and dates after the Unix epoch through 2100. Floating times default to UTC. Use UTC or IANA TZID. Duplicate UIDs are skipped. Embedded zones, exceptions, attachments, alarms and advanced rules are unsupported. Reminder preferences stay local. Make a JSON backup for full local fidelity.

Settings → Calendar controls week start, time display and default event alerts. On Mac, enable Read Apple calendars, request access and select sources. These rows are read-only. Disable access or revoke permission in Privacy & Security. There is no background import.

In Reminders, add a list, select it, then choose New. Dates are optional for one-off tasks. Pin, snooze or start focus on a row. Check to complete, then reopen from Completed. Completing a repeating task advances to its next future occurrence. Missed repeats do not create a backlog. Click a compact reminder to edit it. Use Create reminder in a saved note or text clipboard menu to copy an excerpt into a draft. The original stays untouched. Keep the app running for alerts. It cannot wake the machine or fire while fully quit. On resume, allow up to one minute for catch-up. Restart groups overdue reminders. Do Not Disturb suppresses new alerts.

Use arrow keys and Enter in Quick Actions. Add apps, folders or websites in Quick Launcher first, then choose them in Quick Actions settings. Use the pin, eye and arrow controls to customize the grid. Hiding a tile keeps any separately assigned hotkey. Pick an unused Alt+Shift+digit for a global action, including New reminder. On Mac, select an existing Apple Shortcut by name. Review its behavior before confirming. Sleep, lock and running a Shortcut require confirmation. Use the tray or global toggle to recover a hidden notch.

## Phase 8 studio

Use Quick File Tools for [local video and audio](MULTIMEDIA.md). Choose a file to see stream details and valid actions. Start with a short trim and choose a low thread count when working in other apps.

Build [workflows](WORKFLOWS.md) in Settings and use the Workflows button in Quick Actions. Switch [profiles](PROFILES.md) from the same footer. In Settings → Appearance, try the five presets, adjust the dark surface and accent, change navigation, compact density and motion or select double-click. Dark surfaces and accent adaptation protect contrast. Frosted is a flat tint. In Display choose Remember layout to reuse dimensions and offsets on that screen. In Widgets choose a built-in glyph. Reset controls are scoped to style, motion and display layout.

Install [local widgets](EXTENSIONS.md) in Settings → Extensions. Transfer [selected preferences](PROFILES.md) under Import & export. Review before accepting and enable imported widgets individually.
