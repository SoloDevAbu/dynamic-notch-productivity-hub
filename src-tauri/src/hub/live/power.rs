use super::*;
use std::{collections::HashMap, time::Instant};
#[derive(Default)]
pub(crate) struct PowerEvents {
    previous: Option<(u64, String, bool, Option<bool>)>,
    last: HashMap<&'static str, Instant>,
    sampled: Option<Instant>,
}
#[cfg(windows)]
fn saving() -> Option<bool> {
    use ::windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
    let mut status = SYSTEM_POWER_STATUS::default();
    unsafe {
        GetSystemPowerStatus(&mut status).ok()?;
    }
    Some(status.SystemStatusFlag == 1)
}
#[cfg(target_os = "macos")]
#[allow(clippy::unnecessary_wraps)] // Optional on platforms without a power-saver API.
fn saving() -> Option<bool> {
    Some(monitor::conserving())
}
#[cfg(not(any(windows, target_os = "macos")))]
fn saving() -> Option<bool> {
    None
}
impl PowerEvents {
    pub fn observe(&mut self, app: &AppHandle, sample: Option<&Value>) -> bool {
        let prefs = {
            let rt = service(app);
            rt.battery.then(|| rt.config.prefs.clone())
        };
        let Some(p) = prefs else {
            *self = Self::default();
            return false;
        };
        let now = Instant::now();
        if sample.is_none()
            && self
                .sampled
                .is_some_and(|t| now.duration_since(t).as_secs() < 25)
        {
            return true;
        }
        self.sampled = Some(now);
        let b = sample
            .cloned()
            .unwrap_or_else(|| monitor::battery().unwrap_or_default());
        for (key, title, priority) in self.edges(&p, &b, saving(), now) {
            utilities::alert(app, &format!("power-{key}"), &title, priority, false, false);
        }
        true
    }
    pub fn edges(
        &mut self,
        p: &Value,
        b: &Value,
        save: Option<bool>,
        now: Instant,
    ) -> Vec<(&'static str, String, u8)> {
        let mut events = vec![];
        let Some(level) = b["charge"].as_f64().filter(|v| (0.0..=100.0).contains(v)) else {
            self.previous = None;
            return events;
        };
        let level = level.round() as u64;
        let source = b["power"].as_str().unwrap_or("Unknown");
        let charging = b["state"] == "charging";
        let last = self
            .previous
            .replace((level, source.to_owned(), charging, save));
        let (old, power, was, before) = last.unwrap_or((101, source.into(), charging, save));
        let changed = old != 101;
        let mut add = |key: &'static str, msg: &str, rank| {
            if p[key] == true
                && self.last.get(key).is_none_or(|t| {
                    now.duration_since(*t).as_secs() >= p["cooldown"].as_u64().unwrap()
                })
            {
                self.last.insert(key, now);
                events.push((key, format!("{msg} · {level}%"), rank));
            }
        };
        let plugged = source == "External" && power == "Battery";
        let unplugged = source == "Battery" && power == "External";
        if plugged {
            add("connected", "Power adapter connected", 3);
        }
        if unplugged {
            add("disconnected", "Power adapter disconnected", 3);
        }
        if save != before && before.is_some() {
            if let Some(on) = save {
                add(
                    "saver",
                    if on {
                        "Power saver on"
                    } else {
                        "Power saver off"
                    },
                    3,
                );
            }
        }
        let low = p["low"].as_u64().unwrap();
        let critical = p["critical"].as_u64().unwrap();
        if charging && !was {
            add("charging", "Charging", 4);
        }
        if source == "Battery" && level <= critical {
            if old > critical || unplugged {
                add("urgent", "Critical battery", 5);
            }
        } else if source == "Battery" && level <= low {
            if old > low || unplugged {
                add("warning", "Low battery", 4);
            }
        } else if changed && level == 100 && old < 100 && source == "External" {
            add("full", "Battery full", 4);
        } else if changed
            && [25, 50, 75]
                .iter()
                .any(|&m| (old < m && level >= m) || (old > m && level <= m))
        {
            add("milestones", "Battery", 3);
        }
        events
    }
}
