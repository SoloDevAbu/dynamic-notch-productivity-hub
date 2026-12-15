use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use tauri::Manager;
use tauri_plugin_store::StoreExt;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WidgetOptions {
    show_description: bool,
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
    widget_settings: HashMap<String, WidgetOptions>,
}
impl Default for Settings {
    fn default() -> Self {
        serde_json::from_str(include_str!("../../src/settings/defaults.json"))
            .expect("bundled settings")
    }
}

impl Settings {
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
        if self.version != 1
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
        let s: Self = serde_json::from_value(merged).map_err(|e| e.to_string())?;
        s.validate()?;
        Ok(s)
    }
}

const FILE: &str = "preferences.json";
pub fn load(app: &tauri::AppHandle) -> Result<Settings, String> {
    let store = app
        .store_builder(FILE)
        .disable_auto_save()
        .build()
        .map_err(|e| e.to_string())?;
    if app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join(FILE)
        .exists()
    {
        store
            .reload()
            .map_err(|_| "Unreadable preferences. Defaults restored.")?;
    }
    store
        .get("settings")
        .map(Settings::migrate)
        .unwrap_or_else(|| Ok(Settings::default()))
}
pub fn save(app: &tauri::AppHandle, s: &Settings) -> Result<(), String> {
    let store = app.store(FILE).map_err(|e| e.to_string())?;
    let old = store.get("settings");
    store.set(
        "settings",
        serde_json::to_value(s).map_err(|e| e.to_string())?,
    );
    if let Err(e) = store.save() {
        if let Some(v) = old {
            store.set("settings", v)
        } else {
            store.delete("settings");
        }
        return Err(e.to_string());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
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
            json!({"panelHeight":10000}),
            json!({"shortcut":"X"}),
            json!({"hidden":["shelf"]}),
            json!({"accent":"#nope"}),
        ] {
            assert!(Settings::migrate(v).is_err())
        }
    }
}
