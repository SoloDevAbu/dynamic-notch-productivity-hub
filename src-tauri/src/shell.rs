use crate::{
    config::{self, Settings},
    geometry, platform, publish, snapshot, update, Snapshot, State,
};
use tauri::{menu::MenuBuilder, tray::TrayIconBuilder, AppHandle, Emitter, Manager};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_global_shortcut::GlobalShortcutExt;

pub fn settings(app: &AppHandle) {
    // Creating WebView2 from a synchronous window callback can deadlock.
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        static CREATING: std::sync::Mutex<()> = std::sync::Mutex::new(());
        let Ok(_guard) = CREATING.lock() else { return };
        let win = app.get_webview_window("settings").or_else(|| {
            let config = app
                .config()
                .app
                .windows
                .iter()
                .find(|w| w.label == "settings")?;
            tauri::WebviewWindowBuilder::from_config(&app, config)
                .ok()?
                .build()
                .ok()
        });
        let Some(win) = win else {
            let _ = app.emit_to("main", "hub-warning", "Settings window unavailable");
            return;
        };
        if win.current_monitor().ok().flatten().is_none() {
            let _ = win.center();
        }
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    });
}

pub fn action(app: &AppHandle, id: &str) {
    let s = snapshot(app).settings;
    let change = match id {
        "settings" => return settings(app),
        "quit" => return app.exit(0),
        "restart" => app.restart(),
        "enable" => Some(serde_json::json!({"enabled":!s.enabled})),
        "startup" => Some(serde_json::json!({"startup":!s.startup})),
        "expand" | "show" if !s.enabled => Some(serde_json::json!({"enabled":true})),
        "toggle" if !s.enabled => return settings(app),
        _ => None,
    };
    if let Some(changes) = change {
        if let Err(error) = update(app.clone(), changes) {
            settings(app);
            let _ = app.emit("problem", error);
            return;
        }
    }
    if matches!(id, "show" | "hide" | "expand" | "toggle") {
        let _ = app.emit_to("main", "action", id);
    }
}

pub fn chord(n: u8) -> String {
    format!("CommandOrControl+Alt+Shift+{n}")
}
pub fn apply(app: &AppHandle, old: &Settings, next: &Settings) -> Result<(), String> {
    let keys = app.global_shortcut();
    for n in next
        .bindings
        .values()
        .filter(|n| !old.bindings.values().any(|v| v == *n))
    {
        let key = chord(*n);
        if !keys.is_registered(key.as_str()) {
            keys.register(key.as_str())
                .map_err(|_| "Studio shortcut unavailable")?;
        }
    }
    for n in old
        .bindings
        .values()
        .filter(|n| !next.bindings.values().any(|v| v == *n))
    {
        let key = chord(*n);
        if keys.is_registered(key.as_str()) {
            keys.unregister(key.as_str())
                .map_err(|_| "Could not release shortcut")?;
        }
    }
    if old.keyboard != next.keyboard || old.shortcut != next.shortcut {
        let shortcuts = app.global_shortcut();
        if next.keyboard && !shortcuts.is_registered(next.shortcut.as_str()) {
            shortcuts
                .register(next.shortcut.as_str())
                .map_err(|e| format!("Shortcut unavailable: {e}"))?;
        }
        if old.keyboard && shortcuts.is_registered(old.shortcut.as_str()) {
            shortcuts
                .unregister(old.shortcut.as_str())
                .map_err(|e| e.to_string())?;
        }
    }
    if old.startup != next.startup {
        let launch = app.autolaunch();
        if next.startup {
            launch.enable()
        } else {
            launch.disable()
        }
        .map_err(|e| format!("Startup setting failed: {e}"))?;
    }
    if old.tray != next.tray {
        app.tray_by_id("hub")
            .ok_or("Tray unavailable")?
            .set_visible(next.tray)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn setup(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let mut diagnostic = String::new();
    let mut s = if cfg!(feature = "smoke") {
        Settings::default()
    } else {
        config::load(app).unwrap_or_else(|e| {
            diagnostic = e;
            Settings::default()
        })
    };
    crate::mark("preferences");
    s.bindings.retain(|_, n| {
        let ok = app.global_shortcut().register(chord(*n).as_str()).is_ok();
        if !ok {
            diagnostic = "Studio shortcut unavailable".into();
        }
        ok
    });
    s.startup = app.autolaunch().is_enabled().unwrap_or(false);
    if s.keyboard {
        if let Err(e) = app.global_shortcut().register(s.shortcut.as_str()) {
            s.keyboard = false;
            s.tray = true;
            diagnostic = format!("Shortcut unavailable: {e}");
        }
    }
    let main = app.get_webview_window("main").ok_or("Missing overlay")?;
    platform::prepare(&main)?;
    let environment = geometry::inspect(app, &s, diagnostic)?;
    app.manage(State::new(Snapshot {
        settings: s.clone(),
        environment,
    }));
    let menu = MenuBuilder::new(app)
        .text("show", "Show notch")
        .text("hide", "Hide notch")
        .text("expand", "Expand notch")
        .text("settings", "Open settings…")
        .separator()
        .text("enable", "Toggle notch")
        .text("startup", "Toggle launch at startup")
        .separator()
        .text("restart", "Restart")
        .text("quit", "Quit Dynamic Notch")
        .build()?;
    let tray = TrayIconBuilder::with_id("hub")
        .icon(app.default_window_icon().ok_or("Missing icon")?.clone())
        .tooltip("Dynamic Notch")
        .menu(&menu)
        .on_menu_event(|app, e| action(app, e.id().as_ref()))
        .build(app)?;
    tray.set_visible(s.tray)?;
    let handle = app.clone();
    // Tauri has no portable display topology or foreground full-screen event.
    // Coalesce wake and display changes, and avoid any webview work on unchanged samples.
    std::thread::spawn(move || loop {
        std::thread::sleep(std::time::Duration::from_secs(3));
        crate::hub::expire_images(&handle);
        let app = handle.clone();
        let (done, ack) = std::sync::mpsc::sync_channel::<()>(0);
        if handle
            .run_on_main_thread(move || {
                // Dropping the sender on any return acknowledges this inspection.
                let _done = done;
                let old = snapshot(&app);
                if !old.settings.enabled
                    && !app
                        .get_webview_window("settings")
                        .is_some_and(|w| w.is_visible().unwrap_or(false))
                {
                    return;
                }
                if let Ok(environment) =
                    geometry::inspect(&app, &old.settings, old.environment.diagnostic.clone())
                {
                    if environment != old.environment {
                        publish(&app, Snapshot { environment, ..old })
                    }
                }
            })
            .is_err()
        {
            break;
        }
        let _ = ack.recv();
    });
    Ok(())
}
