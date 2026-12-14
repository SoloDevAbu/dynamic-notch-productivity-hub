# Platform support

## Apple Silicon macOS 12+

NSScreen safeAreaInsets and auxiliary top areas supply physical cutout dimensions. The shell converts Tauri's scaled top-left coordinates to AppKit's global bottom-left coordinate system. Automatic mode prefers a detected housing, then the primary display. A virtual notch is available on displays without a housing or by user choice. The camera area stays clear of controls in physical mode.

The overlay uses accessory activation, status window level and all-Spaces, stationary, full-screen auxiliary collection behavior. It uses Tauri's macOSPrivateApi flag for WebView transparency. This affects Mac App Store eligibility. System presentation options are an application-wide full-screen hint and can miss individual Spaces. macOS controls hit testing at transparent corners. No accessibility or screen recording permission is requested.

## Windows x64

Use a top-centered virtual notch within the monitor work area. SetWindowPos applies physical size and position without activating the window. A GDI region trims bottom corners. The tray provides access while the overlay is excluded from the taskbar. Full-screen detection compares the foreground window rectangle to the monitor and excludes shell windows. Borderless apps, auto-hidden taskbars and exclusive games can behave differently.

## Shared limits

Hover preserves the active application. Click or shortcut requests focus so Escape and focus loss can dismiss. A global shortcut conflict leaves tray recovery available. Reopening the executable activates settings. Launch-at-login can be restricted by OS policy. Changes after hot-plug, full-screen or wake can take one sampling interval. Manual monitor selection uses name and position and may revert to primary after rearrangement.

Test physical alignment, mixed DPI, sleep/wake, Spaces, task switching, transparent hit testing, hotkey conflicts, login behavior and signed distribution on actual devices. CI uses unsigned packages and a scripted desktop smoke check. Linux is a Cloud development host only.
