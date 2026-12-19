use super::*;
use std::{
    collections::VecDeque,
    sync::mpsc::{sync_channel, Receiver, SyncSender},
};
#[cfg(any(windows, test))]
mod artwork;
mod downloads;
#[cfg(target_os = "macos")]
mod mac;
pub(super) mod power;
#[cfg(test)]
mod tests;
#[cfg(windows)]
mod windows;

fn defaults() -> Value {
    serde_json::from_str(include_str!("../../../../src/live/defaults.json")).unwrap()
}

fn validate(template: &Value, data: &Value) -> bool {
    template.as_object().unwrap().iter().all(|(key, v)| {
        let d = &data[key];
        match v {
            Value::Bool(_) => d.is_boolean(),
            Value::Number(_) => d.as_u64().is_some_and(|n| match key.as_str() {
                "critical" | "low" => (1..=99).contains(&n),
                "cooldown" => n <= 3600,
                "duration" => (1000..=20000).contains(&n),
                "indicators" => (1..=5).contains(&n),
                "retention" => n <= 100,
                _ => n <= 5,
            }),
            Value::String(_) => d
                .as_str()
                .is_some_and(|v| v.len() <= 512 && !v.contains(char::is_control)),
            Value::Object(_) => validate(v, d),
            _ => false,
        }
    }) && template.as_object().map(|o| o.len()) == data.as_object().map(|o| o.len())
}
fn valid(p: &Value) -> bool {
    validate(&defaults(), p) && p["low"].as_u64() > p["critical"].as_u64()
}

#[derive(Serialize, Deserialize, Clone)]
struct Config {
    prefs: Value,
    folders: Vec<PathBuf>,
    history: Vec<downloads::Record>,
}
impl Default for Config {
    fn default() -> Self {
        Self {
            prefs: defaults(),
            folders: vec![],
            history: vec![],
        }
    }
}
impl Config {
    fn save(&self, app: &AppHandle) -> Result<()> {
        db(app)?.store()?.sql.execute(
            "INSERT OR REPLACE INTO preferences VALUES('live',?1)",
            [serde_json::to_string(self)?],
        )?;
        Ok(())
    }
    fn roots(&self, app: &AppHandle) -> Vec<PathBuf> {
        let mut dirs = self.folders.clone();
        if self.prefs["standard"] == true {
            if let Ok(d) = app.path().download_dir() {
                if !dirs.contains(&d) {
                    dirs.push(d);
                }
            }
        }
        dirs
    }
}
#[derive(Default)]
struct Runtime {
    config: Config,
    downloads: Option<(Vec<PathBuf>, std::sync::Arc<SyncSender<()>>)>,
    media: Option<std::sync::Arc<SyncSender<Event>>>,
    art: VecDeque<(String, Value)>,
    sessions: Value,
    transfers: Value,
    battery: bool,
    media_epoch: u64,
    watch_epoch: u64,
}
type Service = Mutex<Runtime>;
fn service(app: &AppHandle) -> MutexGuard<'_, Runtime> {
    app.state::<Service>().inner().lock().unwrap()
}
#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase", deny_unknown_fields)]
pub enum Command {
    Init,
    Configure {
        patch: Value,
    },
    Folder,
    Remove {
        index: usize,
    },
    Clear,
    File {
        id: String,
        action: String,
    },
    Control {
        id: String,
        action: String,
        value: u64,
    },
    Art {
        key: String,
    },
    Retry,
}
#[cfg_attr(not(any(windows, target_os = "macos")), allow(dead_code))]
enum Event {
    #[cfg(windows)]
    Changed(bool),
    Control(String, String, u64),
}
impl Runtime {
    fn snapshot(&self) -> Value {
        json!({"prefs":self.config.prefs,"folders":self.config.folders,"media":self.sessions,"downloads":self.transfers,"history":self.config.history.iter().map(downloads::Record::display).collect::<Vec<_>>()})
    }
    // High frequency events carry only changed data. Full snapshots are
    // reserved for initialization, configuration and retained history changes.
    fn publish_media(&self, app: &AppHandle) {
        let _ = app.emit("live-state", json!({"media":self.sessions}));
    }
    fn publish(&self, app: &AppHandle) {
        let _ = app.emit("live-state", self.snapshot());
    }
    fn sync(&mut self, app: &AppHandle, retry: bool, artwork_changed: bool) {
        let s = crate::snapshot(app).settings;
        let enabled =
            |key: &str| s.enabled && !s.hidden.iter().chain(&s.disabled).any(|id| id == key);
        let p = &self.config.prefs;
        let battery = s.enabled && p["battery"] == true;
        self.battery = battery;
        if let Some(rt) = app.try_state::<utilities::Runtime>() {
            let _ = rt.monitor.try_send(());
        }
        let media = enabled("media") && p["media"] == true;
        if retry || artwork_changed || media != self.media.is_some() {
            self.media_epoch += 1;
            let epoch = self.media_epoch;
            self.media = None;
            self.sessions = Value::Null;
            self.art.clear();
            if media {
                let (tx, rx) = sync_channel(16);
                let handle = app.clone();
                self.media = Some(std::sync::Arc::new(tx));
                std::thread::spawn(move || {
                    let result = player(&handle, epoch, rx);
                    if let Err(e) = result {
                        let mut rt = service(&handle);
                        if rt.media_epoch == epoch {
                            rt.sessions = json!({"sessions":[],"message":e});
                            rt.publish_media(&handle);
                        }
                    }
                });
            }
        }
        let roots =
            (enabled("downloads") && p["downloads"] == true).then(|| self.config.roots(app));
        if retry || roots.as_ref() != self.downloads.as_ref().map(|pair| &pair.0) {
            self.watch_epoch += 1;
            let epoch = self.watch_epoch;
            self.downloads = None;
            self.transfers = Value::Null;
            if let Some(roots) = roots {
                let (tx, rx) = sync_channel(1);
                let tx = std::sync::Arc::new(tx);
                let weak = std::sync::Arc::downgrade(&tx);
                self.downloads = Some((roots.clone(), tx));
                let handle = app.clone();
                std::thread::spawn(move || downloads::watch(handle, epoch, roots, weak, rx));
            }
        }
        self.publish(app);
    }
}

#[cfg(target_os = "macos")]
use mac::player;
#[cfg(windows)]
use windows::player;
#[cfg(not(any(windows, target_os = "macos")))]
fn player(_: &AppHandle, _: u64, _: Receiver<Event>) -> std::result::Result<(), &'static str> {
    Err("System media requires Windows or macOS")
}

pub fn setup(app: &AppHandle) {
    let config = db(app)
        .ok()
        .and_then(|mut d| {
            d.store()
                .ok()?
                .sql
                .query_row("SELECT value FROM preferences WHERE key='live'", [], |r| {
                    r.get::<_, String>(0)
                })
                .ok()
        })
        .and_then(|s| serde_json::from_str::<Config>(&s).ok())
        .map(|mut c| {
            if let Some(p) = c.prefs["priority"].as_object_mut() {
                for (key, n) in [("calendar", 3), ("tasks", 4), ("actions", 2)] {
                    p.entry(key).or_insert(json!(n));
                }
            }
            c
        })
        .filter(|c| valid(&c.prefs) && c.folders.len() <= 8 && c.history.len() <= 100)
        .unwrap_or_default();
    app.manage(Mutex::new(Runtime {
        config,
        ..Runtime::default()
    }));
    refresh(app);
}
pub(super) fn quiet(app: &AppHandle) -> bool {
    let p = &service(app).config.prefs;
    p["dnd"] == true
        || (p["quietFullscreen"] == true && crate::snapshot(app).environment.fullscreen)
}
pub fn refresh(app: &AppHandle) {
    if app.try_state::<Service>().is_some() {
        service(app).sync(app, false, false);
    }
}
fn control(id: &str, action: &str, value: u64) -> bool {
    !id.is_empty()
        && id.len() <= 512
        && match action {
            "play" | "pause" | "previous" | "next" | "open" => value == 0,
            "seek" => value <= 604800000,
            "volume" => value <= 100,
            "repeat" => value <= 2,
            "shuffle" => value <= 1,
            _ => false,
        }
}
fn run(app: &AppHandle, request: Command) -> Result<Value> {
    if let Command::File { id, action } = request {
        return downloads::transfer(app, &id, &action);
    }
    let folder = if matches!(request, Command::Folder) {
        tools::pick_folder(app)?
    } else {
        None
    };
    let mut rt = service(app);
    let mut config = rt.config.clone();
    let mut retry = false;
    match request {
        Command::Init => return Ok(rt.snapshot()),
        Command::Control { id, action, value } => {
            if !control(&id, &action, value)
                || !rt.sessions["sessions"].as_array().is_some_and(|a| {
                    a.iter().any(|s| {
                        s["id"] == id
                            && s["controls"]
                                .as_array()
                                .is_some_and(|v| v.iter().any(|c| c == &action))
                    })
                })
            {
                return Err("Unsupported action".into());
            }
            rt.media
                .as_ref()
                .ok_or("Inactive")?
                .try_send(Event::Control(id, action, value))
                .map_err(|_| "Busy")?;
            return Ok(Value::Null);
        }
        Command::Art { key } => {
            return Ok(rt
                .art
                .iter()
                .find(|e| e.0 == key)
                .map(|e| e.1.clone())
                .unwrap_or_default())
        }
        Command::Configure { patch } => {
            config
                .prefs
                .as_object_mut()
                .unwrap()
                .extend(patch.as_object().ok_or("Invalid options")?.clone());
            if !valid(&config.prefs) {
                return Err("Invalid settings".into());
            }
        }
        Command::Folder => {
            if let Some(path) = folder {
                if config.folders.len() >= 8 || config.roots(app).contains(&path) {
                    return Err("Invalid folder".into());
                }
                config.folders.push(path);
            }
        }
        Command::Remove { index } if index < config.folders.len() => {
            config.folders.remove(index);
        }
        Command::Retry => retry = true,
        Command::Clear => config.history.clear(),
        _ => return Err("Invalid action".into()),
    }
    let roots = config.roots(app);
    config
        .history
        .retain(|r| roots.iter().any(|dir| r.path.parent() == Some(dir)));
    config
        .history
        .truncate(config.prefs["retention"].as_u64().unwrap() as usize);
    config.save(app)?;
    let artwork_changed = config.prefs["art"] != rt.config.prefs["art"];
    rt.config = config;
    rt.sync(app, retry, artwork_changed);
    Ok(Value::Null)
}
#[tauri::command]
pub async fn live_action(app: AppHandle, request: Command) -> std::result::Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        run(&app, request).map_err(|_| {
            "Live action unavailable. Check permissions, options and source.".to_string()
        })
    })
    .await
    .map_err(|_| "Service unavailable".to_owned())?
}
