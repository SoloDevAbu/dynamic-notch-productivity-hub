use super::*;
use rusqlite::OptionalExtension;
use std::sync::mpsc::{sync_channel, SyncSender};
use tauri_plugin_notification::NotificationExt;

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Options {
    pub launcher: Launcher,
    pub focus: Focus,
    pub system: Monitor,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Launcher {
    pub shortcut: String,
    pub discover: bool,
    pub recent: u32,
    pub fuzzy: bool,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Focus {
    pub shortcut: String,
    pub minutes: i64,
    pub short: i64,
    pub long: i64,
    pub rounds: u32,
    pub auto_break: bool,
    pub auto_focus: bool,
    pub notifications: bool,
    pub compact: bool,
    pub sound: bool,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Monitor {
    pub metrics: Vec<String>,
    pub compact: Vec<String>,
    pub alerts: Vec<String>,
    pub background: bool,
    pub notifications: bool,
    pub interval: u64,
    pub history: u32,
    pub cooldown: u64,
    pub cpu: u32,
    pub memory: u32,
    pub battery: u32,
    pub disk: u32,
}
impl Default for Options {
    fn default() -> Self {
        serde_json::from_str(include_str!("../../../src/utilities/defaults.json")).unwrap()
    }
}
impl Options {
    fn validate(&self) -> Result<()> {
        let f = &self.focus;
        let m = &self.system;
        let l = &self.launcher;
        let metrics = [
            "cpu",
            "memory",
            "disk",
            "network",
            "battery",
            "temperature",
            "gpu",
        ];
        if !matches!(
            l.shortcut.as_str(),
            "Off" | "CommandOrControl+Alt+Space" | "Alt+Shift+L" | "CommandOrControl+Shift+K"
        ) || !matches!(
            f.shortcut.as_str(),
            "Off" | "CommandOrControl+Alt+T" | "Alt+Shift+T" | "CommandOrControl+Shift+F"
        ) || l.recent > 50
            || !(1..=20).contains(&f.rounds)
            || [f.minutes, f.short, f.long]
                .iter()
                .any(|v| !(1..=180).contains(v))
            || !(1..=60).contains(&m.interval)
            || !(15..=600).contains(&m.history)
            || !(30..=86400).contains(&m.cooldown)
            || [m.cpu, m.memory, m.disk, m.battery]
                .iter()
                .any(|v| !(1..=100).contains(v))
            || m.metrics.len() > 7
            || m.compact.len() > 3
            || m.alerts.len() > 5
            || m.metrics
                .iter()
                .chain(&m.compact)
                .any(|k| !metrics.contains(&k.as_str()))
            || m.alerts.iter().any(|k| {
                !matches!(
                    k.as_str(),
                    "charging" | "battery" | "cpu" | "memory" | "disk"
                )
            })
        {
            return Err("Invalid preferences".into());
        }
        Ok(())
    }
    fn load(d: &Db) -> Result<Self> {
        let raw: Option<String> = d
            .sql
            .query_row(
                "SELECT value FROM preferences WHERE key='utilities'",
                [],
                |r| r.get(0),
            )
            .optional()?;
        let options: Self = raw
            .map(|s| serde_json::from_str(&s))
            .transpose()?
            .unwrap_or_default();
        options.validate()?;
        Ok(options)
    }
}
pub struct Runtime {
    pub options: Mutex<Options>,
    pub timer: Mutex<timer::Timer>,
    pub wake: SyncSender<()>,
    pub timer_visible: std::sync::atomic::AtomicBool,
    pub view: Mutex<monitor::View>,
    pub monitor: SyncSender<()>,
    pub icons: launcher::Icons,
    pub scan: Mutex<bool>,
}
pub fn alert(
    app: &AppHandle,
    id: &str,
    title: &str,
    priority: u8,
    notification: bool,
    sound: bool,
) {
    let _ = app.emit_to(
        "main",
        "activity",
        json!({"id":id,"title":title,"priority":priority,"progress":100,"duration":4500}),
    );
    if sound {
        let _ = app.emit_to("main", "chime", ());
    }
    if notification {
        desktop_alert(app, title);
    }
}
pub(super) fn desktop_alert(app: &AppHandle, title: &str) {
    if !cfg!(feature = "smoke") {
        let _ = app
            .notification()
            .builder()
            .title("Dynamic Notch")
            .body(title)
            .show();
    }
}
pub fn setup(app: &AppHandle) -> Result<()> {
    let (mut options, timer) = {
        let mut guard = db(app)?;
        let d = guard.store()?;
        let options = Options::load(d)?;
        let timer = timer::restore(d, &options.focus)?;
        (options, timer)
    };
    for shortcut in [&mut options.launcher.shortcut, &mut options.focus.shortcut] {
        if shortcut != "Off" && app.global_shortcut().register(shortcut.as_str()).is_err() {
            *shortcut = "Off".into()
        }
    }
    let (wake, tick) = sync_channel(1);
    let (monitor, sampling) = sync_channel(1);
    app.manage(Runtime {
        options: Mutex::new(options),
        timer: Mutex::new(timer),
        wake,
        timer_visible: Default::default(),
        view: Mutex::new(monitor::View::Hidden),
        monitor,
        icons: Mutex::default(),
        scan: Mutex::default(),
    });
    let handle = app.clone();
    std::thread::spawn(move || timer::worker(handle, tick));
    let handle = app.clone();
    std::thread::spawn(move || monitor::worker(handle, sampling));

    Ok(())
}
pub fn shortcut(app: &AppHandle, key: tauri_plugin_global_shortcut::Shortcut) {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let Some(rt) = handle.try_state::<Runtime>() else {
            return;
        };
        let p = rt.options.lock().unwrap().clone();
        let matches = |s: &str| {
            s.parse::<tauri_plugin_global_shortcut::Shortcut>()
                .is_ok_and(|k| k == key)
        };
        if matches(&p.launcher.shortcut) {
            let _ = handle.emit_to("main", "open-launcher", ());
        } else if matches(&p.focus.shortcut) {
            let _ = timer::update(&handle, Some((timer::Action::Toggle, None, None)));
        } else {
            let _ = handle.emit_to("main", "new-note", ());
        }
    });
}
fn configure(app: &AppHandle, section: &str, patch: Value) -> Result<Value> {
    let rt = app.state::<Runtime>();
    let mut prefs = rt.options.lock().unwrap();
    let mut value = serde_json::to_value(&*prefs)?;
    value
        .get_mut(section)
        .and_then(Value::as_object_mut)
        .ok_or("Unknown section")?
        .extend(patch.as_object().ok_or("Invalid settings")?.clone());
    let next: Options = serde_json::from_value(value.clone())?;
    next.validate()?;
    let scan = prefs.launcher.discover != next.launcher.discover;
    let (old, new) = if section == "launcher" {
        (&prefs.launcher.shortcut, &next.launcher.shortcut)
    } else {
        (&prefs.focus.shortcut, &next.focus.shortcut)
    };
    let keys = app.global_shortcut();
    if old != new && new != "Off" {
        keys.register(new.as_str())?;
    }
    let save = (|| -> Result<()> {
        let mut guard = db(app)?;
        let tx = guard.store()?.sql.transaction()?;
        tx.execute(
            "INSERT OR REPLACE INTO preferences VALUES('utilities',?1)",
            [value.to_string()],
        )?;
        if next.launcher.recent != prefs.launcher.recent {
            launcher::trim(&tx, next.launcher.recent)?;
        }
        tx.commit()?;
        Ok(())
    })();
    if let Err(e) = save {
        if old != new && new != "Off" {
            let _ = keys.unregister(new.as_str());
        }
        return Err(e);
    }
    if old != new && old != "Off" {
        let _ = keys.unregister(old.as_str());
    }
    *prefs = next;
    drop(prefs);
    if section == "system" {
        let _ = rt.monitor.try_send(());
    }
    app.emit("utility-settings", &value)?;
    if scan {
        launcher::refresh(app)?
    } else if section == "launcher" {
        app.emit("catalog-changed", ())?
    }
    Ok(value)
}
#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase", deny_unknown_fields)]
pub enum Command {
    Init,
    Settings {
        section: String,
        patch: Value,
    },
    Catalog,
    Launch {
        action: String,
        id: Option<String>,
        name: Option<String>,
        address: Option<String>,
    },
    Timer {
        action: timer::Action,
        mode: Option<timer::Mode>,
        seconds: Option<i64>,
    },
    Stats,
    ClearHistory,
    Observe {
        view: monitor::View,
        #[serde(default, rename = "timerVisible")]
        timer_visible: bool,
    },
}
fn run(app: &AppHandle, request: Command) -> Result<Value> {
    let rt = app.try_state::<Runtime>().ok_or("Storage unavailable")?;
    match request {
        Command::Init => {
            let prefs = rt.options.lock().unwrap().clone();
            let timer = rt.timer.lock().unwrap().clone();
            Ok(json!({"prefs":prefs,"timer":timer}))
        }
        Command::Settings { section, patch } => configure(app, &section, patch),
        Command::Catalog => {
            launcher::scan(app, false)?;
            launcher::catalog(db(app)?.store()?)
        }
        Command::Launch {
            action,
            id,
            name,
            address,
        } => launcher::command(app, action, id, name, address),
        Command::Timer {
            action,
            mode,
            seconds,
        } => timer::update(app, Some((action, mode, seconds))),
        Command::Stats => timer::stats(db(app)?.store()?),
        Command::ClearHistory => {
            db(app)?
                .store()?
                .sql
                .execute("DELETE FROM focus_history", [])?;
            app.emit("history-changed", ())?;
            Ok(Value::Null)
        }
        Command::Observe {
            view,
            timer_visible,
        } => {
            let mut previous = rt.view.lock().unwrap();
            if *previous != view {
                *previous = view;
                let _ = rt.monitor.try_send(());
            }
            if rt
                .timer_visible
                .swap(timer_visible, std::sync::atomic::Ordering::Relaxed)
                != timer_visible
            {
                let _ = rt.wake.try_send(());
            }
            Ok(Value::Null)
        }
    }
}
#[tauri::command]
pub async fn utility(app: AppHandle, request: Command) -> std::result::Result<Value, String> {
    let message = match request {
        Command::Launch { .. } => "Shortcut unavailable or invalid",
        Command::Settings { .. } => "Check settings and shortcut availability",
        Command::Timer { .. } => "Timer change unavailable",
        _ => "Utility unavailable",
    };
    tauri::async_runtime::spawn_blocking(move || {
        run(&app, request).map_err(|_| message.to_string())
    })
    .await
    .map_err(|_| "Task failed".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn upgrade_v2_and_recover_preferences() -> Result<()> {
        let root = tempfile::tempdir()?;
        let sql = rusqlite::Connection::open(root.path().join("hub.sqlite"))?;
        sql.execute_batch(include_str!("schema.sql"))?;
        sql.execute_batch(include_str!("search.sql"))?;
        sql.execute(
            "INSERT INTO notes VALUES ('previous','title','kept',0,0,1,2)",
            [],
        )?;
        drop(sql);
        let db = Db::open(root.path().into())?;
        let previous: String =
            db.sql
                .query_row("SELECT body FROM notes WHERE id='previous'", [], |r| {
                    r.get(0)
                })?;
        assert_eq!(previous, "kept");
        let mut p = Options::load(&db)?;
        p.focus.minutes = 33;
        p.launcher.recent = 0;
        p.system.background = true;
        db.sql.execute(
            "INSERT INTO preferences VALUES ('utilities',?1)",
            [serde_json::to_string(&p)?],
        )?;
        drop(db);
        let db = Db::open(root.path().into())?;
        let mut restored = Options::load(&db)?;
        assert_eq!(restored.focus.minutes, 33);
        assert_eq!(restored.launcher.recent, 0);
        assert!(restored.system.background);
        restored.system.interval = 0;
        assert!(restored.validate().is_err());
        restored.system.interval = 2;
        restored.focus.shortcut = "unexpected".into();
        assert!(restored.validate().is_err());
        Ok(())
    }
}
