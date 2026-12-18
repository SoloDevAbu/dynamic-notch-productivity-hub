use super::*;
use starship_battery::{
    units::{ratio::percent, time::second},
    Manager as BatteryManager, State as Power,
};
use std::{
    collections::HashMap,
    sync::mpsc::{Receiver, RecvTimeoutError},
    time::{Duration, Instant},
};
use sysinfo::{Components, Disks, Gpus, Networks, System};
use utilities::{Monitor, Runtime};

pub(super) fn battery() -> Option<Value> {
    let manager = BatteryManager::new().ok()?;
    let b = manager.batteries().ok()?.flatten().next()?;
    let charge = b.state_of_charge().get::<percent>();
    if !charge.is_finite() {
        return None;
    }
    let health = b.state_of_health().get::<percent>();
    let state = b.state();
    let power = match state {
        Power::Discharging | Power::Empty => "Battery",
        Power::Charging | Power::Full | Power::Paused => "External",
        _ => "Unknown",
    };
    Some(json!({
    "charge":charge.round(),"state":state.to_string(),"power":power,
    "remaining":b.time_to_empty().map(|t|t.get::<second>()).filter(|n|*n>0.0&&n.is_finite()),
    "health":(health>0.0 && health.is_finite()).then_some(health.round()),"cycles":b.cycle_count()
    }))
}
#[derive(Default)]
struct Traffic {
    last: HashMap<String, [u64; 2]>,
    total: [u64; 2],
    at: Option<Instant>,
}
impl Traffic {
    fn update(&mut self, readings: HashMap<String, [u64; 2]>, at: Instant) -> Value {
        let dt = self
            .at
            .replace(at)
            .map(|t| at.duration_since(t).as_secs_f64());
        let mut delta = [0u64; 2];
        let mut known = false;
        for (key, counters) in &readings {
            if let Some(previous) = self.last.get(key) {
                known = true;
                for i in 0..2 {
                    delta[i] = delta[i].saturating_add(counters[i].saturating_sub(previous[i]));
                }
            }
        }
        self.last = readings;
        for (sum, value) in self.total.iter_mut().zip(delta) {
            *sum = sum.saturating_add(value)
        }
        let rate = dt
            .filter(|s| *s > 0.0 && known)
            .map(|s| delta.map(|v| v as f64 / s));
        json!({"interfaces":self.last.keys().collect::<Vec<_>>(),"rate":rate,"total":self.total})
    }
}

struct Sampler {
    sys: Option<System>,
    disks: Option<Disks>,
    nets: Option<Networks>,
    thermal: Option<Components>,
    gpu: Option<Gpus>,
    traffic: Traffic,
    warm: bool,
    os: Option<String>,
    physical: Option<usize>,
}
impl Sampler {
    fn new() -> Self {
        Self {
            sys: System::new().ok(),
            disks: None,
            nets: None,
            thermal: None,
            gpu: None,
            traffic: Traffic::default(),
            warm: false,
            os: System::long_os_version().ok(),
            physical: System::physical_core_count().ok(),
        }
    }
    fn sample(&mut self, p: &Monitor) -> Value {
        let enabled = |key: &str| p.metrics.iter().any(|m| m == key);
        let mut data = json!({"time":now(),"os":self.os,"uptime":System::uptime().ok()});
        if let Some(sys) = &mut self.sys {
            if enabled("cpu") {
                sys.refresh_cpu_usage();
                if !sys.cpus().is_empty() {
                    data["cpu"] = json!({
                        "model":sys.cpus()[0].brand(),
                        "logical":sys.cpus().len(),
                        "physical":self.physical,
                        "load":self.warm.then(||sys.global_cpu_usage()),
                        "cores":self.warm.then(||sys.cpus().iter().map(|c|c.usage()).collect::<Vec<_>>())
                    });
                    self.warm = true;
                }
            } else {
                self.warm = false
            }
            if enabled("memory") {
                sys.refresh_memory();
                let total = sys.total_memory();
                if total > 0 {
                    data["memory"] = json!({
                        "total":total, "used":sys.used_memory(),
                        "available":sys.available_memory(),
                        "load":100.0*sys.used_memory() as f64/total as f64
                    });
                }
            }
        }
        if enabled("battery") {
            data["battery"] = json!(battery())
        }
        if enabled("network") {
            if self.nets.is_none() {
                self.nets = Networks::new().ok()
            }
            if let Some(nets) = &mut self.nets {
                nets.refresh(true);
                let readings = nets
                    .iter()
                    .map(|(name, device)| {
                        (
                            name.to_string_lossy().into_owned(),
                            [device.total_received(), device.total_transmitted()],
                        )
                    })
                    .collect();
                data["network"] = self.traffic.update(readings, Instant::now());
            }
        } else {
            self.nets = None;
            self.traffic = Traffic::default()
        }
        if enabled("disk") {
            if self.disks.is_none() {
                self.disks = Disks::new().ok()
            }
            if let Some(disks) = &mut self.disks {
                disks.refresh(true);
                let volumes = disks.iter().filter(|d| d.total_space() > 0).map(|d| {
                    let total = d.total_space();
                    let free = d.available_space();
                    let used = total.saturating_sub(free);
                    json!({
                        "mount": d.mount_point().to_string_lossy(),
                        "total": total, "free": free, "used": used,
                        "load": 100.0*used as f64/total as f64
                    })
                });
                data["disk"] = Value::Array(volumes.collect());
            }
        } else {
            self.disks = None
        }
        if enabled("temperature") {
            if self.thermal.is_none() {
                self.thermal = Components::new().ok()
            }
            if let Some(sensors) = &mut self.thermal {
                sensors.refresh(true);
                data["temperature"] = json!(sensors
                    .iter()
                    .filter(|c| {
                        let label = c.label().to_lowercase();
                        label.contains("cpu")
                            || label.contains("coretemp")
                            || label.contains("package id")
                    })
                    .filter_map(|c| c.temperature())
                    .filter(|t| t.is_finite())
                    .reduce(f32::max));
            }
        } else {
            self.thermal = None
        }
        if enabled("gpu") {
            if self.gpu.is_none() {
                self.gpu = Gpus::new().ok()
            }
            if let Some(gpus) = &mut self.gpu {
                gpus.refresh(true);
                data["gpu"] = json!(gpus.iter().filter_map(|g| g.usage()).reduce(f32::max))
            }
        } else {
            self.gpu = None
        }
        data
    }
}
#[derive(Default)]
struct Alerts {
    sent: HashMap<&'static str, Instant>,
    charging: bool,
}
impl Alerts {
    fn check(
        &mut self,
        p: &Monitor,
        d: &Value,
        time: Instant,
    ) -> Vec<(&'static str, &'static str)> {
        let charging = d["battery"]["state"] == "charging";
        let high = |k: &str, n: u32| d[k]["load"].as_f64().is_some_and(|v| v >= f64::from(n));
        let low = d["battery"]["charge"]
            .as_f64()
            .is_some_and(|v| !charging && v <= f64::from(p.battery));
        let storage = d["disk"].as_array().is_some_and(|drives| {
            drives.iter().any(|disk| {
                disk["load"]
                    .as_f64()
                    .is_some_and(|used| 100.0 - used <= f64::from(p.disk))
            })
        });
        let conditions = [
            ("charging", charging && !self.charging, "Battery charging"),
            ("battery", low, "Low battery"),
            ("cpu", high("cpu", p.cpu), "High CPU usage"),
            ("memory", high("memory", p.memory), "High memory usage"),
            ("disk", storage, "Low disk space"),
        ];
        self.charging = charging;
        let mut out = Vec::new();
        for (key, trigger, title) in conditions {
            if trigger
                && p.alerts.iter().any(|a| a == key)
                && self
                    .sent
                    .get(key)
                    .is_none_or(|last| time.duration_since(*last).as_secs() >= p.cooldown)
            {
                self.sent.insert(key, time);
                out.push((key, title))
            }
        }
        out
    }
}
fn interval(p: &Monitor, visible: bool) -> Option<Duration> {
    if p.metrics.is_empty() {
        return None;
    }
    if visible {
        Some(Duration::from_secs(p.interval))
    } else if p.background {
        Some(Duration::from_secs(p.interval.max(30)))
    } else {
        None
    }
}
#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum View {
    Disabled,
    Hidden,
    Compact,
    Expanded,
}

fn policy(mut prefs: Monitor, view: View) -> Monitor {
    if view == View::Disabled {
        prefs.metrics.clear();
    }
    if view == View::Compact {
        prefs.metrics.retain(|metric| {
            prefs.compact.contains(metric)
                || prefs.alerts.contains(metric)
                || (metric == "battery" && prefs.alerts.iter().any(|k| k == "charging"))
        });
    }
    prefs
}
// Only consult power policy when a sample is already due.
#[cfg(windows)]
pub(super) fn conserving() -> bool {
    use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
    let mut status = SYSTEM_POWER_STATUS::default();
    unsafe {
        GetSystemPowerStatus(&mut status).is_ok()
            && (status.ACLineStatus == 0 || status.SystemStatusFlag == 1)
    }
}
#[cfg(target_os = "macos")]
pub(super) fn conserving() -> bool {
    if objc2::available!(macos = 12.0) {
        unsafe {
            let info: &objc2::runtime::AnyObject =
                objc2::msg_send![objc2::class!(NSProcessInfo), processInfo];
            return objc2::msg_send![info, isLowPowerModeEnabled];
        }
    }
    false
}
#[cfg(not(any(windows, target_os = "macos")))]
pub(super) fn conserving() -> bool {
    false
}
fn cadence(timeout: Duration, view: View, save: bool) -> Duration {
    let floor = match (view, save) {
        (View::Hidden, true) => 60,
        (View::Compact, true) => 10,
        (View::Expanded, true) => 3,
        (View::Compact, false) => 2,
        _ => 0,
    };
    timeout.max(Duration::from_secs(floor))
}
pub fn worker(app: AppHandle, rx: Receiver<()>) {
    let mut sampler = None;
    let mut power = live::power::PowerEvents::default();
    let mut alerts = Alerts::default();
    let rt = app.state::<Runtime>();
    loop {
        let view = *rt.view.lock().unwrap();
        let p = policy(rt.options.lock().unwrap().system.clone(), view);
        if let Some(timeout) = interval(&p, view != View::Hidden) {
            let data = sampler.get_or_insert_with(Sampler::new).sample(&p);
            let timeout = cadence(
                timeout,
                view,
                data["battery"]["power"] == "Battery" || conserving(),
            );
            if view != View::Hidden && *rt.view.lock().unwrap() == view {
                let _ = app.emit_to("main", "metrics", &data);
            }
            let live = power.observe(&app, data.get("battery"));
            for (key, title) in alerts.check(&p, &data, Instant::now()) {
                if live && matches!(key, "battery" | "charging") {
                    continue;
                }
                utilities::alert(&app, key, title, 3, p.notifications, false);
            }
            if matches!(
                rx.recv_timeout(timeout),
                Err(RecvTimeoutError::Disconnected)
            ) {
                break;
            }
        } else {
            sampler = None;
            if power.observe(&app, None) {
                if matches!(
                    rx.recv_timeout(Duration::from_secs(30)),
                    Err(RecvTimeoutError::Disconnected)
                ) {
                    break;
                }
                continue;
            }
            if rx.recv().is_err() {
                break;
            }
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn adaptive_cadence_and_bounded_samples() {
        let mut p = utilities::Options::default().system;
        p.background = true;
        assert!(interval(&policy(p.clone(), View::Disabled), false).is_none());
        assert_eq!(
            cadence(Duration::from_secs(1), View::Compact, true).as_secs(),
            10
        );
        p.metrics = vec!["memory".into()];
        let mut sampler = Sampler::new();
        for _ in 0..500 {
            let data = sampler.sample(&p);
            assert!(data["cpu"].is_null() && sampler.nets.is_none() && sampler.disks.is_none());
        }
    }
    #[test]
    fn counter_reset_interface_changes_and_rate() {
        let mut t = Traffic::default();
        let start = Instant::now();
        let data = |v| HashMap::from([("local".to_owned(), v)]);
        assert!(t.update(data([100, 250]), start)["rate"].is_null());
        let s = t.update(data([300, 300]), start + Duration::from_secs(2));
        assert_eq!(s["rate"], json!([100.0, 25.0]));
        assert_eq!(
            t.update(data([0, 0]), start + Duration::from_secs(3))["total"],
            json!([200, 50])
        );
    }
    #[test]
    fn sustained_sampling() {
        let mut p = utilities::Options::default().system;
        p.interval = 1;
        let mut sampler = Sampler::new();
        let first = sampler.sample(&p);
        assert!(first["cpu"]["load"].is_null());
        for _ in 0..5 {
            std::thread::sleep(interval(&p, true).unwrap());
            let then = Instant::now();
            let next = sampler.sample(&p);
            println!("System sample duration {:?}", then.elapsed());
            assert!(next["cpu"]["load"].is_number());
            assert!(next["memory"]["available"].is_number());
            assert!(next["time"].is_number());
        }
    }
    #[test]
    fn alerts_require_enabled_conditions() {
        let mut p = utilities::Options::default().system;
        let mut alerts = Alerts::default();
        let start = Instant::now();
        let data = json!({"battery":{"charge":10,"state":"charging"},"memory":{"load":95}});
        assert!(alerts.check(&p, &data, start).is_empty());
        p.alerts = vec!["charging".into(), "memory".into(), "battery".into()];
        let low = json!({"battery":{"state":"discharging","charge":10}});
        assert_eq!(
            alerts.check(&p, &low, start),
            vec![("battery", "Low battery")]
        );
        assert_eq!(alerts.check(&p, &data, start).len(), 2);
        assert!(alerts.check(&p, &data, start).is_empty());
    }
    #[test]
    fn sampling_and_cooldown() {
        let mut p = utilities::Options::default().system;
        assert_eq!(interval(&p, false), None);
        assert_eq!(policy(p.clone(), View::Compact).metrics, p.compact);
        p.alerts = vec!["charging".into()];
        assert!(policy(p.clone(), View::Compact)
            .metrics
            .contains(&"battery".into()));
        assert_eq!(interval(&p, true), Some(Duration::from_secs(2)));
        p.background = true;
        assert_eq!(interval(&p, false), Some(Duration::from_secs(30)));
        p.alerts = vec!["cpu".into(), "battery".into(), "disk".into()];
        let start = Instant::now();
        let mut alerts = Alerts::default();
        let high = json!({"cpu":{"load":96},"disk":[{"load":95}]});
        assert_eq!(alerts.check(&p, &high, start).len(), 2);
        assert!(alerts.check(&p, &high, start).is_empty());
        assert_eq!(
            alerts
                .check(&p, &high, start + Duration::from_secs(301))
                .len(),
            2
        );
        assert!(alerts.check(&p, &json!({}), start).is_empty());
        let mut sampler = Sampler::new();
        let data = sampler.sample(&p);
        assert!(data["memory"]["total"].as_u64().unwrap_or(0) > 0);
        assert!(data["cpu"]["logical"].as_u64().unwrap_or(0) > 0);
        p.metrics.clear();
        assert!(sampler.sample(&p)["memory"].is_null());
    }
}
