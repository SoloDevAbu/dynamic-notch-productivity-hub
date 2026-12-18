use super::*;
use notify::{EventKind, RecursiveMode, Watcher};
use std::{
    collections::{HashMap, HashSet},
    path::Path,
    sync::{Arc, Weak},
    time::{Instant, SystemTime},
};

#[derive(Clone, Serialize, Deserialize)]
pub(super) struct Record {
    id: String,
    pub path: PathBuf,
    size: u64,
    modified: SystemTime,
}
impl Record {
    fn read(path: PathBuf) -> Option<Self> {
        tools::local(path.parent()?).ok()?;
        tools::local(&path).ok()?;
        let meta = path.metadata().ok()?;
        if !meta.is_file() {
            return None;
        }
        Some(Self {
            id: id(),
            path,
            size: meta.len(),
            modified: meta.modified().ok()?,
        })
    }
    pub fn display(&self) -> Value {
        json!({"id":self.id,"name":self.path.file_name().unwrap_or_default().to_string_lossy(),"size":self.size})
    }
}
pub(super) fn transfer(app: &AppHandle, key: &str, action: &str) -> Result<Value> {
    let old = {
        let rt = service(app);
        rt.config
            .history
            .iter()
            .find(|r| {
                r.id == key
                    && rt
                        .config
                        .roots(app)
                        .iter()
                        .any(|d| Some(d.as_path()) == r.path.parent())
            })
            .cloned()
            .ok_or("Missing")?
    };
    let file = Record::read(old.path)
        .filter(|v| v.size == old.size && v.modified == old.modified)
        .ok_or("Changed")?;
    match action {
        "open" | "reveal" => {
            files::transfer(app, action, file.path)?;
            Ok(Value::Null)
        }
        "shelf" | "tools" => {
            let data = db(app)?.store()?.add_many(vec![file.path])?;
            let _ = app.emit("hub-changed", "shelf");
            Ok(data)
        }
        _ => Err("Unsupported action".into()),
    }
}
fn target(p: &Path) -> Option<PathBuf> {
    let name = p.file_name()?.to_str()?;
    let (stem, ext) = name.rsplit_once('.')?;
    if matches!(stem, "" | "." | "..")
        || !matches!(
            ext.to_ascii_lowercase().as_str(),
            "crdownload" | "download" | "part" | "partial" | "opdownload"
        )
    {
        return None;
    }
    Some(p.with_file_name(stem))
}
#[derive(Default)]
pub(super) struct Batch {
    paths: HashSet<PathBuf>,
    error: bool,
}
impl Batch {
    pub fn push(&mut self, path: PathBuf) {
        if self.paths.len() < 512 {
            self.paths.insert(path);
        } else {
            self.error = true;
        }
    }
}
struct Growing {
    id: String,
    seen: Instant,
    bytes: u64,
    rate: Option<u64>,
    missing: bool,
}
#[derive(Default)]
struct Tracker {
    active: HashMap<PathBuf, Growing>,
    finals: HashMap<PathBuf, Instant>,
}
impl Tracker {
    fn update(&mut self, batch: Batch, now: Instant) -> Vec<Record> {
        let mut finished = vec![];
        self.finals
            .retain(|_, at| now.duration_since(*at) < Duration::from_secs(2));
        for path in &batch.paths {
            if target(path).is_some() {
                if self.active.len() < 100 {
                    self.active.entry(path.clone()).or_insert_with(|| Growing {
                        id: id(),
                        seen: now,
                        bytes: 0,
                        rate: None,
                        missing: false,
                    });
                }
            } else if self.finals.len() < 1024 {
                self.finals.insert(path.clone(), now);
            }
        }
        self.active.retain(|path, item| {
            let age = now.duration_since(item.seen);
            let Some(dest) = target(path) else {
                return false;
            };
            if batch.paths.contains(path) || batch.paths.contains(&dest) || item.missing {
                if tools::local(path).is_ok() {
                    let Ok(meta) = path.metadata() else {
                        return false;
                    };
                    if meta.is_dir() && path.extension().is_none_or(|x| x != "download") {
                        return false;
                    }
                    let bytes = if meta.is_file() { meta.len() } else { 0 };
                    item.rate =
                        (bytes > item.bytes && age.as_millis() >= 200 && age.as_secs() < 10)
                            .then(|| ((bytes - item.bytes) as f64 / age.as_secs_f64()) as u64);
                    item.bytes = bytes;
                    item.seen = now;
                    item.missing = false;
                } else if matches!(path.try_exists(), Ok(false)) {
                    if self.finals.contains_key(&dest) {
                        if let Some(record) = Record::read(dest) {
                            if record.size >= item.bytes {
                                finished.push(record);
                            }
                        }
                        return false;
                    }
                    if !item.missing {
                        item.seen = now;
                        item.missing = true
                    }
                } else {
                    return false;
                }
            }
            now.duration_since(item.seen).as_secs() < if item.missing { 2 } else { 900 }
        });
        finished
    }
    fn view(&self, now: Instant) -> Vec<Value> {
        let mut rows = self
            .active
            .iter()
            .filter(|(_, v)| !v.missing)
            .map(|(p, v)| {
                let name = p.file_stem().unwrap_or_default().to_string_lossy();
                let rate = v.rate.filter(|_| now.duration_since(v.seen).as_secs() < 3);
                json!({"id":v.id,"name":name,"size":v.bytes,"rate":rate})
            })
            .collect::<Vec<_>>();
        rows.sort_by(|a, b| a["name"].as_str().cmp(&b["name"].as_str()));
        rows
    }
}

fn subscribe(
    roots: &[PathBuf],
    wake: Weak<SyncSender<()>>,
    batch: Arc<Mutex<Batch>>,
) -> (Option<notify::RecommendedWatcher>, bool) {
    let dirs = roots.to_owned();
    let Ok(mut watcher) =
        notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
            let Some(wake) = wake.upgrade() else { return };
            let mut batch = batch.lock().unwrap();
            match event {
                Ok(event) => {
                    if matches!(event.kind, EventKind::Access(_)) {
                        return;
                    }
                    if event.need_rescan() {
                        batch.error = true
                    }
                    for path in event.paths {
                        if dirs.contains(&path) && !path.is_dir() {
                            batch.error = true;
                        }
                        if dirs.iter().any(|d| Some(d.as_path()) == path.parent()) {
                            batch.push(path);
                        }
                    }
                }
                Err(_) => batch.error = true,
            }
            if batch.error || !batch.paths.is_empty() {
                let _ = wake.try_send(());
            }
        })
    else {
        return (None, true);
    };
    let mut issue = roots.is_empty();
    for dir in roots {
        if tools::local(dir).is_err()
            || !dir.is_dir()
            || watcher.watch(dir, RecursiveMode::NonRecursive).is_err()
        {
            issue = true;
        }
    }
    (Some(watcher), issue)
}
pub(super) fn watch(
    app: AppHandle,
    epoch: u64,
    roots: Vec<PathBuf>,
    wake: Weak<SyncSender<()>>,
    rx: Receiver<()>,
) {
    let batch = Arc::new(Mutex::new(Batch::default()));
    let (_watch, mut issue) = subscribe(&roots, wake, batch.clone());
    let mut tracker = Tracker::default();
    let mut recent = VecDeque::new();
    loop {
        let events = std::mem::take(&mut *batch.lock().unwrap());
        issue |= events.error;
        let now = Instant::now();
        let records = tracker.update(events, now);
        let view = json!({"active":tracker.view(now),"issue":issue});
        {
            let mut rt = service(&app);
            if rt.watch_epoch != epoch {
                return;
            }
            let mut count = 0;
            let mut name = String::new();
            for record in records {
                let key = (record.path.clone(), record.modified, record.size);
                if recent.contains(&key) {
                    continue;
                }
                recent.push_front(key);
                recent.truncate(100);
                name = record
                    .path
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .into();
                count += 1;
                rt.config.history.retain(|r| r.path != record.path);
                rt.config.history.insert(0, record);
            }
            if count > 0 {
                let limit = rt.config.prefs["retention"].as_u64().unwrap() as usize;
                rt.config.history.truncate(limit);
                if rt.config.save(&app).is_err() {
                    issue = true;
                }
                if rt.config.prefs["completed"] == true {
                    let title = if count == 1 {
                        format!("Downloaded · {name}")
                    } else {
                        format!("{count} downloads complete")
                    };
                    utilities::alert(&app, "downloaded", &title, 4, false, false);
                }
            }
            if count > 0 || view != rt.transfers {
                rt.transfers = view;
                if count > 0 {
                    rt.publish(&app);
                } else {
                    let _ = app.emit_to("main", "live-state", json!({"downloads":rt.transfers}));
                }
            }
        }
        if tracker.active.is_empty() {
            tracker.finals.clear();
            if rx.recv().is_err() {
                break;
            }
        } else if let Err(std::sync::mpsc::RecvTimeoutError::Disconnected) =
            rx.recv_timeout(Duration::from_secs(3))
        {
            break;
        }
        std::thread::sleep(Duration::from_millis(220));
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn temporary_growth_and_disappearance() {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join("file.partial");
        let now = Instant::now();
        let mut tracker = Tracker::default();
        for (at, bytes) in [(0, 300), (1, 900)] {
            let mut events = Batch::default();
            std::fs::write(&path, vec![42; bytes]).unwrap();
            events.push(path.clone());
            assert!(tracker
                .update(events, now + Duration::from_secs(at))
                .is_empty());
        }
        assert_eq!(tracker.view(now + Duration::from_secs(1))[0]["rate"], 600);
        assert!(tracker.view(now + Duration::from_secs(6))[0]["rate"].is_null());
        assert!(tracker
            .update(Batch::default(), now + Duration::from_secs(901))
            .is_empty());
        assert!(tracker.active.is_empty());
        let mut events = Batch::default();
        for i in 0..10000 {
            events.push(root.path().join(format!("{i}.part")));
        }
        assert!(events.error);
        assert_eq!(events.paths.len(), 512);
        assert!(target(Path::new("file.pdf")).is_none());
        assert!(target(Path::new("...part")).is_none());
    }

    #[test]
    fn filesystem_events_and_completion() {
        let temp = tempfile::tempdir().unwrap();
        let root = dunce::canonicalize(temp.path()).unwrap();
        let (tx, rx) = sync_channel(1);
        let tx = Arc::new(tx);
        let batch = Arc::new(Mutex::new(Batch::default()));
        let (_w, issue) = subscribe(
            std::slice::from_ref(&root),
            Arc::downgrade(&tx),
            batch.clone(),
        );
        assert!(!issue);
        let mut t = Tracker::default();
        let a = root.join("a.png.part");
        let b = root.join("b.crdownload");
        std::fs::write(&a, [1]).unwrap();
        std::fs::write(&b, [2]).unwrap();
        rx.recv_timeout(Duration::from_secs(8)).unwrap();
        assert!(!batch.lock().unwrap().paths.is_empty());
        let mut events = Batch::default();
        events.push(a.clone());
        events.push(b.clone());
        events.push(root.join("plain.txt"));
        let now = Instant::now();
        assert!(t.update(events, now).is_empty());
        assert_eq!(t.view(now).len(), 2);
        let dest = root.join("a.png");
        std::fs::rename(&a, &dest).unwrap();
        std::fs::remove_file(&b).unwrap();
        let mut events = Batch::default();
        events.push(a);
        events.push(b);
        events.push(dest.clone());
        let done = t.update(events, now);
        assert_eq!(done.len(), 1);
        assert_eq!(done[0].path, dest);
        assert!(t
            .update(Batch::default(), now + Duration::from_secs(4))
            .is_empty());
        assert!(t.active.is_empty());
        assert!(subscribe(&[root.join("missing")], Arc::downgrade(&tx), batch).1);
        // Callbacks keep only weak references. Disabling must wake an idle worker.
        drop(tx);
        loop {
            match rx.recv_timeout(Duration::from_secs(2)) {
                Ok(()) => continue,
                Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
                Err(_) => panic!("watcher did not release sender"),
            }
        }
    }
}
