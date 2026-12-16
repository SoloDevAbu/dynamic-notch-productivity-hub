# Troubleshooting

| Symptom | What to check |
| --- | --- |
| No notch | Reopen the app, enable the overlay and tray, select primary display, reset offsets and exit full screen. Allow three seconds for a display change. |
| Shortcut unavailable | Use the tray, check Settings → About for diagnostics and pick an unused combination. Check system shortcut assignments and startup policy. |
| Empty history | Check consent, pause, type limits, source exclusions and filtering with synthetic text. macOS source attribution can be approximate. |
| Missing shelf or launcher item | Confirm the source still exists locally. Refresh discovery or re-add the item. Linked files, scripts, unavailable volumes and policy restrictions can block actions. |
| Timer has no audible alert | Check notification permissions, quiet hours, audio output, sound settings and WebView autoplay restrictions. |
| Sensor shows a dash | Wait for a second sample. VMs, desktops and restricted processes often lack battery, temperature or GPU counters. |
| Settings reset | Quit and preserve the entire profile. Inspect preferences-*.saved beside preferences.json. Recover a known-good compatible file while the app is closed. |
| Storage, export or backup failure | Check free space, folder permissions, filename conflicts and the 32 MiB limit. Choose a new filename. Quit and preserve the entire profile before attempting repair. Never delete a database to reset it. |
| Installer blocked | Verify the approved digest, target platform and signature. Obtain an authorized signed build. Keep Gatekeeper and SmartScreen enabled. |

For support, share the version, OS, display scaling, anonymized steps and exact diagnostic. Remove private data from screenshots. Do not send a live database, clipboard contents, account paths, notes or credentials.
