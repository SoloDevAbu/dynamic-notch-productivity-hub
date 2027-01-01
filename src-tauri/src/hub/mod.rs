mod backup;
mod clipboard;
mod db;
mod files;
mod launcher;
pub mod live;
mod monitor;
#[cfg(windows)]
mod packaged;
pub mod personal;
mod timer;
pub mod tools;
pub mod utilities;
use db::*;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    path::PathBuf,
    sync::{Mutex, MutexGuard},
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::GlobalShortcutExt;
type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;

struct Hub {
    db: Mutex<Option<Db>>,
    watch: Mutex<Option<clipboard_rs::WatcherShutdown>>,
}
fn db(app: &AppHandle) -> Result<MutexGuard<'_, Option<Db>>> {
    app.try_state::<Hub>()
        .ok_or("Initializing")?
        .inner()
        .db
        .lock()
        .map_err(|_| "Storage unavailable".into())
}
trait Storage {
    fn store(&mut self) -> Result<&mut Db>;
}
impl Storage for Option<Db> {
    fn store(&mut self) -> Result<&mut Db> {
        self.as_mut().ok_or("Storage unavailable".into())
    }
}
// Reuse the display worker. Never wait on an active decoder from the UI thread.
static IMAGE_IDLE: Mutex<Option<std::time::Instant>> = Mutex::new(None);
fn image_access() {
    *IMAGE_IDLE.lock().unwrap() = Some(std::time::Instant::now());
}
pub fn expire_images(app: &AppHandle) {
    let mut last = IMAGE_IDLE.lock().unwrap();
    if last.is_some_and(|t| t.elapsed() >= Duration::from_secs(120)) {
        files::expire_previews();
        if let Some(rt) = app.try_state::<utilities::Runtime>() {
            if let Ok(mut icons) = rt.icons.try_lock() {
                icons.clear();
            }
        }
        *last = None;
    }
}
pub fn setup(app: &AppHandle) {
    let root = if cfg!(feature = "smoke") {
        Some(std::env::temp_dir().join(id()))
    } else {
        app.path()
            .app_local_data_dir()
            .ok()
            .map(|p| p.join("productivity"))
    };
    let mut storage = root.and_then(|path| Db::open(path).ok());
    crate::mark("database");
    let mut watch = None;
    if let Some(d) = storage.as_mut() {
        #[cfg(feature = "smoke")]
        {
            let fixture = tempfile::tempdir().expect("temporary tools fixture");
            let image = fixture.path().join("Fixture.png");
            image::RgbImage::new(16, 8)
                .save(&image)
                .expect("fixture image");
            d.add(&image).expect("fixture shelf reference");
            app.manage(fixture);
        }
        let p = &mut d.prefs;
        if p.notes.shortcut != "Off"
            && app
                .global_shortcut()
                .register(p.notes.shortcut.as_str())
                .is_err()
        {
            p.notes.shortcut = "Off".into()
        }
        match clipboard::watch(app, &p.clipboard) {
            Ok(w) => watch = w,
            Err(_) => p.clipboard.paused = true,
        }
    }
    app.manage(Hub {
        db: Mutex::new(storage),
        watch: Mutex::new(watch),
    });
    app.manage(tools::Runtime::default());
    live::setup(app);
    let _ = utilities::setup(app);
    personal::setup(app);
    let handle = app.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(3600));
        if db(&handle).and_then(|mut d| d.store()?.clean()).is_ok() {
            let _ = handle.emit("hub-changed", "all");
        }
    });
}
pub fn dropped(app: &AppHandle, paths: &[PathBuf]) {
    let settings = crate::snapshot(app).settings;
    if !settings.drag
        || !settings.enabled
        || settings
            .disabled
            .iter()
            .chain(&settings.hidden)
            .any(|s| s == "shelf")
    {
        return;
    }
    // Explorer can supply extended local drive paths. Strip the prefix only
    // when safe. Network shares and device paths still fail the local check.
    let paths = paths
        .iter()
        .map(|path| dunce::simplified(path).to_owned())
        .collect();
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        match db(&handle).and_then(|mut d| d.store()?.add_many(paths)) {
            Ok(data) => {
                let _ = handle.emit_to("main", "files-added", data);
            }
            Err(_) => {
                let _ = handle.emit("hub-warning", "Could not add files");
            }
        }
    });
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase", deny_unknown_fields)]
pub enum Request {
    Preferences,
    Backup {
        restore: bool,
    },
    Configure {
        module: Module,
        changes: Value,
    },
    Usage,
    Clean,
    Pick {
        folders: bool,
    },
    List {
        module: Module,
        q: String,
        kind: String,
        offset: u32,
    },
    Pin {
        module: Module,
        id: String,
    },
    Remove {
        module: Module,
        id: Option<String>,
        all: bool,
    },
    Copy {
        module: Module,
        id: String,
    },
    File {
        id: String,
        action: String,
    },
    Preview {
        module: Module,
        id: String,
        large: bool,
    },
    Note {
        id: String,
    },
    Save {
        id: String,
        title: String,
        body: String,
        markdown: bool,
    },
    Export {
        id: Option<String>,
        markdown: bool,
    },
}
fn configure(app: &AppHandle, module: Module, changes: Value) -> Result<Value> {
    let state = app.state::<Hub>();
    let mut guard = state.watch.lock().map_err(|_| "Settings unavailable")?;
    let old = db(app)?.store()?.prefs.clone();
    let mut data = serde_json::to_value(&old)?;
    data[module.table()]
        .as_object_mut()
        .unwrap()
        .extend(changes.as_object().ok_or("Invalid change")?.clone());
    let next: Preferences = serde_json::from_value(data.clone())?;
    next.validate()?;
    let keys = app.global_shortcut();
    let before = old.notes.shortcut.as_str();
    let after = next.notes.shortcut.as_str();
    let restart = old.clipboard.active() != next.clipboard.active()
        || old.clipboard.interval != next.clipboard.interval;
    let watcher = if restart {
        clipboard::watch(app, &next.clipboard)?
    } else {
        None
    };
    if after != before && after != "Off" {
        keys.register(after)?;
    }
    if let Err(e) = db(app)?.store()?.configure(next.clone()) {
        if after != before && after != "Off" {
            let _ = keys.unregister(after);
        }
        return Err(e);
    }
    if restart {
        db(app)?.store()?.echo = None;
        *guard = watcher;
    }
    if after != before && before != "Off" {
        keys.unregister(before)?;
    }
    db(app)?.store()?.expire()?;
    app.emit("hub-preferences", &next)?;
    Ok(data)
}
fn run(app: &AppHandle, request: Request) -> Result<Value> {
    use Request::*;
    match request {
        Backup { restore } => return backup::run(app, restore),
        Configure { module, changes } => return configure(app, module, changes),
        Pick { folders } => {
            // A native owner keeps the modal picker above the topmost overlay.
            let owner = app
                .get_webview_window("main")
                .ok_or("Shelf window unavailable")?;
            let dialog = app.dialog().file().set_parent(&owner);
            let paths = if folders {
                dialog.blocking_pick_folders()
            } else {
                dialog.blocking_pick_files()
            };
            let Some(paths) = paths else {
                return Ok(Value::Null);
            };
            return db(app)?.store()?.add_many(
                paths
                    .into_iter()
                    .filter_map(|p| p.into_path().ok())
                    .collect(),
            );
        }
        File { id, action } => {
            let path = db(app)?.store()?.path(&id)?;
            files::transfer(app, &action, path)?;
        }
        Preview { module, id, large } => {
            let path = match module {
                Module::Shelf => db(app)?.store()?.path(&id)?,
                Module::Clipboard => {
                    let mut lock = db(app)?;
                    let d = lock.store()?;
                    let kind: String =
                        d.sql
                            .query_row("SELECT kind FROM clipboard WHERE id=?1", [&id], |r| {
                                r.get(0)
                            })?;
                    if kind != "image" {
                        return Ok(json!(d.sql.query_row(
                            "SELECT body FROM clipboard WHERE id=?1",
                            [id],
                            |r| r.get::<_, String>(0)
                        )?));
                    }
                    d.object(&id)?.join("image.png")
                }
                _ => return Err("Invalid preview".into()),
            };
            if matches!(module, Module::Shelf) && !large {
                return files::shelf_thumbnail(path);
            }
            return files::thumbnail(path, large);
        }
        Export { id, markdown } => {
            if let Some(key) = id {
                let note = db(app)?.store()?.note(&key)?;
                let ext = if markdown { "md" } else { "txt" };
                let Some(path) = app
                    .dialog()
                    .file()
                    .set_file_name(format!("Note.{ext}"))
                    .add_filter("Note", &[ext])
                    .blocking_save_file()
                else {
                    return Ok(json!(false));
                };
                files::export(
                    &path.into_path()?,
                    note["body"].as_str().unwrap_or_default(),
                )?;
            } else {
                let Some(path) = app.dialog().file().blocking_pick_folder() else {
                    return Ok(json!(false));
                };
                let directory = path.into_path()?.join(format!("Notes-{}", now()));
                std::fs::create_dir(&directory)?;
                let mut lock = db(app)?;
                let d = lock.store()?;
                let mut statement = d
                    .sql
                    .prepare("SELECT title,body,markdown FROM notes ORDER BY created")?;
                let mut rows = statement.query([])?;
                let mut index = 0;
                while let Some(row) = rows.next()? {
                    index += 1;
                    let ext = if row.get::<_, bool>(2)? { "md" } else { "txt" };
                    files::export(
                        &directory.join(format!("Note-{index}.{ext}")),
                        &format!(
                            "{}\n\n{}",
                            row.get::<_, String>(0)?,
                            row.get::<_, String>(1)?
                        ),
                    )?;
                }
            }
            return Ok(json!(true));
        }
        other => {
            let mut guard = db(app)?;
            let d = guard.store()?;
            match other {
                Preferences => return Ok(serde_json::to_value(&d.prefs)?),
                Usage => return d.usage(),
                Clean => d.clean()?,
                List {
                    module,
                    q,
                    kind,
                    offset,
                } => return d.list(module, q, kind, offset),
                Pin { module, id } => {
                    d.sql.execute(
                        &format!(
                            "UPDATE {} SET pinned=NOT pinned WHERE id=?1",
                            module.table()
                        ),
                        [id],
                    )?;
                    d.expire()?;
                }
                Remove { module, id, all } => d.remove(module, id, all)?,
                Copy { module, id } => d.copy(module, &id)?,
                Note { id } => return d.note(&id),
                Save {
                    id,
                    title,
                    body,
                    markdown,
                } => d.save(&id, &title, &body, markdown)?,
                _ => unreachable!(),
            }
        }
    }
    Ok(Value::Null)
}
#[tauri::command]
pub async fn productivity(app: AppHandle, request: Request) -> std::result::Result<Value, String> {
    let message = match request {
        Request::Backup { .. } => {
            "Backup failed. Use a new filename or a valid backup up to 32 MiB."
        }
        Request::File { .. } => "File unavailable or action unsupported",
        Request::Configure { .. } => "Check preferences and shortcut availability",
        Request::Export { .. } => "Export failed. Choose a new filename",
        Request::Save { .. } => "Save failed. Check space and note size",
        Request::Copy { .. } => "Could not copy item",
        _ => "Local storage unavailable. Check disk space and permissions",
    };
    let changed = matches!(
        request,
        Request::Remove { .. }
            | Request::Clean
            | Request::Save { .. }
            | Request::Pick { .. }
            | Request::Pin { .. }
    );
    tauri::async_runtime::spawn_blocking(move || {
        let value = run(&app, request).map_err(|_| message.to_string())?;
        if changed {
            let _ = app.emit("hub-changed", "all");
        }
        Ok(value)
    })
    .await
    .map_err(|_| "Task failed".to_string())?
}

#[cfg(test)]
mod tests;

#[cfg(test)]
mod performance;
