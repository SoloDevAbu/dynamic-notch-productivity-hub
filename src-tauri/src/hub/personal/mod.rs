use super::*;
use rusqlite::OptionalExtension;
use std::{
    collections::{HashMap, HashSet},
    sync::mpsc::{sync_channel, SyncSender},
};
use tauri_plugin_opener::OpenerExt;
mod ics;
mod platform;
mod schedule;
mod store;
#[cfg(test)]
mod tests;
use store::*;
pub(super) use store::{archive, restore, Archive};

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Prefs {
    monday: bool,
    hour24: bool,
    lead: i64,
    snooze: i64,
    notify: bool,
    compact: bool,
    external: bool,
    calendars: Vec<String>,
    order: Vec<String>,
    pins: Vec<String>,
    hidden: Vec<String>,
    keys: HashMap<String, u8>,
    names: HashMap<String, String>,
}
fn defaults() -> Prefs {
    serde_json::from_str(include_str!("../../../../src/personal/defaults.json")).unwrap()
}
fn unique<T: Eq + std::hash::Hash>(items: &[T]) -> bool {
    items.iter().collect::<HashSet<_>>().len() == items.len()
}
impl Prefs {
    fn valid(&self) -> bool {
        let base = defaults().order;
        let text = |s: &String| !s.is_empty() && s.len() <= 512 && !s.contains(char::is_control);
        (0..=1440).contains(&self.lead)
            && (1..=1440).contains(&self.snooze)
            && self.calendars.len() <= 100
            && self.calendars.iter().all(text)
            && self.order.len() <= 100
            && unique(&self.order)
            && unique(&self.pins)
            && unique(&self.hidden)
            && base
                .iter()
                .chain(&self.pins)
                .chain(&self.hidden)
                .chain(self.keys.keys())
                .chain(self.names.keys())
                .all(|k| self.order.contains(k))
            && self.order.iter().all(|k| {
                base.contains(k)
                    || ((k.starts_with("app:") || k.starts_with("apple:"))
                        && text(k)
                        && self.names.get(k).is_some_and(text))
            })
            && self.keys.values().all(|k| (1..=9).contains(k))
            && unique(&self.keys.values().collect::<Vec<_>>())
    }
}
struct Runtime {
    prefs: Mutex<Prefs>,
    wake: SyncSender<()>,
}
fn options(app: &AppHandle) -> Prefs {
    app.state::<Runtime>().prefs.lock().unwrap().clone()
}
fn combo(n: u8) -> String {
    format!("Alt+Shift+{n}")
}
pub fn shortcut(app: &AppHandle, key: tauri_plugin_global_shortcut::Shortcut) -> bool {
    let Some(rt) = app.try_state::<Runtime>() else {
        return false;
    };
    let Ok(p) = rt.prefs.try_lock() else {
        return true;
    };
    for (name, n) in &p.keys {
        if combo(*n)
            .parse::<tauri_plugin_global_shortcut::Shortcut>()
            .is_ok_and(|k| k == key)
        {
            if name == "hide" || crate::snapshot(app).settings.enabled {
                let _ = app.emit_to("main", "quick-action", name);
            }
            return true;
        }
    }
    false
}
pub fn setup(app: &AppHandle) {
    let mut p = db(app)
        .ok()
        .and_then(|mut d| {
            d.store()
                .ok()?
                .sql
                .query_row(
                    "SELECT value FROM preferences WHERE key='personal'",
                    [],
                    |r| r.get::<_, String>(0),
                )
                .optional()
                .ok()?
        })
        .and_then(|s| serde_json::from_str::<Prefs>(&s).ok())
        .filter(Prefs::valid)
        .unwrap_or_else(defaults);
    p.keys
        .retain(|_, n| app.global_shortcut().register(combo(*n).as_str()).is_ok());
    let (wake, rx) = sync_channel(1);
    app.manage(Runtime {
        prefs: Mutex::new(p),
        wake,
    });
    let handle = app.clone();
    std::thread::spawn(move || schedule::worker(handle, rx));
}
pub(super) fn changed(app: &AppHandle) {
    let _ = app.state::<Runtime>().wake.try_send(());
    let _ = app.emit("planner-changed", ());
}
pub fn refresh(app: &AppHandle) {
    let s = crate::snapshot(app).settings;
    if !s.enabled
        || s.disabled
            .iter()
            .chain(&s.hidden)
            .any(|id| id == "calendar")
    {
        platform::disable();
    }
    if let Some(rt) = app.try_state::<Runtime>() {
        let _ = rt.wake.try_send(());
    }
}
fn configure(app: &AppHandle, p: Prefs) -> Result<()> {
    if !p.valid() {
        return Err("Invalid preferences".into());
    }
    let rt = app.state::<Runtime>();
    let mut old = rt.prefs.lock().unwrap();
    let close = old.external && !p.external;
    let has = |pref: &Prefs, n: &u8| pref.keys.values().any(|v| v == n);
    let mut added = vec![];
    let result = (|| -> Result<()> {
        for n in p.keys.values().filter(|n| !has(&old, n)) {
            let key = combo(*n);
            app.global_shortcut().register(key.as_str())?;
            added.push(key);
        }
        db(app)?.store()?.sql.execute(
            "INSERT OR REPLACE INTO preferences VALUES('personal',?)",
            [serde_json::to_string(&p)?],
        )?;
        Ok(())
    })();
    if let Err(e) = result {
        for key in added {
            let _ = app.global_shortcut().unregister(key.as_str());
        }
        return Err(e);
    }
    for n in old.keys.values().filter(|n| !has(&p, n)) {
        let _ = app.global_shortcut().unregister(combo(*n).as_str());
    }
    *old = p.clone();
    drop(old);
    if close {
        platform::disable()
    }
    app.emit("personal-prefs", p)?;
    Ok(())
}
#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase", deny_unknown_fields)]
pub enum Command {
    Init,
    Configure { prefs: Prefs },
    Query { query: Query },
    Save { item: Item },
    Change { id: String, action: String },
    Get { id: String },
    List { name: String },
    Ics { import: bool },
    Join { url: String },
    System { action: String, confirmed: bool },
    Calendars { ask: bool },
    Shortcuts,
}
fn run(app: &AppHandle, r: Command) -> Result<Value> {
    match r {
        Command::Init => {
            let p = options(app);
            let agenda = schedule::snapshot(&db(app)?.store()?.sql)?;
            return Ok(
                json!({"prefs":p,"agenda":schedule::visible(app, agenda),"platform":std::env::consts::OS}),
            );
        }
        Command::Configure { prefs } => {
            configure(app, prefs)?;
            return Ok(Value::Null);
        }
        Command::Query { query: x } => {
            let mut data = query(&db(app)?.store()?.sql, &x)?;
            if x.view == "events" {
                let p = options(app);
                let settings = crate::snapshot(app).settings;
                if p.external
                    && !p.calendars.is_empty()
                    && settings.enabled
                    && !settings
                        .disabled
                        .iter()
                        .chain(&settings.hidden)
                        .any(|k| k == "calendar")
                {
                    data["external"] = platform::events(app, &x, &p).unwrap_or(Value::Null)
                }
            }
            return Ok(data);
        }
        Command::Get { id } => return Ok(serde_json::to_value(get(&db(app)?.store()?.sql, &id)?)?),
        Command::Save { item } => save(&mut db(app)?.store()?.sql, item, now())?,
        Command::Change { id, action } => {
            let p = options(app);
            change(&mut db(app)?.store()?.sql, &id, &action, now(), p.snooze)?;
            if action == "complete" {
                utilities::alert(app, "task-success", "Task completed", 3, false, false);
            }
        }
        Command::List { name } if valid_list(&name) => {
            db(app)?
                .store()?
                .sql
                .execute("INSERT INTO task_lists VALUES(?)", [name])?;
        }
        Command::Ics { import } => {
            let n = ics::file(app, import)?;
            if import {
                changed(app)
            }
            return Ok(n);
        }
        Command::Join { url } if meeting(&url) => {
            app.opener().open_url(url, None::<&str>)?;
            return Ok(Value::Null);
        }
        Command::System { action, confirmed } => {
            platform::system(app, &action, confirmed)?;
            return Ok(Value::Null);
        }
        Command::Calendars { ask } => return platform::calendars(app, ask),
        Command::Shortcuts => return platform::shortcuts(),
        _ => return Err("Invalid request".into()),
    }
    changed(app);
    Ok(Value::Null)
}
#[tauri::command]
pub async fn personal(app: AppHandle, request: Command) -> std::result::Result<Value, String> {
    let error = match request {
        Command::Ics { .. } => "Check ICS format, file size or destination",
        Command::Configure { .. } => "Check preferences and shortcut availability",
        Command::System { .. } | Command::Shortcuts | Command::Calendars { .. } => {
            "Unavailable. Check system permissions"
        }
        _ => "Check dates, links and local data",
    };
    tauri::async_runtime::spawn_blocking(move || run(&app, request).map_err(|_| error.to_owned()))
        .await
        .map_err(|_| "Local task failed".to_string())?
}
