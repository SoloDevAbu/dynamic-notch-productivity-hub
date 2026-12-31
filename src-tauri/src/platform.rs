use crate::geometry::{Display, Frame};
use tauri::{Monitor, WebviewWindow};

#[cfg(target_os = "macos")]
mod mac {
    use super::*;
    use objc2::MainThreadMarker;
    use objc2_app_kit::{
        NSApplication, NSApplicationPresentationOptions, NSScreen, NSWindow,
        NSWindowCollectionBehavior,
    };

    pub fn measure(d: &mut Display) {
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        let screens = NSScreen::screens(mtm);
        let Some(first) = screens.firstObject() else {
            return;
        };
        let top = first.frame().size.height;
        for i in 0..screens.count() {
            let screen = screens.objectAtIndex(i);
            let f = screen.frame();
            if (f.origin.x * d.scale - d.x as f64).abs() > 1.0
                || ((top - f.origin.y - f.size.height) * d.scale - d.y as f64).abs() > 1.0
            {
                continue;
            }
            d.name = screen.localizedName().to_string();
            let safe = screen.safeAreaInsets().top;
            if safe > 0.0 {
                let left = screen.auxiliaryTopLeftArea().size.width;
                let right = screen.auxiliaryTopRightArea().size.width;
                if left > 0.0 && right > 0.0 {
                    d.cutout = (f.size.width - left - right).ceil() as u32;
                    d.inset = safe.ceil() as u32;
                }
            }
            break;
        }
    }
    pub fn fullscreen(_: &Monitor) -> bool {
        MainThreadMarker::new().is_some_and(|mtm| {
            NSApplication::sharedApplication(mtm)
                .currentSystemPresentationOptions()
                .contains(NSApplicationPresentationOptions::FullScreen)
        })
    }
    pub fn place(window: &WebviewWindow, f: Frame, d: &Display) -> Result<(), String> {
        let mtm = MainThreadMarker::new().ok_or("AppKit requires the main thread")?;
        let first = NSScreen::screens(mtm)
            .firstObject()
            .ok_or("Display unavailable")?;
        let ptr = window.ns_window().map_err(|e| e.to_string())?;
        // Tauri owns this NSWindow for the duration of the main-thread callback.
        let native = unsafe { &*ptr.cast::<NSWindow>() };
        let mut bounds = native.frame();
        bounds.origin.x = f.x as f64 / d.scale;
        bounds.origin.y = first.frame().size.height - (f.y + f.height) as f64 / d.scale;
        bounds.size.width = f.width as f64 / d.scale;
        bounds.size.height = f.height as f64 / d.scale;
        native.setFrame_display(bounds, true);
        Ok(())
    }
    pub fn prepare(window: &WebviewWindow) -> Result<(), String> {
        let _mtm = MainThreadMarker::new().ok_or("AppKit requires the main thread")?;
        let ptr = window.ns_window().map_err(|e| e.to_string())?;
        // Borrow only while the webview is alive on the AppKit thread.
        let native = unsafe { &*ptr.cast::<NSWindow>() };
        native.setLevel(25);
        native.setHidesOnDeactivate(false);
        native.setCollectionBehavior(
            NSWindowCollectionBehavior::CanJoinAllSpaces
                | NSWindowCollectionBehavior::FullScreenAuxiliary
                | NSWindowCollectionBehavior::Stationary
                | NSWindowCollectionBehavior::IgnoresCycle,
        );
        Ok(())
    }
}
#[cfg(target_os = "macos")]
pub use mac::*;

#[cfg(not(target_os = "macos"))]
pub fn measure(_: &mut Display) {}
#[cfg(not(target_os = "macos"))]
pub fn prepare(window: &WebviewWindow) -> Result<(), String> {
    window.set_always_on_top(true).map_err(|e| e.to_string())
}

#[cfg(windows)]
pub fn fullscreen(m: &Monitor) -> bool {
    use windows::Win32::{Foundation::RECT, UI::WindowsAndMessaging::*};
    let mut rect = RECT::default();
    // Read only foreground bounds, excluding the desktop and shell.
    unsafe {
        let active = GetForegroundWindow();
        if active.0.is_null()
            || active == GetDesktopWindow()
            || active == GetShellWindow()
            || GetWindowRect(active, &mut rect).is_err()
        {
            return false;
        }
    }
    let p = m.position();
    let s = m.size();
    rect.left <= p.x
        && rect.top <= p.y
        && rect.right >= p.x + s.width as i32
        && rect.bottom >= p.y + s.height as i32
}
#[cfg(windows)]
pub fn place(window: &WebviewWindow, f: Frame, host: Frame) -> Result<(), String> {
    use windows::Win32::{
        Foundation::{HWND, RECT},
        Graphics::Gdi::*,
        UI::WindowsAndMessaging::*,
    };
    let hwnd = HWND(window.hwnd().map_err(|e| e.to_string())?.0);
    // The webview animates inside this stable host. Only the top edge needs
    // the extra shoulder area, leaving the sides click-through.
    unsafe {
        let mut rect = RECT::default();
        if GetWindowRect(hwnd, &mut rect).is_err()
            || (
                rect.left,
                rect.top,
                rect.right - rect.left,
                rect.bottom - rect.top,
            ) != (host.x, host.y, host.width, host.height)
        {
            SetWindowPos(
                hwnd,
                None,
                host.x,
                host.y,
                host.width,
                host.height,
                SWP_NOACTIVATE | SWP_NOZORDER | SWP_NOCOPYBITS,
            )
            .map_err(|e| e.to_string())?;
        }
        let r = f.radius.min(f.height / 2).min(f.width / 2);
        let left = f.x - host.x;
        let region = CreateRoundRectRgn(left, -r, left + f.width + 1, f.height + 1, 2 * r, 2 * r);
        if region.0.is_null() {
            return Err("Could not create overlay region".into());
        }
        if left > 0 {
            let top = CreateRectRgn(0, 0, host.width, (left * 2).min(host.height / 2));
            if !top.0.is_null() {
                let _ = CombineRgn(Some(region), Some(region), Some(top), RGN_OR);
                let _ = DeleteObject(top.into());
            }
        }
        // Windows takes ownership only on success.
        if SetWindowRgn(hwnd, Some(region), true) == 0 {
            let _ = DeleteObject(region.into());
            return Err("Could not apply overlay region".into());
        }
    }
    Ok(())
}

#[cfg(not(any(windows, target_os = "macos")))]
pub fn fullscreen(_: &Monitor) -> bool {
    false
}
#[cfg(not(any(windows, target_os = "macos")))]
pub fn place(window: &WebviewWindow, f: Frame, _: &Display) -> Result<(), String> {
    window
        .set_size(tauri::PhysicalSize::new(f.width as u32, f.height as u32))
        .map_err(|e| e.to_string())?;
    window
        .set_position(tauri::PhysicalPosition::new(f.x, f.y))
        .map_err(|e| e.to_string())
}

#[cfg(feature = "smoke")]
pub fn on_top(window: &WebviewWindow) -> bool {
    #[cfg(target_os = "macos")]
    {
        // NSStatusWindowLevel is higher than the floating level queried by Tao.
        objc2::MainThreadMarker::new().is_some()
            && window
                .ns_window()
                .is_ok_and(|ptr| unsafe { (&*ptr.cast::<objc2_app_kit::NSWindow>()).level() >= 25 })
    }
    #[cfg(not(target_os = "macos"))]
    window.is_always_on_top().unwrap_or(false)
}
