#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]
mod config;
mod geometry;
mod hub;
mod platform;
mod shell;

use config::Settings;
use geometry::Environment;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

// Only the disposable release harness opts into local, numeric startup marks.
static START: std::sync::OnceLock<std::time::Instant> = std::sync::OnceLock::new();
fn mark(stage: &'static str) {
    if let Some(start) = START.get() {
        use std::io::Write;
        let _ = writeln!(
            std::io::stderr().lock(),
            "NOTCH_STAGE {stage} {}",
            start.elapsed().as_millis()
        );
    }
}
#[tauri::command]
fn rendered(window: WebviewWindow, evaluation: u32, mount: u32, frame: u32) {
    if START.get().is_some() && window.label() == "main" {
        use std::io::Write;
        let _ = writeln!(std::io::stderr().lock(),"NOTCH_STAGE evaluation {evaluation}\nNOTCH_STAGE mount {mount}\nNOTCH_STAGE frame {frame}");
        mark("interactive");
    }
}
#[derive(serde::Serialize)]
struct Bootstrap {
    #[serde(flatten)]
    snapshot: Snapshot,
    profiling: bool,
}
#[derive(Clone, serde::Serialize)]
struct Snapshot {
    settings: Settings,
    environment: Environment,
}
type State = Mutex<Snapshot>;

fn snapshot(app: &AppHandle) -> Snapshot {
    app.state::<State>().lock().unwrap().clone()
}
#[tauri::command]
fn bootstrap(app: AppHandle) -> Bootstrap {
    mark("bootstrap");
    Bootstrap {
        snapshot: snapshot(&app),
        profiling: START.get().is_some(),
    }
}

fn publish(app: &AppHandle, next: Snapshot) {
    *app.state::<State>().lock().unwrap() = next.clone();
    let _ = app.emit("preferences", next);
}

#[tauri::command]
fn update(app: AppHandle, changes: serde_json::Value) -> Result<Settings, String> {
    apply_changes(app, changes, false)
}
fn apply_changes(
    app: AppHandle,
    changes: serde_json::Value,
    backup: bool,
) -> Result<Settings, String> {
    let old = snapshot(&app);
    let mut json = serde_json::to_value(&old.settings).map_err(|e| e.to_string())?;
    let fields = changes.as_object().ok_or("Expected preference changes")?;
    json.as_object_mut().unwrap().extend(fields.clone());
    let next: Settings = serde_json::from_value(json).map_err(|e| e.to_string())?;
    next.validate()?;
    let environment = geometry::inspect(&app, &next, String::new())?;
    if backup {
        next.check_import(&old.settings)?;
        config::before_import(&app, Some(&old.settings))?;
    }
    if let Err(error) =
        shell::apply(&app, &old.settings, &next).and_then(|()| config::save(&app, &next))
    {
        let _ = shell::apply(&app, &next, &old.settings);
        return Err(error);
    }
    publish(
        &app,
        Snapshot {
            settings: next.clone(),
            environment,
        },
    );
    if old.settings.enabled != next.enabled
        || old.settings.disabled != next.disabled
        || old.settings.hidden != next.hidden
    {
        tauri::async_runtime::spawn_blocking(move || {
            hub::live::refresh(&app);
            hub::personal::refresh(&app);
        });
    }
    Ok(next)
}

#[tauri::command]
fn transfer_settings(
    app: AppHandle,
    changes: Option<serde_json::Value>,
) -> Result<Settings, String> {
    if let Some(fields) = changes {
        if !fields.is_object()
            || [
                "startup", "enabled", "display", "tray", "shortcut", "keyboard", "drag", "virtual",
                "version",
            ]
            .iter()
            .any(|k| fields.get(*k).is_some())
        {
            return Err("Unsupported configuration".into());
        }
        apply_changes(app, fields, true)
    } else {
        let saved = config::before_import(&app, None)?;
        update(
            app,
            serde_json::to_value(saved).map_err(|_| "Backup unavailable")?,
        )
    }
}
#[tauri::command]
fn resize(
    window: WebviewWindow,
    width: f64,
    height: f64,
    radius: f64,
    external: bool,
    visible: bool,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Overlay only".into());
    }
    let app = window.app_handle();
    let state = app.state::<State>();
    let s = state.lock().unwrap();
    if !visible
        || !s.settings.enabled
        || (s.settings.fullscreen == "hide" && s.environment.fullscreen)
    {
        drop(s);
        return window.hide().map_err(|e| e.to_string());
    }
    let d = s.environment.selected.clone();
    #[cfg(windows)]
    let overlay = d.windows_overlay(&s.settings, width, height, radius, external)?;
    #[cfg(not(windows))]
    let host = {
        let frame = d.frame(&s.settings, width, height, radius)?;
        if external {
            d.with_shoulders(frame)
        } else {
            frame
        }
    };
    drop(s);
    #[cfg(windows)]
    platform::place(&window, overlay)?;
    #[cfg(not(windows))]
    platform::place(&window, host, &d)?;
    if !window.is_visible().unwrap_or(false) {
        window.show().map_err(|e| e.to_string())?;
        mark("shown");
    }
    Ok(())
}

#[tauri::command]
fn open_settings(app: AppHandle) {
    shell::settings(&app)
}
#[tauri::command]
fn interactive(window: WebviewWindow, active: bool) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Overlay only".into());
    }
    window.set_focusable(active).map_err(|e| e.to_string())?;
    if active {
        window.set_focus().map_err(|e| e.to_string())?
    }
    Ok(())
}

// The test build reads the actual HWND and input region, not just the
// bounds requested by JS. No additional command ships in the application.
#[cfg(feature = "smoke")]
#[tauri::command]
fn smoke_bounds(window: WebviewWindow) -> Result<Option<[i32; 7]>, String> {
    if window.label() != "main" {
        return Err("Overlay only".into());
    }
    #[cfg(windows)]
    {
        use windows::Win32::{
            Foundation::{HWND, RECT},
            Graphics::Gdi::{GetWindowRgnBox, RGN_ERROR},
            UI::WindowsAndMessaging::GetWindowRect,
        };
        let hwnd = HWND(window.hwnd().map_err(|e| e.to_string())?.0);
        let mut host = RECT::default();
        let mut region = RECT::default();
        // Both calls write to stack-owned RECTs while the overlay is alive.
        unsafe {
            GetWindowRect(hwnd, &mut host).map_err(|e| e.to_string())?;
            if GetWindowRgnBox(hwnd, &mut region) == RGN_ERROR {
                return Err("Overlay has no region".into());
            }
        }
        Ok(Some([
            host.left,
            host.top,
            host.right,
            host.bottom,
            region.left,
            region.right,
            region.bottom,
        ]))
    }
    #[cfg(not(windows))]
    Ok(None)
}

#[cfg(feature = "smoke")]
#[tauri::command]
fn smoke_passed(window: WebviewWindow, failure: Option<String>) {
    if let Some(failure) = failure {
        eprintln!("Error: native smoke check failed {failure}");
        window.app_handle().exit(1);
        return;
    }
    println!(
        "Overlay {:?}, top={}, visible={:?}, decorated={:?}, position={:?}, scale={:?}",
        window.inner_size(),
        platform::on_top(&window),
        window.is_visible(),
        window.is_decorated(),
        window.outer_position(),
        window.scale_factor()
    );
    #[cfg(windows)]
    let caption_hidden = window.hwnd().is_ok_and(|hwnd| {
        use windows::Win32::{Foundation::HWND, UI::WindowsAndMessaging::*};
        // Check the actual native style after focus and visibility changes.
        unsafe { GetWindowLongW(HWND(hwnd.0), GWL_STYLE) as u32 & (WS_CAPTION | WS_SYSMENU).0 == 0 }
    });
    #[cfg(not(windows))]
    let caption_hidden = true;
    let ok = caption_hidden
        && window.label() == "main"
        && window.is_visible().unwrap_or(false)
        && platform::on_top(&window)
        && !window.is_decorated().unwrap_or(true)
        && window
            .inner_size()
            .is_ok_and(|s| s.width >= 370 && s.height >= 240)
        && window.app_handle().tray_by_id("hub").is_some();
    if !ok {
        eprintln!("Overlay validation failed");
        window.app_handle().exit(1);
        return;
    }
    shell::settings(window.app_handle());
    let handle = window.app_handle().clone();
    std::thread::spawn(move || {
        let mut opened = 0;
        let mut closing = false;
        for _ in 0..400 {
            let window = handle.get_webview_window("settings");
            if closing && window.is_none() {
                closing = false;
                shell::settings(&handle);
            } else if !closing {
                if let Some(w) = window.filter(|w| w.is_visible().unwrap_or(false)) {
                    opened += 1;
                    if opened == 3 {
                        println!("Native check passed");
                        handle.exit(0);
                        return;
                    }
                    closing = true;
                    let _ = w.close();
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
        eprintln!("Settings did not open");
        handle.exit(1);
    });
}

#[cfg(feature = "smoke")]
struct SmokePreferences(tempfile::TempDir);

fn main() {
    if std::env::var("NOTCH_PROFILE_STARTUP").as_deref() == Ok("1") {
        let _ = START.set(std::time::Instant::now());
        mark("main");
    }
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            shell::settings(app)
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, key, event| {
                    if event.state == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                        let settings = snapshot(app).settings;
                        if settings
                            .shortcut
                            .parse::<tauri_plugin_global_shortcut::Shortcut>()
                            .is_ok_and(|k| k == *key)
                        {
                            shell::action(app, "toggle");
                        } else if let Some((id, _)) = settings.bindings.iter().find(|(_, n)| {
                            shell::chord(**n)
                                .parse::<tauri_plugin_global_shortcut::Shortcut>()
                                .is_ok_and(|k| k == *key)
                        }) {
                            if settings.enabled {
                                let _ = app.emit_to("main", "quick-action", id);
                            }
                        } else if !hub::personal::shortcut(app, *key) && settings.enabled {
                            hub::utilities::shortcut(app, *key);
                        }
                    }
                })
                .build(),
        )
        .on_page_load(|view, payload| {
            if view.label() == "main" {
                match payload.event() {
                    tauri::webview::PageLoadEvent::Started => mark("navigation"),
                    tauri::webview::PageLoadEvent::Finished => mark("loaded"),
                }
            }
            #[cfg(feature = "smoke")]
            if view.label() == "main"
                && matches!(payload.event(), tauri::webview::PageLoadEvent::Finished)
            {
                view.eval(include_str!("smoke.js"))
                    .expect("inject native smoke check");
            }
        })
        .setup(|app| {
            mark("setup");
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            #[cfg(feature = "smoke")]
            app.manage(SmokePreferences(tempfile::tempdir()?));
            shell::setup(app.handle())?;
            mark("shell");
            hub::setup(app.handle());
            mark("services");
            #[cfg(feature = "smoke")]
            {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(35));
                    eprintln!("Native UI check timed out");
                    handle.exit(1)
                });
            }
            Ok(())
        })
        // Wry routes each drop to either the window or the webview, depending
        // on the host. Keep filesystem access on the native side in both cases.
        .on_webview_event(|view, event| {
            if let tauri::WebviewEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event {
                if view.label() == "main" {
                    hub::dropped(view.app_handle(), paths);
                }
            }
        })
        .on_window_event(|window, event| match event {
            tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. })
                if window.label() == "main" =>
            {
                hub::dropped(window.app_handle(), paths)
            }
            tauri::WindowEvent::Focused(false) if window.label() == "main" => {
                let _ = window.emit("action", "outside");
            }
            _ => {}
        });
    #[cfg(feature = "smoke")]
    let builder = builder.invoke_handler(tauri::generate_handler![
        hub::productivity,
        hub::tools::file_tools,
        hub::live::live_action,
        hub::personal::personal,
        hub::utilities::utility,
        bootstrap,
        rendered,
        transfer_settings,
        update,
        resize,
        interactive,
        open_settings,
        smoke_bounds,
        smoke_passed
    ]);
    #[cfg(not(feature = "smoke"))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        hub::productivity,
        hub::tools::file_tools,
        hub::live::live_action,
        hub::personal::personal,
        hub::utilities::utility,
        bootstrap,
        rendered,
        transfer_settings,
        update,
        resize,
        interactive,
        open_settings
    ]);
    mark("builder");
    let application = builder
        .build(tauri::generate_context!())
        .expect("launch Dynamic Notch");
    mark("plugins");
    application.run(|_app, _event| {
        #[cfg(target_os = "macos")]
        if matches!(_event, tauri::RunEvent::Reopen { .. }) {
            shell::settings(_app)
        }
    });
}
