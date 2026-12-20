use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use std::{
    fs,
    io::{Cursor, Write},
    path::Path,
};
use tauri_plugin_opener::OpenerExt;
use walkdir::WalkDir;

fn copy(source: &Path, target: &Path) -> Result<u64> {
    let mut bytes = 0;
    for (n, item) in WalkDir::new(source)
        .follow_links(false)
        .into_iter()
        .enumerate()
    {
        let entry = item?;
        if n >= 10000 || entry.file_type().is_symlink() {
            return Err("Unsupported folder".into());
        }
        let path = if n == 0 {
            target.to_owned()
        } else {
            target.join(entry.path().strip_prefix(source)?)
        };
        if entry.file_type().is_dir() {
            fs::create_dir(path)?;
        } else if entry.file_type().is_file() {
            bytes += entry.metadata()?.len();
            if bytes > 512 * 1024 * 1024 {
                return Err("Copy exceeds 512 MB".into());
            }
            fs::copy(entry.path(), path)?;
        } else {
            return Err("Unsupported file".into());
        }
    }
    Ok(bytes)
}

impl Db {
    pub fn resolve(&self, key: &str, managed: bool, name: &str, source: String) -> Result<PathBuf> {
        if managed {
            if Path::new(name).file_name().and_then(|s| s.to_str()) != Some(name) {
                return Err("Invalid name".into());
            }
            Ok(self.object(key)?.join(name))
        } else {
            let path = PathBuf::from(source);
            if !path.is_absolute() {
                return Err("Invalid reference".into());
            }
            Ok(path)
        }
    }
    pub fn path(&self, key: &str) -> Result<PathBuf> {
        let (managed, name, source): (bool, String, String) = self.sql.query_row(
            "SELECT managed,title,source FROM shelf WHERE id=?1",
            [key],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        let path = self.resolve(key, managed, &name, source)?;
        if path.is_symlink() || !path.exists() {
            return Err("File unavailable".into());
        }
        Ok(path)
    }
    pub fn add(&self, path: &Path) -> Result<bool> {
        self.store_path(path, self.prefs.shelf.managed)
    }
    pub fn store_path(&self, path: &Path, managed: bool) -> Result<bool> {
        if !path.is_absolute()
            || path.is_symlink()
            || path.to_string_lossy().starts_with(r"\\")
            || path.to_string_lossy().starts_with("//")
        {
            return Err("Local items only".into());
        }
        let path = dunce::canonicalize(path)?;
        let m = path.metadata()?;
        let source = path.to_str().ok_or("Invalid path")?;
        let root = dunce::canonicalize(&self.root)?;
        if path.starts_with(&root) || !(m.is_dir() || m.is_file()) {
            return Err("Unsupported item".into());
        }
        if self
            .sql
            .prepare("SELECT 1 FROM shelf WHERE source=?1")?
            .exists([source])?
        {
            return Ok(false);
        }
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .ok_or("Missing name")?;
        let key = id();

        let size = if managed {
            if root.starts_with(&path) {
                return Err("Recursive directory".into());
            }
            let dir = self.stage_object(&key)?;
            copy(&path, &dir.join(name))?
        } else if m.is_file() {
            m.len()
        } else {
            0
        };
        let kind = if m.is_dir() {
            "folder".into()
        } else {
            path.extension()
                .and_then(|x| x.to_str())
                .unwrap_or("file")
                .to_lowercase()
        };
        self.sql.execute(
            "INSERT INTO shelf(id,source,managed,title,kind,size,created)
             VALUES(?1,?2,?3,?4,?5,?6,?7)",
            params![key, source, managed, name, kind, size as i64, now()],
        )?;
        Ok(true)
    }
    pub fn add_many(&mut self, paths: Vec<PathBuf>) -> Result<Value> {
        let mut added = 0;
        let mut failed = 0;
        let mut retained = Vec::new();
        for path in paths {
            match self.add(&path) {
                Ok(true) => added += 1,
                Ok(false) => {}
                Err(_) => {
                    failed += 1;
                    continue;
                }
            }
            if let Ok(source) = dunce::canonicalize(path) {
                retained.push(source);
            }
        }
        self.clean()?;
        // Retention can remove earlier rows in a large drop. Never issue stale IDs.
        let mut find = self
            .sql
            .prepare_cached("SELECT id FROM shelf WHERE source=?1")?;
        let mut ids = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for source in retained {
            if !seen.insert(source.clone()) {
                continue;
            }
            if let Ok(key) = find.query_row([source.to_string_lossy().as_ref()], |r| {
                r.get::<_, String>(0)
            }) {
                ids.push(key);
                if ids.len() == 1000 {
                    break;
                }
            }
        }
        Ok(json!({"added":added,"failed":failed,"ids":ids}))
    }
}

// Only cache small shelf previews. Never retain clipboard data or full previews.
struct Preview {
    path: PathBuf,
    modified: std::time::SystemTime,
    len: u64,
    url: String,
}
static CACHE: Mutex<Vec<Preview>> = Mutex::new(Vec::new());
pub(super) fn expire_previews() {
    if let Ok(mut cache) = CACHE.try_lock() {
        cache.clear();
    }
}
pub fn shelf_thumbnail(path: PathBuf) -> Result<Value> {
    super::image_access();
    let metadata = path.metadata()?;
    let Ok(modified) = metadata.modified() else {
        return thumbnail(path, false);
    };
    let len = metadata.len();
    let mut cache = CACHE.lock().map_err(|_| "Preview unavailable")?;
    if let Some(entry) = cache
        .iter()
        .find(|e| e.path == path && e.len == len && e.modified == modified)
    {
        return Ok(Value::String(entry.url.clone()));
    }
    let value = thumbnail(path.clone(), false)?;
    if let Some(url) = value.as_str() {
        const LIMIT: usize = 3 * 1024 * 1024;
        cache.retain(|e| e.path != path);
        let mut size = cache.iter().map(|e| e.url.len()).sum::<usize>() + url.len();
        while !cache.is_empty() && (cache.len() >= 96 || size > LIMIT) {
            size -= cache.remove(0).url.len();
        }
        if size <= LIMIT {
            cache.push(Preview {
                path,
                modified,
                len,
                url: url.to_owned(),
            })
        }
    }
    Ok(value)
}
pub fn thumbnail(path: PathBuf, large: bool) -> Result<Value> {
    // Bound peak memory even when many thumbnails enter the viewport together.
    static DECODER: Mutex<()> = Mutex::new(());
    let _guard = DECODER.lock().map_err(|_| "Preview unavailable")?;
    if path.metadata()?.len() > 32 * 1024 * 1024 {
        return Err("File too large".into());
    }
    let mut reader = image::ImageReader::open(path)?.with_guessed_format()?;
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(8192);
    limits.max_image_height = Some(8192);
    limits.max_alloc = Some(96 * 1024 * 1024);
    reader.limits(limits);
    let edge = if large { 640 } else { 128 };
    let mut buf = Cursor::new(Vec::new());
    reader
        .decode()?
        .thumbnail(edge, edge)
        .write_to(&mut buf, image::ImageFormat::Png)?;
    Ok(json!(format!(
        "data:image/png;base64,{}",
        STANDARD.encode(buf.into_inner())
    )))
}

pub fn export(path: &Path, body: &str) -> Result<()> {
    let mut file = tempfile::NamedTempFile::new_in(path.parent().ok_or("Invalid destination")?)?;
    file.write_all(body.as_bytes())?;
    file.as_file().sync_all()?;
    file.persist_noclobber(path)?;
    Ok(())
}
pub fn transfer(app: &AppHandle, action: &str, path: PathBuf) -> Result<()> {
    match action {
        "open" if launcher::valid(&path) => app
            .opener()
            .open_path(path.to_str().ok_or("Invalid path")?, None::<&str>)?,
        "reveal" => app.opener().reveal_item_in_dir(path)?,
        #[cfg(any(windows, target_os = "macos"))]
        "drag" => {
            let window = app.get_webview_window("main").ok_or("Window unavailable")?;
            app.run_on_main_thread(move || {
                let handle = window.clone();
                if drag::start_drag(
                    &window,
                    drag::DragItem::Files(vec![path]),
                    drag::Image::Raw(include_bytes!("../../icons/icon.png").to_vec()),
                    move |_, _| {
                        let _ = handle.emit("drag-finished", true);
                    },
                    Default::default(),
                )
                .is_err()
                {
                    let _ = window.emit("drag-finished", false);
                }
            })?;
        }
        _ => return Err("Unsupported action".into()),
    }
    Ok(())
}
