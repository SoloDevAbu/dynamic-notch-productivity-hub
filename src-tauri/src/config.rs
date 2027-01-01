use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::{fs, io::Write, path::Path};
use tauri::Manager;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WidgetOptions {
    show_description: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    glyph: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Settings {
    version: u8,
    pub enabled: bool,
    pub tray: bool,
    pub startup: bool,
    initial: String,
    width: u32,
    height: u32,
    panel_width: u32,
    panel_height: u32,
    radius: u32,
    material: String,
    paint: String,
    navigation: String,
    compact_style: String,
    gesture: String,
    accent: String,
    speed: u32,
    intensity: u32,
    reduced: bool,
    theme: String,
    hover: bool,
    click: bool,
    pub keyboard: bool,
    pub shortcut: String,
    pub drag: bool,
    hover_delay: u32,
    collapse_delay: u32,
    auto_collapse: bool,
    pub pinned: bool,
    pub fullscreen: String,
    pub display: String,
    #[serde(rename = "virtual")]
    pub virtual_: bool,
    pub offset_x: i32,
    pub offset_y: i32,
    order: Vec<String>,
    pub disabled: Vec<String>,
    pub hidden: Vec<String>,
    default_widget: String,
    #[serde(default)]
    pub studio: String,
    #[serde(default)]
    pub bindings: HashMap<String, u8>,
    widget_settings: HashMap<String, WidgetOptions>,
}
impl Default for Settings {
    fn default() -> Self {
        serde_json::from_str(include_str!("../../src/settings/defaults.json"))
            .expect("bundled settings")
    }
}

impl Settings {
    #[cfg(any(windows, test))]
    pub fn overlay_size(&self) -> (u32, u32) {
        // Notch.tsx: the widest compact view is a task with an activity switcher.
        let widest = 368 + 36 + if self.compact_style == "wide" { 72 } else { 0 };
        (self.panel_width.max(widest), self.panel_height)
    }

    pub fn validate(&self) -> Result<(), String> {
        let json = serde_json::to_value(self).map_err(|e| e.to_string())?;
        let ranges: HashMap<String, [i64; 2]> =
            serde_json::from_str(include_str!("../../src/settings/ranges.json")).unwrap();
        for (key, [min, max]) in ranges {
            if !json[&key]
                .as_i64()
                .is_some_and(|v| (min..=max).contains(&v))
            {
                return Err(format!("Invalid {key}"));
            }
        }
        if self.studio.len() > 240000
            || (!self.studio.is_empty()
                && !serde_json::from_str::<Value>(&self.studio).is_ok_and(|v| {
                    v["version"] == 1 && v["flows"].as_array().is_some_and(|a| a.len() <= 40)
                }))
            || self.bindings.len() != self.bindings.values().collect::<HashSet<_>>().len()
            || self.bindings.iter().any(|(key, n)| {
                !(1..=9).contains(n)
                    || !key.split_once(':').is_some_and(|(kind, id)| {
                        matches!(kind, "flow" | "profile")
                            && !id.is_empty()
                            && id.len() <= 50
                            && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
                    })
            })
        {
            return Err("Invalid studio settings".into());
        }
        if !matches!(
            self.material.as_str(),
            "solid" | "metallic" | "obsidian" | "aurora" | "titanium" | "liquid" | "frosted"
        ) {
            return Err("Unknown notch material".into());
        }
        if self.paint.len() != 7
            || !self.paint.starts_with('#')
            || !self.paint[1..]
                .bytes()
                .enumerate()
                .all(|(i, b)| b.is_ascii_hexdigit() && (i % 2 == 1 || b <= b'3'))
            || !matches!(self.navigation.as_str(), "icons" | "labels" | "top")
            || !matches!(self.gesture.as_str(), "single" | "double")
            || !matches!(self.compact_style.as_str(), "standard" | "wide" | "dense")
            || self.widget_settings.values().any(|v| {
                v.glyph
                    .as_ref()
                    .is_some_and(|g| g.chars().count() != 1 || !"★◆●✿✓✦♫".contains(g.as_str()))
            })
        {
            return Err("Invalid appearance".into());
        }
        if self.version != 5
            || !["idle", "compact", "expanded"].contains(&self.initial.as_str())
            || !["system", "light", "dark"].contains(&self.theme.as_str())
            || !["show", "hide"].contains(&self.fullscreen.as_str())
            || ![
                "CommandOrControl+Shift+Space",
                "Alt+Shift+N",
                "CommandOrControl+Shift+J",
                "Alt+Shift+D",
            ]
            .contains(&self.shortcut.as_str())
            || self.display.len() > 120
            || self.display.is_empty()
            || self.accent.len() != 7
            || !self.accent.starts_with('#')
            || !self.accent[1..].bytes().all(|b| b.is_ascii_hexdigit())
        {
            return Err("Invalid preferences".into());
        }
        let allowed = Self::default().order;
        for list in [&self.order, &self.hidden, &self.disabled] {
            if list.len() != list.iter().collect::<HashSet<_>>().len()
                || list.iter().any(|v| !allowed.contains(v))
            {
                return Err("Invalid widget list".into());
            }
        }
        let mut available = self
            .order
            .iter()
            .filter(|id| !self.disabled.contains(id) && !self.hidden.contains(id));
        if self.order.len() != allowed.len()
            || self.widget_settings.keys().any(|k| !allowed.contains(k))
            || !(if self.default_widget.is_empty() {
                available.next().is_none()
            } else {
                available.any(|id| id == &self.default_widget)
            })
        {
            return Err("Invalid widget selection".into());
        }
        Ok(())
    }
    pub fn check_import(&self, old: &Self) -> Result<(), String> {
        if self
            .bindings
            .iter()
            .any(|(key, value)| old.bindings.get(key) != Some(value))
            || ["media", "downloads", "system"].iter().any(|id| {
                let was_disabled = old.disabled.iter().any(|k| k == id);
                let was_hidden = old.hidden.iter().any(|k| k == id);
                (was_disabled && !self.disabled.iter().any(|k| k == id))
                    || (*id != "system" && was_hidden && !self.hidden.iter().any(|k| k == id))
            })
        {
            return Err("Import cannot activate an integration or shortcut".into());
        }
        let parse = |s: &Self| serde_json::from_str::<Value>(&s.studio).unwrap_or(Value::Null);
        let prior = parse(old);
        let next = parse(self);
        for key in ["addons", "flows"] {
            for row in next[key].as_array().into_iter().flatten() {
                if prior[key].as_array().is_some_and(|list| list.contains(row)) {
                    continue;
                }
                let forbidden = if key == "addons" {
                    row["enabled"] != false
                } else {
                    row["steps"]
                        .as_array()
                        .is_none_or(|steps| steps.iter().any(|s| s["op"] == "launch"))
                        || row["id"]
                            .as_str()
                            .is_some_and(|id| self.bindings.contains_key(&format!("flow:{id}")))
                };
                if forbidden {
                    return Err("Unapproved extension or workflow".into());
                }
            }
        }
        Ok(())
    }
    pub fn migrate(mut raw: Value) -> Result<Self, String> {
        let obj = raw.as_object_mut().ok_or("Invalid settings document")?;
        if !obj.contains_key("version") || obj["version"] == 0 {
            if let Some(width) = obj.remove("collapsedWidth") {
                obj.insert("width".into(), width);
            }
            obj.insert("version".into(), 1.into());
        }
        let mut merged = serde_json::to_value(Self::default()).unwrap();
        merged.as_object_mut().unwrap().append(obj);
        let mut s: Self = serde_json::from_value(merged).map_err(|e| e.to_string())?;
        if s.version == 1 {
            let retired = [
                "media",
                "tools",
                "calendar",
                "reminders",
                "downloads",
                "actions",
            ];
            let keep = |id: &String| !retired.contains(&id.as_str());
            s.order.retain(keep);
            s.disabled.retain(keep);
            s.hidden.retain(keep);
            s.widget_settings.retain(|k, _| keep(k));
            if !keep(&s.default_widget) {
                s.default_widget = s
                    .order
                    .iter()
                    .find(|k| !s.hidden.contains(k) && !s.disabled.contains(k))
                    .cloned()
                    .unwrap_or_default();
            }
            s.version = 2;
        }
        if s.version == 2 {
            if !s.order.iter().any(|key| key == "tools") {
                s.order.push("tools".into());
            }
            if s.default_widget.is_empty() {
                s.disabled.push("tools".into());
            }
            s.version = 3;
        }
        if s.version == 3 {
            for id in ["media", "downloads"] {
                if !s.order.iter().any(|v| v == id) {
                    s.order.push(id.into());
                    if s.default_widget.is_empty() {
                        s.disabled.push(id.into());
                    }
                }
            }
            s.version = 4;
        }
        if s.version == 4 {
            for id in ["calendar", "tasks", "actions"] {
                if !s.order.iter().any(|v| v == id) {
                    s.order.push(id.into());
                    if s.default_widget.is_empty() {
                        s.disabled.push(id.into());
                    }
                }
            }
            s.version = 5;
        }
        s.validate()?;
        Ok(s)
    }
}

const FILE: &str = "preferences.json";
fn read(path: &Path) -> Result<Settings, String> {
    let meta = fs::symlink_metadata(path).map_err(|_| "Preferences unavailable")?;
    if !meta.is_file() || meta.len() > 1024 * 1024 {
        return Err("Unexpected preferences file".into());
    }
    let data: Value =
        serde_json::from_slice(&fs::read(path).map_err(|_| "Cannot read preferences")?)
            .map_err(|_| "Malformed preferences")?;
    Settings::migrate(data.get("settings").ok_or("Missing preferences")?.clone())
}
fn recover(path: &Path) -> Result<Settings, String> {
    if !path.try_exists().map_err(|_| "Cannot read preferences")? {
        return Ok(Settings::default());
    }
    match read(path) {
        Ok(settings) => Ok(settings),
        Err(_) => {
            // Quarantine damaged or incompatible data before another save can overwrite it.
            let retained =
                path.with_file_name(format!("preferences-{}.saved", uuid::Uuid::new_v4()));
            fs::rename(path, retained).map_err(|_| "Could not preserve unreadable preferences")?;
            Err("Invalid preferences preserved as a .saved file. Defaults loaded.".into())
        }
    }
}
fn persist(path: &Path, s: &Settings) -> Result<(), String> {
    write_settings(path, s, |temp| temp.sync_all())
}
fn write_settings(
    path: &Path,
    s: &Settings,
    sync: impl FnOnce(&fs::File) -> std::io::Result<()>,
) -> Result<(), String> {
    s.validate()?;
    let dir = path.parent().ok_or("Missing settings folder")?;
    let save = || -> std::io::Result<()> {
        fs::create_dir_all(dir)?;
        let mut temp = tempfile::NamedTempFile::new_in(dir)?;
        serde_json::to_writer(&mut temp, &serde_json::json!({"settings":s}))?;
        temp.flush()?;
        if temp.as_file().metadata()?.len() > 1024 * 1024 {
            return Err(std::io::Error::other("Settings too large"));
        }
        sync(temp.as_file())?;
        temp.persist(path)?;
        Ok(())
    };
    save().map_err(|_| "Could not save settings. Check disk space and permissions.".to_owned())
}
fn directory(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    #[cfg(feature = "smoke")]
    {
        Ok(app.state::<crate::SmokePreferences>().0.path().to_owned())
    }
    #[cfg(not(feature = "smoke"))]
    {
        app.path()
            .app_data_dir()
            .map_err(|_| "Missing settings folder".into())
    }
}
pub fn load(app: &tauri::AppHandle) -> Result<Settings, String> {
    recover(&directory(app)?.join(FILE))
}
pub fn before_import(
    app: &tauri::AppHandle,
    current: Option<&Settings>,
) -> Result<Settings, String> {
    let path = directory(app)?.join("before-import.json");
    if let Some(s) = current {
        persist(&path, s)?;
        Ok(s.clone())
    } else {
        read(&path)
    }
}
pub fn save(app: &tauri::AppHandle, s: &Settings) -> Result<(), String> {
    persist(&directory(app)?.join(FILE), s)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn materials_are_local_and_backwards_compatible() {
        let old = Settings::migrate(serde_json::json!({"version":5})).unwrap();
        assert_eq!(old.material, "solid");
        for name in [
            "metallic", "obsidian", "aurora", "titanium", "liquid", "frosted",
        ] {
            let mut settings = old.clone();
            settings.material = name.into();
            assert!(settings.validate().is_ok());
        }
        assert!(Settings::migrate(serde_json::json!({"material":"unknown"})).is_err());
    }

    #[test]
    fn interrupted_or_full_disk_preserves_prior_settings() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(FILE);
        let old = Settings::default();
        persist(&path, &old).unwrap();
        let next = Settings {
            pinned: !old.pinned,
            ..old.clone()
        };
        for reason in [
            std::io::ErrorKind::StorageFull,
            std::io::ErrorKind::Interrupted,
        ] {
            assert!(write_settings(&path, &next, |_| Err(reason.into())).is_err());
            assert_eq!(read(&path).unwrap(), old);
            assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
        }
    }
    #[test]
    fn import_is_inert() {
        let old = Settings::default();
        let mut s = old.clone();
        s.bindings.insert("profile:Work".into(), 1);
        assert!(s.check_import(&old).is_err());
        s.bindings.clear();
        for studio in [
            json!({"version":1,"flows":[],"addons":[{"enabled":true}]}),
            json!({"version":1,"flows":[{"steps":[{"op":"launch"}]}]}),
        ] {
            s.studio = studio.to_string();
            assert!(s.check_import(&old).is_err());
        }
    }
    #[test]
    fn damaged_preferences_and_old_widgets() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join(FILE);
        fs::write(&file, b"part").unwrap();
        assert!(recover(&file).is_err());
        let saved = fs::read_dir(dir.path())
            .unwrap()
            .next()
            .unwrap()
            .unwrap()
            .path();
        let s=Settings::migrate(json!({"version":1,"order":["media","notes","shelf","clipboard","focus","system","launcher"],"defaultWidget":"media","hidden":["calendar","focus"]})).unwrap();
        assert_eq!(s.default_widget, "notes");
        assert_eq!(s.hidden, ["focus"]);
        persist(&file, &s).unwrap();
        assert_eq!(recover(&file).unwrap(), s);
        assert_eq!(fs::read(saved).unwrap(), b"part");
    }
    #[test]
    fn phase_five_order_and_opt_out_survive() {
        let mut old = Settings {
            version: 3,
            ..Settings::default()
        };
        old.order.truncate(7);
        old.order.reverse();
        old.default_widget.clear();
        old.disabled = old.order.clone();
        let restored = Settings::migrate(serde_json::to_value(&old).unwrap()).unwrap();
        assert!(restored.order.starts_with(&old.order));
        assert_eq!(restored.disabled, restored.order);
        assert_eq!(restored.version, 5);
    }

    #[test]
    fn round_trip() {
        let s = Settings::default();
        assert_eq!(
            Settings::migrate(serde_json::to_value(&s).unwrap()).unwrap(),
            s
        );
    }
    #[test]
    fn migrate_old() {
        assert_eq!(
            Settings::migrate(json!({"collapsedWidth":210}))
                .unwrap()
                .width,
            210
        )
    }
    #[test]
    fn reject_corruption() {
        for v in [
            json!(null),
            json!({"version":8}),
            json!({"studio":"{"}),
            json!({"studio":"{\"version\":2,\"flows\":[]}"}),
            json!({"bindings":{"profile:a":1,"flow:x":1}}),
            json!({"bindings":{"profile:../":2}}),
            json!({"panelHeight":10000}),
            json!({"shortcut":"X"}),
            json!({"hidden":["shelf"]}),
            json!({"accent":"#nope"}),
        ] {
            assert!(Settings::migrate(v).is_err())
        }
    }
}
