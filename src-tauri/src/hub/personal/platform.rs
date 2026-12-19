use super::*;
#[cfg(target_os = "macos")]
mod apple {
    use super::*;
    use std::{
        ffi::{c_char, CStr, CString},
        process::Command as Proc,
        sync::OnceLock,
    };
    extern "C" {
        fn dn_calendar(request: *const c_char, callback: extern "C" fn()) -> *mut c_char;
        fn dn_close();
    }
    static HANDLE: OnceLock<AppHandle> = OnceLock::new();
    extern "C" fn reload() {
        if let Some(app) = HANDLE.get() {
            let _ = app.emit("planner-changed", ());
        }
    }
    fn request(app: &AppHandle, data: Value) -> Result<Value> {
        HANDLE.get_or_init(|| app.clone());
        let data = CString::new(data.to_string())?;
        // The adapter copies its result with strdup. Never pass borrowed pointers to callbacks.
        unsafe {
            let ptr = dn_calendar(data.as_ptr(), reload);
            if ptr.is_null() {
                return Err("Calendar unavailable".into());
            }
            let result = serde_json::from_slice(CStr::from_ptr(ptr).to_bytes());
            libc::free(ptr.cast());
            Ok(result?)
        }
    }
    pub fn disable() {
        unsafe { dn_close() }
    }
    pub fn calendars(app: &AppHandle, ask: bool) -> Result<Value> {
        if !options(app).external {
            return Err("Disabled".into());
        }
        request(app, json!({"ask":ask}))
    }
    pub fn events(app: &AppHandle, x: &Query, p: &Prefs) -> Result<Value> {
        let mut data = request(
            app,
            json!({"from":x.from,"to":x.to,"calendars":p.calendars,"q":x.q}),
        )?;
        for row in data.as_array_mut().ok_or("Calendar unavailable")? {
            if !meeting(row["url"].as_str().unwrap_or("")) {
                row["url"] = json!("");
            }
        }
        Ok(data)
    }
    pub fn shortcuts() -> Result<Value> {
        let out = Proc::new("/usr/bin/shortcuts").arg("list").output()?;
        if !out.status.success() || out.stdout.len() > 1024 * 1024 {
            return Err("Shortcuts unavailable".into());
        }
        Ok(json!(std::str::from_utf8(&out.stdout)?
            .lines()
            .filter(|s| !s.is_empty()
                && !s.starts_with('-')
                && !s.contains(char::is_control)
                && s.len() < 500)
            .take(500)
            .collect::<Vec<_>>()))
    }
    pub fn run(app: &AppHandle, key: &str) -> Result<()> {
        use std::process::Stdio;
        let mut cmd = match key {
            "sleep" => {
                let mut c = Proc::new("/usr/bin/pmset");
                c.arg("sleepnow");
                c
            }
            "mute" | "volumeUp" | "volumeDown" | "appearance" => {
                let script=match key{
 "mute"=>"set volume output muted (not (output muted of (get volume settings)))",
 "volumeUp"=>"set volume output volume ((output volume of (get volume settings)) + 5)",
 "volumeDown"=>"set volume output volume ((output volume of (get volume settings)) - 5)",
 _=>"tell application \"System Events\" to tell appearance preferences to set dark mode to not dark mode"
 };
                let mut c = Proc::new("/usr/bin/osascript");
                c.args(["-e", script]);
                c
            }
            _ if key.starts_with("apple:") => {
                let name = &key[6..];
                if !options(app).order.iter().any(|s| s == key)
                    || !shortcuts()?
                        .as_array()
                        .is_some_and(|v| v.iter().any(|n| n == name))
                {
                    return Err("Unknown shortcut".into());
                }
                let mut c = Proc::new("/usr/bin/shortcuts");
                c.args(["run", name]);
                c
            }
            _ => {
                let pane = match key {
                    "settings" => "",
                    "display" | "brightness" => "com.apple.Displays-Settings.extension",
                    "bluetooth" => "com.apple.BluetoothSettings",
                    "wifi" => "com.apple.wifi-settings-extension",
                    "sound" => "com.apple.Sound-Settings.extension",
                    "concentration" => "com.apple.Focus-Settings.extension",
                    "lock" => "com.apple.Lock-Screen-Settings.extension",
                    _ => return Err("Unsupported action".into()),
                };
                app.opener()
                    .open_url(format!("x-apple.systempreferences:{pane}"), None::<&str>)?;
                return Ok(());
            }
        };
        if !cmd
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()?
            .success()
        {
            return Err("Command failed".into());
        }
        Ok(())
    }
}
#[cfg(target_os = "macos")]
pub use apple::{calendars, disable, events, shortcuts};
#[cfg(not(target_os = "macos"))]
pub fn calendars(_: &AppHandle, _: bool) -> Result<Value> {
    Err("Unsupported".into())
}
#[cfg(not(target_os = "macos"))]
pub fn events(_: &AppHandle, _: &Query, _: &Prefs) -> Result<Value> {
    Err("Unsupported".into())
}
#[cfg(not(target_os = "macos"))]
pub fn disable() {}
#[cfg(not(target_os = "macos"))]
pub fn shortcuts() -> Result<Value> {
    Err("Unsupported".into())
}

pub fn system(app: &AppHandle, key: &str, confirmed: bool) -> Result<()> {
    if cfg!(any(test, feature = "smoke"))
        || (!confirmed && (matches!(key, "sleep" | "lock") || key.starts_with("apple:")))
    {
        return Err("Confirmation required".into());
    }
    #[cfg(target_os = "macos")]
    return apple::run(app, key);
    #[cfg(windows)]
    {
        use windows::Win32::System::{Power::SetSuspendState, Shutdown::LockWorkStation};
        match key {
            "lock" => unsafe { LockWorkStation()? },
            "sleep" => {
                if !unsafe { SetSuspendState(false, false, false) } {
                    return Err("Sleep unavailable".into());
                }
            }
            "volumeUp" | "volumeDown" | "mute" => audio(key)?,
            _ => {
                let pane = match key {
                    "settings" => "",
                    "display" | "brightness" => "display",
                    "sound" => "sound",
                    "bluetooth" => "bluetooth",
                    "wifi" => "network-wifi",
                    "appearance" => "colors",
                    "concentration" => "focus",
                    _ => return Err("Unsupported".into()),
                };
                app.opener()
                    .open_url(format!("ms-settings:{pane}"), None::<&str>)?;
            }
        }
        Ok(())
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = app;
        Err("Unsupported".into())
    }
}
#[cfg(windows)]
fn audio(key: &str) -> windows::core::Result<()> {
    use windows::Win32::{
        Media::Audio::{
            eMultimedia, eRender, Endpoints::IAudioEndpointVolume, IMMDeviceEnumerator,
            MMDeviceEnumerator,
        },
        System::Com::*,
    };
    unsafe {
        let initialized = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let result = (|| {
            let devices: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let device = devices.GetDefaultAudioEndpoint(eRender, eMultimedia)?;
            let volume: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None)?;
            let context = std::ptr::null();
            match key {
                "volumeUp" => volume.VolumeStepUp(context),
                "volumeDown" => volume.VolumeStepDown(context),
                _ => volume.SetMute(!volume.GetMute()?.as_bool(), context),
            }
        })();
        if initialized {
            CoUninitialize()
        }
        result
    }
}
