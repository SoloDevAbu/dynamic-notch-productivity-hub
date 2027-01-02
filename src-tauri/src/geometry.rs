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
    // Reserve space for the two 24 CSS pixel shoulders. Keep the content
    // centered, including at fractional DPI and near a display boundary.
    pub fn with_shoulders(&self, frame: Frame) -> Frame {
        let left = frame.x - self.x;
        let right = (self.width as f64 * self.scale).round() as i32 - left - frame.width;
        let extra = ((24. * self.scale).ceil() as i32)
            .min(left)
            .min(right)
            .max(0);
        Frame {
            x: frame.x - extra,
            width: frame.width + 2 * extra,
            ..frame
        }
    }
    // WebView2 may present the previous surface once after SetWindowPos.
    // Keep the HWND and its client origin fixed. Only the window-local
    // region changes when the animated notch grows or shrinks.
    #[cfg(any(windows, test))]
    pub fn windows_overlay(
        &self,
        s: &Settings,
        w: f64,
        h: f64,
        radius: f64,
        external: bool,
    ) -> Result<WindowsOverlay, String> {
        let frame = self.frame(s, w, h, radius)?;
        let (width, height) = s.overlay_size();
        // Clamp the entire envelope once, including near work-area edges.
        let panel = self.frame(s, w.max(width.into()), h.max(height.into()), 0.)?;
        let host = self.with_shoulders(panel);
        let body = Frame {
            x: (host.width - frame.width) / 2,
            y: 0,
            ..frame
        };
        // Extra client space isn't a shoulder. Never extend the input
        // region through the transparent margins of the collapsed notch.
        let shoulder = if external {
            body.x.min((24. * self.scale).ceil() as i32)
        } else {
            0
        };
        Ok(WindowsOverlay {
            host,
            body,
            shoulder,
        })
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

#[cfg(any(windows, test))]
#[derive(Debug, PartialEq)]
pub struct WindowsOverlay {
    pub host: Frame,
    pub body: Frame,
    pub shoulder: i32,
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
    fn shoulders_preserve_center_and_fit_at_edges() {
        let d = Display {
            width: 1280,
            height: 720,
            scale: 1.5,
            ..Default::default()
        };
        let mut s = Settings::default();
        let small = d.frame(&s, 200., 45., 15.).unwrap();
        let large = d.frame(&s, 462., 315., 25.).unwrap();
        let host = d.with_shoulders(small);
        assert_eq!(host.width, small.width + 72);
        assert_eq!(d.with_shoulders(large).width, large.width + 72);
        assert_eq!(small.x - host.x, (host.width - small.width) / 2);
        s.offset_x = 1100;
        let edge = d.frame(&s, 200., 45., 15.).unwrap();
        assert_eq!(d.with_shoulders(edge), edge);
    }
    #[test]
    fn windows_keeps_one_origin_and_surface_through_hover_and_return() {
        // 125% DPI, 32 -> 380 CSS pixels high, as in the recording.
        let s = Settings::migrate(serde_json::json!({
            "width": 202, "height": 32, "panelWidth": 582, "panelHeight": 380
        }))
        .unwrap();
        let d = Display {
            width: 1536,
            height: 864,
            scale: 1.25,
            ..Default::default()
        };
        let idle = d.windows_overlay(&s, 202., 32., 16., false).unwrap();
        let open = d.windows_overlay(&s, 582., 380., 26., true).unwrap();
        assert_eq!(idle.host, open.host);
        assert_eq!((idle.host.width, idle.host.height), (788, 475));
        assert_eq!(
            (idle.body.width, idle.body.height, idle.shoulder),
            (253, 40, 0)
        );
        assert_eq!((open.body.x, open.shoulder), (30, 30));
        let compact = d.windows_overlay(&s, 338., 54., 27., true).unwrap();
        assert_eq!(compact.host, idle.host);
        assert!(compact.body.x > compact.shoulder);
        for layout in [idle, open, compact] {
            assert!((2 * layout.body.x + layout.body.width - layout.host.width).abs() <= 1);
        }
    }

    #[test]
    fn windows_clamps_once_at_display_edges_for_all_modes() {
        for scale in [1., 1.25, 1.5, 2.] {
            for width in [380, 1280] {
                for offset in [-1200, 0, 1200] {
                    let d = Display {
                        x: -2560,
                        y: 80,
                        width,
                        height: 720,
                        scale,
                        ..Default::default()
                    };
                    let s = Settings::migrate(serde_json::json!({
                        "offsetX":offset,"offsetY":600,"panelWidth":380,"compactStyle":"wide"
                    }))
                    .unwrap();
                    let idle = d.windows_overlay(&s, 174., 30., 15., false).unwrap();
                    assert_eq!(idle.shoulder, 0);
                    for (w, h) in [(380., 370.), (476., 54.), (288., 42.)] {
                        let view = d.windows_overlay(&s, w, h, 24., true).unwrap();
                        assert_eq!(view.host, idle.host);
                        let WindowsOverlay {
                            host,
                            body,
                            shoulder,
                        } = view;
                        assert!(host.x >= d.x && host.y >= d.y);
                        assert!(host.x + host.width <= d.x + (width as f64 * scale).round() as i32);
                        assert!(host.y + host.height <= d.y + (720. * scale) as i32);
                        assert!(body.x >= shoulder && body.x + body.width + shoulder <= host.width);
                        assert!(body.height <= host.height);
                        assert!(shoulder <= (24. * scale).ceil() as i32);
                    }
                }
            }
        }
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
