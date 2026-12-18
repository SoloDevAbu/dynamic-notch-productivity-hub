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

Back up saves **saved notes and completed focus sessions only** in a plaintext JSON file up to 32 MiB. Choose an unused local name. Restore merges missing IDs and completion times into the current database. Existing records win even if the backup has newer edits. Only import trusted files. Check the reported count and open restored notes. Keep originals and full profile backups as described in [Installation](INSTALLATION.md).

## Quick File Tools

Choose Files or Folders, select several items under Shelf, or use the File Shelf item menu. Drop onto the open tools widget to replace the selection. A regular drop also offers a File tools action in the shelf footer. For large batches use the native picker to avoid shelf retention limits. Choose up to 1,000 items. The count button lists the inputs and lets you move or remove rows. Settings apply to new selections. Choose a destination for this job or keep the default. Grouped operations save beside the first item by default.

- **Images** accept static PNG, JPEG, WebP, BMP, GIF and TIFF. Choose Convert, Resize, Compress, Remove metadata or Images to PDF. Fit keeps proportions within a box. Fill trims to the box, Crop takes the center without scaling and Stretch unlocks proportions. Percentage uses the original proportions. JPEG quality trades detail for size. WebP and PNG compression are lossless for supported pixel types and can produce larger files. GIF limits colors. JPEG, BMP, GIF and image PDFs require explicit white flattening when transparency is present. Multi-frame input is refused.
- **Privacy**. Remove metadata outputs PNG with orientation applied and no EXIF or GPS tags. The color profile may remain. Do not rely on this to anonymize pixels, filenames or proprietary metadata. Other conversions can drop tags even with EXIF removal off. Metadata detection depends on the decoder.
- **Archives**. ZIP accepts folders and mixed inputs. Choose one combined archive or one per input. Level zero stores ZIP entries without compression. For one ZIP check individual entries or leave all unchecked to extract everything. GZIP handles a single stream per file and saves decompressed data with an .out extension. Choose the correct extension before opening it.
- **PDFs**. Inspect page counts and use the input list for merge order. Split every one or N pages, or set the interval to zero and enter groups like 1-3,4-6. Extract, remove and reorder accept comma-separated pages and ascending ranges. Reorder requires every page once. Rotate accepts a blank field for all pages. Compression only saves a smaller lossless stream rewrite. Use static documents. Editing would invalidate signatures, so detected signed documents are rejected. Page operations can discard document properties, bookmarks and attachments.

**Jobs** continues while the widget is closed. Cancel stops at a safe checkpoint. Already completed outputs remain. Retry processes failed and unstarted inputs. Open, reveal or drag a completed output into another application. Dismissing a job only forgets its report. Quit ends the queue. Always keep your own backups and check results before sharing.
