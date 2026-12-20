use super::*;
use std::{collections::HashMap, path::Path, sync::Mutex};
use tauri_plugin_opener::OpenerExt;
use utilities::Runtime;
use walkdir::WalkDir;

pub type Icons = Mutex<HashMap<String, String>>;

#[cfg(windows)]
fn roots() -> Vec<PathBuf> {
    use windows::Win32::{
        System::Com::CoTaskMemFree,
        UI::Shell::{
            FOLDERID_CommonPrograms, FOLDERID_Programs, SHGetKnownFolderPath, KF_FLAG_DEFAULT,
        },
    };
    [FOLDERID_CommonPrograms, FOLDERID_Programs]
        .iter()
        .filter_map(|id| unsafe {
            let p = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).ok()?;
            let result = p.to_string().ok().map(PathBuf::from);
            CoTaskMemFree(Some(p.0.cast()));
            result
        })
        .collect()
}
#[cfg(target_os = "macos")]
fn roots() -> Vec<PathBuf> {
    let mut dirs = vec![
        PathBuf::from("/Applications"),
        "/System/Applications".into(),
    ];
    if let Some(home) = std::env::var_os("HOME") {
        dirs.push(PathBuf::from(home).join("Applications"))
    }
    dirs
}
#[cfg(not(any(windows, target_os = "macos")))]
fn roots() -> Vec<PathBuf> {
    vec![]
}

fn extension(p: &Path) -> String {
    p.extension()
        .and_then(|v| v.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase()
}
fn local(p: &Path) -> bool {
    p.is_absolute()
        && !p.to_string_lossy().starts_with(r"\\")
        && !p.to_string_lossy().starts_with("//")
}
#[cfg(windows)]
fn resolves(path: &Path) -> bool {
    use windows::{
        core::{Interface, HSTRING},
        Win32::{
            System::Com::*,
            UI::Shell::{IShellLinkW, ShellLink},
        },
    };
    // A link backed by a shell item rather than a file can have no filesystem path.
    unsafe {
        let initialized = CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok();
        let target = (|| -> windows::core::Result<String> {
            let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
            let file: IPersistFile = link.cast()?;
            file.Load(&HSTRING::from(path), STGM_READ)?;
            let mut buf = [0u16; 1024];
            link.GetPath(&mut buf, std::ptr::null_mut(), 0)?;
            let end = buf.iter().position(|n| *n == 0).unwrap_or(buf.len());
            Ok(String::from_utf16_lossy(&buf[..end]))
        })();
        if initialized {
            CoUninitialize()
        }
        target.is_ok_and(|name| {
            name.is_empty() || (local(Path::new(&name)) && Path::new(&name).exists())
        })
    }
}
pub(super) fn valid(path: &Path) -> bool {
    if !local(path) || path.is_symlink() || !path.exists() {
        return false;
    }
    #[cfg(windows)]
    if extension(path) == "lnk" {
        return resolves(path);
    }
    !matches!(
        extension(path).as_str(),
        "bat"
            | "cmd"
            | "ps1"
            | "vbs"
            | "js"
            | "url"
            | "command"
            | "sh"
            | "scpt"
            | "hta"
            | "wsf"
            | "wsh"
            | "jse"
            | "vbe"
            | "psm1"
            | "reg"
            | "desktop"
    )
}
fn discover(dirs: Vec<PathBuf>, bundle: bool) -> Vec<PathBuf> {
    let mut entries = Vec::new();
    for root in dirs.into_iter().filter(|p| local(p)) {
        let mut walk = WalkDir::new(root)
            .follow_links(false)
            .max_depth(6)
            .into_iter();
        while let Some(Ok(item)) = walk.by_ref().find(|v| v.is_ok()) {
            let p = item.path();
            if item.file_type().is_symlink() {
                continue;
            }
            if bundle && item.file_type().is_dir() && extension(p) == "app" {
                walk.skip_current_dir();
                if p.join("Contents/Info.plist").is_file() {
                    entries.push(p.to_owned())
                }
            } else if !bundle && item.file_type().is_file() && extension(p) == "lnk" {
                entries.push(p.to_owned())
            }
        }
    }
    entries
}
fn website(raw: &str) -> Result<String> {
    if raw.len() > 2048 || raw.contains(char::is_control) {
        return Err("Invalid address".into());
    }
    let url = url::Url::parse(raw.trim())?;
    if !matches!(url.scheme(), "https" | "http")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("Use an HTTP or HTTPS website".into());
    }
    Ok(url.into())
}
fn label(path: &Path) -> String {
    path.file_stem()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}
fn index(d: &mut Db, rows: Vec<(String, String, bool)>) -> Result<()> {
    let tx = d.sql.transaction()?;
    let mut missing = tx
        .prepare("SELECT target FROM launcher WHERE custom=0 AND available=1")?
        .query_map([], |row| row.get::<_, String>(0))?
        .collect::<rusqlite::Result<std::collections::HashSet<_>>>()?;
    let mut insert = tx.prepare_cached(
        "INSERT INTO launcher VALUES(?1,?2,?3,'app',0,?4)
        ON CONFLICT(target) DO UPDATE SET available=?4,label=?2
        WHERE custom=0 AND (available<>?4 OR label<>?2)",
    )?;
    for (target, name, available) in rows {
        missing.remove(&target);
        insert.execute(params![id(), name, target, available])?;
    }
    drop(insert);
    for target in missing {
        tx.execute("UPDATE launcher SET available=0 WHERE target=?1", [target])?;
    }
    tx.execute("DELETE FROM launcher WHERE custom=0 AND available=0 AND id NOT IN (SELECT entry FROM favorites UNION SELECT entry FROM recent)",[])?;
    tx.commit()?;
    Ok(())
}
pub fn refresh(app: &AppHandle) -> Result<()> {
    scan(app, true)
}
pub fn scan(app: &AppHandle, force: bool) -> Result<()> {
    let rt = app.state::<Runtime>();
    let mut loaded = rt.scan.lock().unwrap();
    if *loaded && !force {
        return Ok(());
    }
    let mut items = Vec::new();
    if rt.options.lock().unwrap().launcher.discover {
        items = discover(roots(), cfg!(target_os = "macos"))
            .into_iter()
            .filter_map(|p| Some((p.to_str()?.to_owned(), label(&p), valid(&p))))
            .collect();
        #[cfg(windows)]
        if let Ok(packages) = packaged::discover() {
            items.extend(packages);
        }
    }
    index(db(app)?.store()?, items)?;
    rt.icons.lock().unwrap().clear();
    *loaded = true;
    if force {
        app.emit("catalog-changed", ())?;
    }
    Ok(())
}
fn entry(d: &Db, key: &str) -> Result<(String, String)> {
    Ok(d.sql
        .query_row("SELECT target,kind FROM launcher WHERE id=?1", [key], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })?)
}
pub fn catalog(d: &Db) -> Result<Value> {
    let mut stmt = d.sql.prepare(
        "SELECT l.id,l.label,l.kind,l.custom,l.available,f.position,f.pinned,r.opened,l.target
         FROM launcher l LEFT JOIN favorites f ON l.id=f.entry LEFT JOIN recent r ON l.id=r.entry
         ORDER BY f.pinned DESC,f.position,l.label COLLATE NOCASE",
    )?;
    let rows = stmt.query_map([], |r| {
        let kind: String = r.get(2)?;
        let custom: bool = r.get(3)?;
        let available = if custom && kind != "web" {
            valid(Path::new(&r.get::<_, String>(8)?))
        } else {
            r.get(4)?
        };
        Ok(json!({
            "id": r.get::<_,String>(0)?,
            "label": r.get::<_,String>(1)?,
            "kind": kind, "custom": custom, "available": available,
            "position": r.get::<_,Option<i64>>(5)?,
            "pinned": r.get::<_,Option<bool>>(6)?.unwrap_or(false),
            "recent": r.get::<_,Option<i64>>(7)?
        }))
    })?;
    let entries = rows.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Value::Array(entries))
}
pub fn add(d: &mut Db, name: &str, target: &str, kind: &str) -> Result<()> {
    if name.trim().is_empty() || name.len() > 320 || name.contains(char::is_control) {
        return Err("Invalid label".into());
    }
    let tx = d.sql.transaction()?;
    tx.execute("INSERT INTO launcher VALUES(?1,?2,?3,?4,1,1) ON CONFLICT(target) DO UPDATE SET label=?2,custom=1,available=1",params![id(),name.trim(),target,kind])?;
    tx.execute("INSERT OR IGNORE INTO favorites(entry,position) SELECT id,(SELECT coalesce(max(position),0)+1 FROM favorites) FROM launcher WHERE target=?1",[target])?;
    tx.commit()?;
    Ok(())
}
pub fn trim(d: &rusqlite::Connection, limit: u32) -> Result<()> {
    d.execute("DELETE FROM recent WHERE entry NOT IN (SELECT entry FROM recent ORDER BY opened DESC LIMIT ?1)",[limit])?;
    Ok(())
}
fn launched(d: &mut Db, key: &str, limit: u32) -> Result<()> {
    let tx = d.sql.transaction()?;
    tx.execute(
        "INSERT OR REPLACE INTO recent VALUES(?1,?2)",
        params![key, now()],
    )?;
    trim(&tx, limit)?;
    tx.commit()?;
    Ok(())
}
fn modify(d: &mut Db, key: &str, action: &str) -> Result<()> {
    let tx = d.sql.transaction()?;
    match action {
        "favorite" => {
            tx.execute("INSERT OR IGNORE INTO favorites(entry,position) SELECT ?1,coalesce(max(position),0)+1 FROM favorites",[key])?;
        }
        "unfavorite" => {
            tx.execute("DELETE FROM favorites WHERE entry=?1", [key])?;
        }
        "pin" => {
            tx.execute(
                "UPDATE favorites SET pinned=NOT pinned WHERE entry=?1",
                [key],
            )?;
        }
        "remove" => {
            tx.execute("DELETE FROM launcher WHERE id=?1 AND custom=1", [key])?;
        }
        "forget" => {
            tx.execute("DELETE FROM recent WHERE entry=?1", [key])?;
        }
        "up" | "down" => {
            let (op, order) = if action == "up" {
                ("<", "DESC")
            } else {
                (">", "ASC")
            };
            let pair=tx.query_row(&format!("SELECT b.entry,a.position,b.position FROM favorites a JOIN favorites b ON a.pinned=b.pinned AND b.position {op} a.position WHERE a.entry=?1 ORDER BY b.position {order} LIMIT 1"),[key],|r|Ok((r.get::<_,String>(0)?,r.get::<_,i64>(1)?,r.get::<_,i64>(2)?)));
            if let Ok((other, a, b)) = pair {
                tx.execute("UPDATE favorites SET position=CASE WHEN entry=?1 THEN ?2 ELSE ?3 END WHERE entry IN (?1,?4)",params![key,b,a,other])?;
            }
        }
        _ => return Err("Unsupported change".into()),
    }
    tx.commit()?;
    Ok(())
}
fn open_local(app: &AppHandle, target: &str) -> Result<()> {
    #[cfg(windows)]
    if let Some(package) = target.strip_prefix("package:") {
        return packaged::activate(package);
    }
    if !valid(Path::new(target)) {
        return Err("Unavailable".into());
    }
    app.opener().open_path(target, None::<&str>)?;
    Ok(())
}
pub fn command(
    app: &AppHandle,
    action: String,
    key: Option<String>,
    name: Option<String>,
    address: Option<String>,
) -> Result<Value> {
    let key = key.unwrap_or_default();
    match action.as_str() {
        "refresh" => {
            refresh(app)?;
            return Ok(Value::Null);
        }
        "web" => {
            let target = website(address.as_deref().unwrap_or(""))?;
            add(
                db(app)?.store()?,
                name.as_deref().unwrap_or(""),
                &target,
                "web",
            )?;
        }
        "folder" | "file" | "app" => {
            let dialog = app.dialog().file();
            let selected = if action == "folder" {
                dialog.blocking_pick_folder()
            } else {
                dialog.blocking_pick_file()
            };
            let Some(selected) = selected else {
                return Ok(json!(false));
            };
            let selected = selected.into_path()?;
            if !local(&selected) {
                return Err("Local paths only".into());
            }
            let path = dunce::canonicalize(selected)?;
            if !valid(&path) {
                return Err("Unsupported shortcut".into());
            }
            let kind = if matches!(extension(&path).as_str(), "app" | "exe" | "lnk") {
                "app"
            } else if path.is_dir() {
                "folder"
            } else {
                "file"
            };
            if action == "app" && kind != "app" {
                return Err("Select an application".into());
            }
            let name = name
                .filter(|n| !n.trim().is_empty())
                .unwrap_or_else(|| label(&path));
            add(
                db(app)?.store()?,
                &name,
                path.to_str().ok_or("Invalid path")?,
                kind,
            )?;
        }
        "open" => {
            let (target, kind) = entry(db(app)?.store()?, &key)?;
            if kind == "web" {
                app.opener().open_url(website(&target)?, None::<&str>)?
            } else if open_local(app, &target).is_err() {
                db(app)?
                    .store()?
                    .sql
                    .execute("UPDATE launcher SET available=0 WHERE id=?1", [key])?;
                app.emit("catalog-changed", ())?;
                return Err("Item unavailable".into());
            }
            let limit = app
                .state::<Runtime>()
                .options
                .lock()
                .unwrap()
                .launcher
                .recent;
            launched(db(app)?.store()?, &key, limit)?;
        }
        "icon" => return icon(app, &key),
        _ => modify(db(app)?.store()?, &key, &action)?,
    }
    app.emit("catalog-changed", ())?;
    Ok(json!(true))
}
#[cfg(any(windows, target_os = "macos"))]
fn icon(app: &AppHandle, key: &str) -> Result<Value> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    use std::io::Cursor;
    let rt = app.state::<Runtime>();
    super::image_access();
    if let Some(image) = rt.icons.lock().unwrap().get(key) {
        return Ok(json!(image));
    }
    let (target, kind) = entry(db(app)?.store()?, key)?;
    if kind == "web" || !local(Path::new(&target)) {
        return Ok(Value::Null);
    }
    let icon = file_icon_provider::get_file_icon(target, 48)?;
    if icon.width > 96 || icon.height > 96 {
        return Ok(Value::Null);
    }
    let rgba =
        image::RgbaImage::from_raw(icon.width, icon.height, icon.pixels).ok_or("Invalid icon")?;
    let mut data = Cursor::new(Vec::new());
    rgba.write_to(&mut data, image::ImageFormat::Png)?;
    let image = format!(
        "data:image/png;base64,{}",
        STANDARD.encode(data.into_inner())
    );
    let mut cache = rt.icons.lock().unwrap();
    if cache.len() >= 128
        || image.len() + cache.values().map(String::len).sum::<usize>() > 1024 * 1024
    {
        cache.clear()
    }
    cache.insert(key.into(), image.clone());
    Ok(json!(image))
}
#[cfg(not(any(windows, target_os = "macos")))]
fn icon(_: &AppHandle, _: &str) -> Result<Value> {
    Ok(Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;
    #[test]
    fn discovery_is_bounded_and_skips_nested_apps() -> Result<()> {
        let root = tempdir()?;
        let p = root.path();
        for name in [
            "Editor.app/Contents",
            "Editor.app/Tools/Helper.app/Contents",
        ] {
            let dir = p.join(name);
            std::fs::create_dir_all(&dir)?;
            std::fs::write(dir.join("Info.plist"), "fixture")?;
        }
        std::fs::write(p.join("Tool.lnk"), "fixture")?;
        assert_eq!(discover(vec![p.into()], true).len(), 1);
        assert_eq!(discover(vec![p.into()], false).len(), 1);
        assert!(!valid(Path::new("relative.exe")));
        assert!(!valid(&p.join("missing")));
        assert!(website("javascript:alert(1)").is_err());
        assert!(website("file:///tmp/test").is_err());
        assert!(website("https://example.test").is_ok());
        Ok(())
    }
    #[test]
    fn favorites_order_and_history_persist() -> Result<()> {
        let t = tempdir()?;
        let mut d = Db::open(t.path().into())?;
        for host in ["one", "two", "three"] {
            add(&mut d, host, &format!("https://{host}.test"), "web")?;
        }
        let list = catalog(&d)?;
        let key = list[1]["id"].as_str().unwrap();
        modify(&mut d, key, "up")?;
        assert_eq!(catalog(&d)?[0]["label"], "two");
        modify(&mut d, key, "pin")?;
        launched(&mut d, key, 2)?;
        drop(d);
        let mut d = Db::open(t.path().into())?;
        assert_eq!(catalog(&d)?[0]["pinned"], true);
        assert!(catalog(&d)?[0]["recent"].is_number());
        trim(&d.sql, 0)?;
        assert!(catalog(&d)?[0]["recent"].is_null());
        modify(&mut d, key, "remove")?;
        assert_eq!(catalog(&d)?.as_array().unwrap().len(), 2);
        Ok(())
    }
}
