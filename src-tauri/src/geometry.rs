use crate::{config::Settings, platform};
use serde::Serialize;
use tauri::{AppHandle, Monitor};

#[derive(Clone, Debug, Default, Serialize, PartialEq)]
pub struct Display {
    pub id: String,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub scale: f64,
    pub cutout: u32,
    pub inset: u32,
    #[serde(skip)]
    pub x: i32,
    #[serde(skip)]
    pub y: i32,
}
#[derive(Clone, Debug, Default, Serialize, PartialEq)]
pub struct Environment {
    pub displays: Vec<Display>,
    pub selected: Display,
    pub platform: String,
    pub fullscreen: bool,
    pub diagnostic: String,
    pub version: String,
}
impl Display {
    fn from_monitor(m: &Monitor) -> Self {
        let scale = m.scale_factor();
        let area = m.work_area();
        let (pos, size) = if cfg!(windows) {
            (&area.position, &area.size)
        } else {
            (m.position(), m.size())
        };
        let logical = size.to_logical::<u32>(scale);
        let name = m.name().cloned().unwrap_or_default();
        let mut d = Self {
            id: format!("{}:{}:{}", name, pos.x, pos.y),
            name,
            width: logical.width,
            height: logical.height,
            scale,
            cutout: 0,
            inset: 0,
            x: pos.x,
            y: pos.y,
        };
        platform::measure(&mut d);
        d
    }
    // The WebView can stay at its final size while Windows clips input
    // and painting. Fall back to a moving window near a clamped edge.
    #[cfg(any(windows, test))]
    pub fn shelf_host(&self, s: &Settings, frame: Frame) -> Frame {
        let Ok(host) = self.frame(s, s.panel_width.into(), s.panel_height.into(), 0.) else {
            return frame;
        };
        if frame.width <= host.width
            && frame.height <= host.height
            && frame.y == host.y
            && (frame.x - host.x - (host.width - frame.width) / 2).abs() <= 1
        {
            host
        } else {
            frame
        }
    }
    pub fn frame(&self, s: &Settings, w: f64, h: f64, r: f64) -> Result<Frame, String> {
        if !(1.0..=900.0).contains(&w)
            || !(1.0..=640.0).contains(&h)
            || !(0.0..=64.0).contains(&r)
            || !self.scale.is_finite()
            || self.scale <= 0.0
            || self.width == 0
            || self.height == 0
        {
            return Err("Invalid window dimensions".into());
        }
        let px = |v: f64| (v * self.scale).round() as i32;
        let width = px(w.min(self.width as f64));
        let height = px(h.min(self.height as f64));
        let space = px(self.width as f64) - width;
        Ok(Frame {
            x: self.x + (space / 2 + px(s.offset_x as f64)).clamp(0, space),
            y: self.y + px(s.offset_y as f64).clamp(0, px(self.height as f64) - height),
            width,
            height,
            radius: px(r),
        })
    }
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Frame {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
    pub radius: i32,
}

fn choose(displays: &[Display], primary: usize, mode: &str) -> usize {
    match mode {
        "auto" => displays.iter().position(|d| d.cutout > 0),
        "primary" => None,
        _ => displays.iter().position(|d| d.id == mode),
    }
    .unwrap_or(primary)
}
pub fn inspect(app: &AppHandle, s: &Settings, diagnostic: String) -> Result<Environment, String> {
    let monitors = app.available_monitors().map_err(|e| e.to_string())?;
    if monitors.is_empty() {
        return Err("No display available".into());
    }
    let primary = app
        .primary_monitor()
        .ok()
        .flatten()
        .and_then(|p| monitors.iter().position(|m| m.position() == p.position()))
        .unwrap_or(0);
    let displays: Vec<_> = monitors.iter().map(Display::from_monitor).collect();
    let index = choose(&displays, primary, &s.display);
    let mut selected = displays[index].clone();
    if s.virtual_ {
        selected.inset = 0;
        selected.cutout = 0;
    }
    Ok(Environment {
        displays,
        selected,
        platform: std::env::consts::OS.into(),
        fullscreen: !cfg!(feature = "smoke") && platform::fullscreen(&monitors[index]),
        diagnostic,
        version: app.package_info().version.to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn retina_and_offsets() {
        let d = Display {
            x: -3200,
            y: 80,
            width: 1600,
            height: 900,
            scale: 2.,
            ..Default::default()
        };
        let mut s = Settings::default();
        let f = d.frame(&s, 400., 300., 20.).unwrap();
        assert_eq!((f.x, f.y, f.width, f.height), (-2000, 80, 800, 600));
        for scale in [0., -1., f64::NAN, f64::INFINITY] {
            let broken = Display { scale, ..d.clone() };
            assert!(broken.frame(&s, 400., 300., 20.).is_err());
        }
        s.offset_x = 1200;
        s.offset_y = 600;
        let f = d.frame(&s, 800., 500., 20.).unwrap();
        assert_eq!((f.x, f.y), (-1600, 880));
        assert!(d.frame(&s, f64::NAN, 300., 12.).is_err());
    }
    #[test]
    fn shelf_reveal_keeps_host_stable_only_when_centered() {
        let d = Display {
            width: 1280,
            height: 720,
            scale: 1.5,
            ..Default::default()
        };
        let mut s = Settings::default();
        let small = d.frame(&s, 200., 45., 15.).unwrap();
        let large = d.frame(&s, 462., 315., 25.).unwrap();
        let host = d.shelf_host(&s, small);
        assert_eq!(host, d.shelf_host(&s, large));
        assert!(host.width > large.width);
        assert_eq!(small.x - host.x, (host.width - small.width) / 2);
        s.offset_x = 1100;
        let edge = d.frame(&s, 200., 45., 15.).unwrap();
        assert_eq!(d.shelf_host(&s, edge), edge);
    }
    #[test]
    fn prefer_physical_and_fallback() {
        let displays = [
            Display::default(),
            Display {
                id: "built-in".into(),
                cutout: 180,
                ..Default::default()
            },
        ];
        assert_eq!(choose(&displays, 0, "auto"), 1);
        assert_eq!(choose(&displays, 0, "removed"), 0);
        assert_eq!(choose(&displays, 0, "built-in"), 1);
    }
}
