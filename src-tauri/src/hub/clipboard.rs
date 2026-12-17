use super::*;
use clipboard_rs::{
    common::{RustImage, RustImageData},
    Clipboard, ClipboardContext, ClipboardHandler, ClipboardWatcher, ClipboardWatcherContext,
    ContentFormat, WatcherShutdown,
};
use std::{fs, time::Duration};

#[cfg(windows)]
fn source() -> Option<String> {
    use windows::{
        core::PWSTR,
        Win32::{
            Foundation::CloseHandle,
            System::{DataExchange::GetClipboardOwner, Threading::*},
            UI::WindowsAndMessaging::GetWindowThreadProcessId,
        },
    };
    // Query only the clipboard owner's executable name.
    unsafe {
        let mut pid = 0;
        GetWindowThreadProcessId(GetClipboardOwner().ok()?, Some(&mut pid));
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut size = buf.len() as u32;
        let result = QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_FORMAT(0),
            PWSTR(buf.as_mut_ptr()),
            &mut size,
        );
        let _ = CloseHandle(handle);
        result.ok()?;
        let path = String::from_utf16_lossy(&buf[..size as usize]);
        Some(
            std::path::Path::new(&path)
                .file_name()?
                .to_string_lossy()
                .into_owned(),
        )
    }
}
#[cfg(target_os = "macos")]
fn source() -> Option<String> {
    let app = objc2_app_kit::NSWorkspace::sharedWorkspace().frontmostApplication()?;
    let bundle = app.bundleIdentifier()?.to_string();
    let name = app.localizedName()?.to_string();
    Some(format!("{bundle} {name}"))
}
#[cfg(not(any(windows, target_os = "macos")))]
fn source() -> Option<String> {
    None
}

impl Recording {
    pub fn active(&self) -> bool {
        self.enabled && !self.paused
    }
    pub fn allowed(&self, owner: Option<String>, formats: &[String]) -> bool {
        if !self.active() || formats.is_empty() {
            return false;
        }
        if formats.iter().any(|v| {
            [
                "concealed",
                "transient",
                "password",
                "excludeclipboard",
                "canincludeinclipboardhistory",
                "canuploadtocloudclipboard",
                "confidential",
                "keepass",
                "bitwarden",
                "1password",
            ]
            .iter()
            .any(|f| v.to_ascii_lowercase().contains(f))
        }) {
            return false;
        }
        let owner = owner.unwrap_or_default().to_lowercase();
        if owner.is_empty() && !self.exclude.trim().is_empty() {
            return false;
        }
        ![
            "1password",
            "bitwarden",
            "keepass",
            "dashlane",
            "lastpass",
            "protonpass",
            "proton pass",
            "passwords",
            "enpass",
            "nordpass",
        ]
        .into_iter()
        .chain(self.exclude.split(',').map(str::trim))
        .any(|name| !name.is_empty() && owner.contains(&name.to_lowercase()))
    }
}
pub fn classify(text: &str) -> &'static str {
    let t = text.trim();
    if (t.starts_with("https://") || t.starts_with("http://")) && !t.contains(char::is_whitespace) {
        "url"
    } else if [
        "=>",
        "const ",
        "function ",
        "def ",
        "fn ",
        "import ",
        "let ",
        "class ",
        "();",
        "</",
    ]
    .iter()
    .any(|pattern| t.contains(pattern))
    {
        "code"
    } else {
        "text"
    }
}
fn sensitive(text: &str) -> bool {
    if text.split_whitespace().any(|part| {
        part.contains("://")
            && part.contains('@')
            && url::Url::parse(part)
                .is_ok_and(|u| !u.username().is_empty() || u.password().is_some())
    }) {
        return true;
    }
    let lower = text.to_ascii_lowercase();
    [
        "github_pat_",
        "ghp_",
        "authorization:",
        "sk_live_",
        "xoxb-",
        "access_key",
        "password",
        "passcode",
        "secret",
        "bearer ",
        "private key",
        "api_key",
        "api-key",
        "token",
        "otp",
        "verification code",
    ]
    .iter()
    .any(|p| lower.contains(p))
        || (4..=19).contains(&text.chars().filter(char::is_ascii_digit).count())
            && text
                .chars()
                .all(|c| c.is_ascii_digit() || c.is_whitespace() || c == '-')
        || (text.len() >= 12
            && !text.contains(char::is_whitespace)
            && text.contains(|c: char| c.is_ascii_digit())
            && text.contains(|c: char| c.is_uppercase())
            && text.contains(|c: char| c.is_lowercase())
            && !text.starts_with("http"))
}
fn digest(kind: &str, data: &[u8]) -> String {
    let mut h = blake3::Hasher::new();
    h.update(kind.as_bytes());
    h.update(data);
    h.finalize().to_hex().to_string()
}
impl Db {
    pub fn record(&mut self, kind: &str, body: &str, image: &[u8]) -> Result<bool> {
        let prefs = &self.prefs.clipboard;
        let data = if kind == "image" {
            image
        } else {
            body.as_bytes()
        };
        if !prefs.active() || data.is_empty() || data.len() > prefs.mb as usize * 1024 * 1024 {
            return Ok(false);
        }
        let hash = digest(kind, data);
        if self.echo.take().as_ref() == Some(&hash)
            || !prefs.types.iter().any(|k| k == kind)
            || prefs.sensitive && matches!(kind, "text" | "code" | "url") && sensitive(body)
        {
            return Ok(false);
        }
        if self.sql.execute(
            "UPDATE clipboard SET created=?1 WHERE digest=?2",
            params![now(), hash],
        )? > 0
        {
            return Ok(true);
        }
        let key = id();
        let bytes = data.len() as i64;
        if kind == "image" {
            let dir = self.stage_object(&key)?;
            fs::write(dir.join("image.png"), data)?;
        }
        let tx = self.sql.transaction()?;
        tx.execute(
            "INSERT INTO clipboard(id,digest,body,kind,size,created) VALUES(?1,?2,?3,?4,?5,?6)",
            params![key, hash, body, kind, bytes, now()],
        )?;
        if kind == "image" {
            tx.execute("INSERT INTO attachments VALUES(?1,?2)", params![key, bytes])?;
        }
        tx.commit()?;
        self.expire_clipboard()?;
        Ok(true)
    }
    #[cfg(all(test, any(windows, target_os = "macos")))]
    pub fn capture(&mut self) -> Result<bool> {
        read_clipboard(&self.prefs.clipboard.clone(), |kind, body, bytes| {
            self.record(kind, body, bytes)
        })
    }
    pub fn copy(&mut self, module: Module, key: &str) -> Result<()> {
        let (kind, body): (String, String) = match module {
            Module::Clipboard => {
                self.sql
                    .query_row("SELECT kind,body FROM clipboard WHERE id=?1", [key], |r| {
                        Ok((r.get(0)?, r.get(1)?))
                    })?
            }
            Module::Shelf => (
                "text".into(),
                self.path(key)?.to_string_lossy().into_owned(),
            ),
            Module::Notes => (
                "text".into(),
                self.sql
                    .query_row("SELECT body FROM notes WHERE id=?1", [key], |r| r.get(0))?,
            ),
        };
        let ctx = ClipboardContext::new()?;
        let written = match kind.as_str() {
            "files" => {
                ctx.set_files(serde_json::from_str(&body)?)?;
                digest("files", body.as_bytes())
            }
            "image" => {
                let bytes = fs::read(self.object(key)?.join("image.png"))?;
                ctx.set_image(RustImageData::from_bytes(&bytes)?)?;
                digest("image", &bytes)
            }
            _ => {
                let hash = digest(classify(&body), body.as_bytes());
                ctx.set_text(body)?;
                hash
            }
        };
        self.echo = self.prefs.clipboard.active().then_some(written);
        Ok(())
    }
}
fn read_clipboard(
    p: &Recording,
    mut save: impl FnMut(&str, &str, &[u8]) -> Result<bool>,
) -> Result<bool> {
    if !p.active() {
        return Ok(false);
    }
    let clip = ClipboardContext::new()?;
    if !p.allowed(source(), &clip.available_formats()?) {
        return Ok(false);
    }
    if clip.has(ContentFormat::Files) {
        if !p.types.iter().any(|k| k == "files") {
            return Ok(false);
        }
        let files = clip.get_files()?;
        if files.is_empty() {
            return Ok(false);
        }
        save("files", &serde_json::to_string(&files)?, &[])
    } else if clip.has(ContentFormat::Image) {
        if !p.types.iter().any(|k| k == "image") {
            return Ok(false);
        }
        let image = clip.get_image()?;
        let (w, h) = image.get_size();
        if u64::from(w) * u64::from(h) > 16_777_216 {
            return Ok(false);
        }
        save("image", "", image.to_png()?.get_bytes())
    } else if clip.has(ContentFormat::Text) {
        if !p
            .types
            .iter()
            .any(|k| matches!(k.as_str(), "text" | "url" | "code"))
        {
            return Ok(false);
        }
        let body = clip.get_text()?;
        if body.len() > p.mb as usize * 1024 * 1024 {
            return Ok(false);
        }
        save(classify(&body), &body, &[])
    } else {
        Ok(false)
    }
}
struct Listener(AppHandle);
impl ClipboardHandler for Listener {
    fn on_clipboard_change(&mut self) {
        // Never block unrelated database reads during native clipboard access or PNG encoding.
        let result = (|| {
            let prefs = db(&self.0)?.store()?.prefs.clipboard.clone();
            read_clipboard(&prefs, |kind, body, bytes| {
                let mut state = db(&self.0)?;
                let store = state.store()?;
                if store.prefs.clipboard != prefs {
                    return Ok(false);
                }
                store.record(kind, body, bytes)
            })
        })();
        match result {
            Ok(true) => {
                let _ = self.0.emit("hub-changed", "clipboard");
            }
            Err(_) => {
                let _ = self
                    .0
                    .emit("hub-warning", "Clipboard item could not be recorded");
            }
            _ => {}
        }
    }
}
pub fn watch(app: &AppHandle, p: &Recording) -> Result<Option<WatcherShutdown>> {
    if !p.active() {
        return Ok(None);
    }
    let mut watcher =
        ClipboardWatcherContext::new_with_interval(Duration::from_millis(p.interval))?;
    watcher.add_handler(Listener(app.clone()));
    let shutdown = watcher.get_shutdown_channel();
    std::thread::Builder::new()
        .name("clipboard".into())
        .spawn(move || watcher.start_watch())?;
    Ok(Some(shutdown))
}
