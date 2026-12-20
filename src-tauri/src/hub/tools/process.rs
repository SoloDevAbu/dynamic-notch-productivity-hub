use super::*;
#[cfg(windows)]
use std::fs;
use std::{
    io::{self, Write},
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
};
use tempfile::{Builder, NamedTempFile};

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Options {
    pub format: String,
    pub quality: u8,
    pub width: u32,
    pub height: u32,
    pub resize: String,
    pub percent: u32,
    pub flatten: bool,
    pub strip: bool,
    pub level: u8,
    pub max_mb: u64,
    pub entries: usize,
    pub naming: String,
    pub beside: bool,
    pub workers: usize,
    pub cleanup: bool,
    pub notify: bool,
    pub shelf: bool,
}
impl Default for Options {
    fn default() -> Self {
        serde_json::from_str(include_str!("../../../../src/hub/tools.json")).unwrap()
    }
}
impl Options {
    pub fn validate(&self) -> Result<()> {
        if !["png", "jpeg", "webp", "bmp", "tiff", "gif"].contains(&self.format.as_str())
            || !["fit", "fill", "crop", "stretch", "percent"].contains(&self.resize.as_str())
            || !["suffix", "prefix", "original"].contains(&self.naming.as_str())
            || !(1..=100).contains(&self.quality)
            || !(1..=8192).contains(&self.width)
            || !(1..=8192).contains(&self.height)
            || !(1..=400).contains(&self.percent)
            || self.level > 9
            || !(1..=4096).contains(&self.max_mb)
            || !(1..=10000).contains(&self.entries)
            || !(1..=2).contains(&self.workers)
        {
            return Err("Invalid tool settings".into());
        }
        Ok(())
    }
}

#[derive(Clone, Copy, Deserialize, Serialize, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub enum Op {
    Video,
    Frame,
    Soundtrack,
    Audio,
    JoinAudio,
    Convert,
    Resize,
    Compress,
    Strip,
    Zip,
    Extract,
    Gzip,
    Gunzip,
    Merge,
    Split,
    Pages,
    Remove,
    Reorder,
    Rotate,
    ImagePdf,
    Optimize,
}
#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Plan {
    pub op: Op,
    #[serde(default)]
    pub media: media::Media,
    pub options: Options,
    #[serde(default)]
    pub pages: String,
    #[serde(default)]
    pub every: u32,
    #[serde(default)]
    pub degrees: i64,
    #[serde(default)]
    pub selected: Vec<usize>,
    #[serde(default)]
    pub separate: bool,
}
impl Plan {
    pub fn grouped(&self) -> bool {
        matches!(self.op, Op::Merge | Op::ImagePdf | Op::JoinAudio)
            || self.op == Op::Zip && !self.separate
    }
    pub fn validate(&self) -> Result<()> {
        self.options.validate()?;
        self.media.validate(self.op)?;
        if self.pages.len() > 8192
            || self.selected.len() > self.options.entries
            || self.every > 1000
            || self.op == Op::Rotate && ![90, 180, 270].contains(&self.degrees)
        {
            return Err("Invalid operation settings".into());
        }
        Ok(())
    }
}

#[derive(Clone)]
pub struct Source {
    pub path: PathBuf,
    pub beside: PathBuf,
}
impl Source {
    pub fn new(path: PathBuf) -> Result<Self> {
        local(&path)?;
        let beside = path
            .parent()
            .ok_or("Choose an item below the drive root")?
            .to_owned();
        Ok(Self { path, beside })
    }
}
pub fn local(path: &Path) -> Result<()> {
    let text = path.to_string_lossy();
    if !path.is_absolute() || text.starts_with(r"\\") || text.starts_with("//") || path.is_symlink()
    {
        return Err("Choose a local item without links".into());
    }
    let meta = path.symlink_metadata()?;
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return Err("Reparse points are unsupported".into());
        }
    }
    if !meta.is_dir() && !meta.is_file() {
        return Err("Unsupported item".into());
    }
    Ok(())
}
pub struct Progress<'a> {
    pub cancel: &'a AtomicBool,
    pub report: &'a dyn Fn(u64, u64),
}
impl Progress<'_> {
    pub fn check(&self) -> Result<()> {
        if self.cancel.load(Ordering::Relaxed) {
            Err("Cancelled".into())
        } else {
            Ok(())
        }
    }
    pub fn update(&self, done: u64, total: u64) -> Result<()> {
        self.check()?;
        (self.report)(done, total);
        Ok(())
    }
}
pub struct Product {
    pub path: PathBuf,
    pub before: u64,
    pub after: u64,
}
fn name(path: &Path, ext: &str, method: &str, n: usize) -> String {
    let base = path.file_stem().and_then(|s| s.to_str()).unwrap_or("File");
    let tag = if n > 0 {
        format!(" ({n})")
    } else {
        String::new()
    };
    let tail = if ext.is_empty() {
        String::new()
    } else {
        format!(".{ext}")
    };
    match method {
        "prefix" => format!("Processed {base}{tag}{tail}"),
        "original" => format!("{base}{tag}{tail}"),
        _ => format!("{base} - processed{tag}{tail}"),
    }
}
// Directories require an exclusive publish, even when an empty destination already exists.
fn publish_dir(from: &Path, to: &Path) -> io::Result<()> {
    #[cfg(windows)]
    {
        fs::rename(from, to)
    }
    #[cfg(any(target_os = "macos", target_os = "linux"))]
    {
        use std::{ffi::CString, os::unix::ffi::OsStrExt};
        let from = CString::new(from.as_os_str().as_bytes())?;
        let to = CString::new(to.as_os_str().as_bytes())?;
        // SAFETY: both NUL-terminated paths remain alive throughout this call.
        #[cfg(target_os = "linux")]
        let result = unsafe {
            libc::renameat2(
                libc::AT_FDCWD,
                from.as_ptr(),
                libc::AT_FDCWD,
                to.as_ptr(),
                libc::RENAME_NOREPLACE,
            )
        };
        #[cfg(target_os = "macos")]
        let result = unsafe { libc::renamex_np(from.as_ptr(), to.as_ptr(), libc::RENAME_EXCL) };
        if result == 0 {
            Ok(())
        } else {
            Err(io::Error::last_os_error())
        }
    }
}
fn commit(mut tmp: NamedTempFile, make: impl Fn(usize) -> PathBuf) -> Result<PathBuf> {
    tmp.flush()?;
    tmp.as_file().sync_all()?;
    for i in 0..10000 {
        let target = make(i);
        match tmp.persist_noclobber(&target) {
            Ok(_) => return Ok(target),
            Err(err) if err.error.kind() == io::ErrorKind::AlreadyExists => tmp = err.file,
            Err(err) => return Err(err.error.into()),
        }
    }
    Err("Too many filename conflicts".into())
}
// Heavy decoders share one permit, even with two queue workers.
static DECODER: Mutex<()> = Mutex::new(());
pub fn execute(
    inputs: &[Source],
    folder: Option<&Path>,
    plan: &Plan,
    progress: &Progress<'_>,
) -> Result<Product> {
    use Op::*;
    plan.validate()?;
    progress.check()?;
    let _permit = if matches!(plan.op, Zip | Extract | Gzip | Gunzip) {
        None
    } else {
        loop {
            progress.check()?;
            match DECODER.try_lock() {
                Ok(lock) => break Some(lock),
                Err(std::sync::TryLockError::Poisoned(e)) => break Some(e.into_inner()),
                Err(std::sync::TryLockError::WouldBlock) => {
                    std::thread::sleep(Duration::from_millis(40))
                }
            }
        }
    };
    progress.check()?;
    let first = inputs.first().ok_or("No inputs")?;
    let dir = folder.unwrap_or(&first.beside);
    local(dir)?;
    if !dir.is_dir() {
        return Err("Output directory unavailable".into());
    }
    let mut before = 0;
    for input in inputs {
        local(&input.path)?;
        if input.path.is_dir() {
            if plan.op != Zip
                || dunce::canonicalize(dir)?.starts_with(dunce::canonicalize(&input.path)?)
            {
                return Err("Choose an output outside the selected folder".into());
            }
        } else {
            before += input.path.metadata()?.len()
        }
    }
    let p = &first.path;
    let opts = &plan.options;
    let make = |ext: &str, i| dir.join(name(p, ext, &opts.naming, i));
    if matches!(plan.op, Extract | Split) {
        let stage = Builder::new().prefix(".notch-").tempdir_in(dir)?;
        let after = if plan.op == Extract {
            archive::extract(p, stage.path(), plan, progress)?
        } else {
            pdf::split(p, stage.path(), plan, progress)?
        };
        progress.check()?;
        for n in 0..10000 {
            let target = make("", n);
            if target.try_exists()? {
                continue;
            }
            match publish_dir(stage.path(), &target) {
                Ok(()) => {
                    let _ = stage.keep();
                    return Ok(Product {
                        path: target,
                        before,
                        after,
                    });
                }
                Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
                Err(e) => return Err(e.into()),
            }
        }
        return Err("Too many filename conflicts".into());
    }
    let mut tmp = Builder::new().prefix(".notch-").tempfile_in(dir)?;
    let f = tmp.as_file_mut();
    let ext = match plan.op {
        Video | Frame | Soundtrack | Audio | JoinAudio => {
            media::render(inputs, plan, tmp.path(), progress)?
        }
        Zip => {
            before = archive::create(inputs, f, opts, progress)?;
            "zip"
        }
        Gzip | Gunzip => archive::gzip(p, f, plan, progress)?,
        Convert | Resize | Compress | Strip => pictures::write(p, f, plan, progress)?,
        _ => {
            pdf::write(inputs, f, plan, progress)?;
            "pdf"
        }
    };
    progress.check()?;
    let after = tmp.as_file().metadata()?.len();
    if after == 0 && plan.op != Gunzip {
        return Err("Empty result".into());
    }
    let path = commit(tmp, |i| make(ext, i))?;
    Ok(Product {
        path,
        before,
        after,
    })
}
pub fn inspect(path: &Path, opts: &Options, offset: usize) -> Result<Value> {
    local(path)?;
    let format = kind(path);
    let _permit = if matches!(format.as_str(), "audio" | "video") {
        DECODER
            .try_lock()
            .map_err(|_| "Inspector busy · retry when processing finishes")?
    } else {
        DECODER
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    };
    match format.as_str() {
        "audio" | "video" => {
            let data = media::probe(path, &AtomicBool::new(false))?;
            Ok(json!({"streams":data["streams"],"duration":data["format"]["duration"]}))
        }
        "pdf" => pdf::inspect(path),
        "zip" => archive::inspect(path, opts, offset),
        "image" => pictures::inspect(path),
        _ => Ok(json!({})),
    }
}
pub fn kind(path: &Path) -> String {
    if path.is_dir() {
        return "folder".into();
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    match ext.as_str() {
        "jpg" | "jpeg" | "png" | "gif" | "bmp" | "webp" | "tif" | "tiff" => "image".into(),
        "wav" | "flac" | "m4a" | "aac" | "opus" | "ogg" | "mp3" => "audio".into(),
        "mp4" | "mov" | "mkv" | "avi" | "webm" => "video".into(),
        "pdf" | "zip" | "gz" => ext,
        _ => "file".into(),
    }
}
