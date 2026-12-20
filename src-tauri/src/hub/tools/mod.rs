//! Local jobs accept only opaque handles from shelf rows and native pickers.
use super::*;
use rusqlite::OptionalExtension;
use std::{
    collections::{HashMap, HashSet, VecDeque},
    path::Path,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::Instant,
};
use tauri_plugin_notification::NotificationExt;
mod archive;
mod media;
mod pdf;
mod pictures;
mod process;
pub(super) use process::local;
use process::*;

#[derive(Default)]
pub struct Runtime {
    book: Mutex<Book>,
}
#[derive(Default)]
struct Book {
    inputs: HashMap<String, Source>,
    jobs: VecDeque<Job>,
    running: usize,
}
#[derive(Clone, Serialize, Deserialize, Default)]
struct Config {
    options: Options,
    folder: Option<PathBuf>,
}
fn config(app: &AppHandle) -> Result<Config> {
    let saved: Option<String> = db(app)?
        .store()?
        .sql
        .query_row(
            "SELECT value FROM preferences WHERE key='fileTools'",
            [],
            |r| r.get(0),
        )
        .optional()?;
    let current: Config = saved
        .map(|s| serde_json::from_str(&s))
        .transpose()?
        .unwrap_or_default();
    current.options.validate()?;
    Ok(current)
}
fn save(app: &AppHandle, c: Config) -> Result<Value> {
    c.options.validate()?;
    db(app)?.store()?.sql.execute(
        "INSERT OR REPLACE INTO preferences VALUES('fileTools',?1)",
        [serde_json::to_string(&c)?],
    )?;
    app.emit("tools-options", &c)?;
    Ok(serde_json::to_value(c)?)
}
#[derive(Clone)]
struct Work {
    id: String,
    inputs: Vec<Source>,
    folder: Option<PathBuf>,
    plan: Plan,
    cancel: Arc<AtomicBool>,
}
#[derive(Serialize, Clone)]
struct Status {
    id: String,
    op: Op,
    state: &'static str,
    done: usize,
    total: usize,
    failed: usize,
    percent: u8,
}
struct Outcome {
    info: Value,
    path: Option<PathBuf>,
}
struct Job {
    work: Work,
    status: Status,
    results: Vec<Outcome>,
    retry: Vec<Source>,
}
impl Book {
    fn find(&self, key: &str) -> Result<&Job> {
        self.jobs
            .iter()
            .find(|j| j.status.id == key)
            .ok_or_else(|| "Job expired".into())
    }
    fn enqueue(&mut self, work: Work) -> Result<Status> {
        if self
            .jobs
            .iter()
            .filter(|j| matches!(j.status.state, "queued" | "running"))
            .count()
            >= 8
        {
            return Err("Queue is full".into());
        }
        if self.jobs.len() >= 12 {
            if let Some(index) = self
                .jobs
                .iter()
                .position(|j| !matches!(j.status.state, "queued" | "running"))
            {
                self.jobs.remove(index);
            }
        }
        let status = Status {
            id: work.id.clone(),
            op: work.plan.op,
            state: "queued",
            done: 0,
            total: work.inputs.len(),
            failed: 0,
            percent: 0,
        };
        self.jobs.push_back(Job {
            status: status.clone(),
            work,
            results: Vec::new(),
            retry: vec![],
        });
        Ok(status)
    }
    fn take(&mut self, max: usize) -> Option<Work> {
        if self.running >= max {
            return None;
        }
        let j = self.jobs.iter_mut().find(|j| j.status.state == "queued")?;
        j.status.state = "running";
        self.running += 1;
        Some(j.work.clone())
    }
}
fn book(app: &AppHandle) -> MutexGuard<'_, Book> {
    app.state::<Runtime>().inner().book.lock().unwrap()
}
fn status_event(app: &AppHandle, status: &Status) {
    let _ = app.emit_to("main", "tools-status", status);
    let title = match status.state {
        "running" => format!(
            "Processing {} of {}",
            (status.done + 1).min(status.total),
            status.total
        ),
        "complete" => format!("{} processed", status.total),
        "cancelled" => "Processing cancelled".into(),
        "storage" => "Storage unavailable".into(),
        "failed" => format!("{} failed · Retry", status.failed),
        _ => "Files queued".into(),
    };
    let finished = !matches!(status.state, "queued" | "running");
    let _=app.emit_to("main","activity",json!({"id":format!("files-{}",status.id),"title":title,"persistent":!finished,"progress":status.percent,"priority":if finished{4}else{2},"duration":if finished{4500}else{5000}}));
}
fn filename(path: &Path) -> String {
    path.file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}
fn failure(mut cause: &(dyn std::error::Error + 'static)) -> (bool, String) {
    let fallback = cause.to_string().chars().take(130).collect();
    loop {
        if let Some(io) = cause.downcast_ref::<std::io::Error>() {
            let disk = matches!(
                io.kind(),
                std::io::ErrorKind::StorageFull
                    | std::io::ErrorKind::PermissionDenied
                    | std::io::ErrorKind::ReadOnlyFilesystem
                    | std::io::ErrorKind::QuotaExceeded
            );
            return (disk, format!("File access · {}", io.kind()));
        }
        let Some(source) = cause.source() else {
            return (false, fallback);
        };
        cause = source;
    }
}
fn run_job(app: &AppHandle, work: &Work) -> Result<()> {
    let total = work.inputs.len();
    let group = if work.plan.grouped() { total } else { 1 };
    let mut storage = false;
    let mut changed = false;
    let last = std::cell::Cell::new(Instant::now() - Duration::from_secs(1));
    let mut completed = 0;
    for inputs in work.inputs.chunks(group) {
        if work.cancel.load(Ordering::Relaxed) {
            break;
        }
        let report = |n: u64, m: u64| {
            if last.get().elapsed() < Duration::from_millis(150) {
                return;
            }
            last.set(Instant::now());
            let status = {
                let mut b = book(app);
                let Some(j) = b.jobs.iter_mut().find(|j| j.status.id == work.id) else {
                    return;
                };
                j.status.percent = ((completed * 100
                    + group * (n.saturating_mul(100) / m.max(1)).min(100) as usize)
                    / total)
                    .min(99) as u8;
                j.status.clone()
            };
            status_event(app, &status);
        };
        let p = Progress {
            cancel: &work.cancel,
            report: &report,
        };
        report(0, 1);
        let name = filename(&inputs[0].path);
        let result = execute(inputs, work.folder.as_deref(), &work.plan, &p);
        let outcome = match result {
            Ok(product) => {
                let mut added = false;
                if work.plan.options.shelf {
                    added = db(app)
                        .and_then(|mut d| {
                            let store = d.store()?;
                            store.store_path(&product.path, false)?;

                            Ok(true)
                        })
                        .unwrap_or(false);
                    changed |= added;
                }
                Outcome {
                    info: json!({"source":name,"name":filename(&product.path),"before":product.before,"after":product.after,"kind":kind(&product.path),"added":added}),
                    path: Some(product.path),
                }
            }
            Err(_) if work.cancel.load(Ordering::Relaxed) => break,
            Err(err) => {
                let (disk, reason) = failure(err.as_ref());
                storage |= disk;
                Outcome {
                    info: json!({"source":name,"error":reason}),
                    path: None,
                }
            }
        };
        let mut b = book(app);
        let j = b
            .jobs
            .iter_mut()
            .find(|j| j.status.id == work.id)
            .ok_or("Missing job")?;
        if outcome.path.is_none() {
            j.retry.extend_from_slice(inputs);
            j.status.failed += inputs.len()
        }
        j.results.push(outcome);
        completed += inputs.len();
        j.status.done = completed;
    }
    if changed {
        let _ = db(app).and_then(|mut d| d.store()?.expire());
        let _ = app.emit("hub-changed", "all");
    }
    let mut b = book(app);
    let j = b
        .jobs
        .iter_mut()
        .find(|j| j.status.id == work.id)
        .ok_or("Missing job")?;
    j.retry.extend_from_slice(&work.inputs[completed..]);
    j.status.percent = (100 * completed / total) as u8;
    j.status.state = if completed < total {
        "cancelled"
    } else if storage {
        "storage"
    } else if j.status.failed > 0 {
        "failed"
    } else {
        "complete"
    };
    Ok(())
}
fn pump(app: &AppHandle, max: usize) {
    loop {
        let Some(work) = book(app).take(max) else {
            return;
        };
        let app = app.clone();
        tauri::async_runtime::spawn_blocking(move || {
            let ok =
                std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| run_job(&app, &work)))
                    .is_ok_and(|r| r.is_ok());
            let status = {
                let mut b = book(&app);
                b.running -= 1;
                let Some(job) = b.jobs.iter_mut().find(|j| j.status.id == work.id) else {
                    drop(b);
                    pump(&app, max);
                    return;
                };
                if !ok {
                    job.status.state = "failed";
                    job.status.failed = job.status.total - job.status.done;
                    job.retry.extend_from_slice(&work.inputs[job.status.done..]);
                }
                job.work.inputs.clear();
                job.status.clone()
            };
            status_event(&app, &status);
            if work.plan.options.notify && !cfg!(feature = "smoke") {
                let _ = app
                    .notification()
                    .builder()
                    .title("Quick File Tools")
                    .body(format!(
                        "Processing {} · {} files",
                        status.state, status.total
                    ))
                    .show();
            }
            pump(&app, config(&app).map_or(1, |c| c.options.workers));
        });
    }
}
#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase", deny_unknown_fields)]
pub enum Command {
    Preferences,
    ExportSettings {
        body: String,
    },
    Configure {
        options: Options,
    },
    Directory,
    Inputs {
        ids: Option<Vec<String>>,
        folders: bool,
    },
    Inspect {
        token: String,
        offset: usize,
    },
    Thumbnail {
        token: String,
    },
    Start {
        tokens: Vec<String>,
        plan: Plan,
        choose: bool,
    },
    Chain {
        job: String,
        plan: Plan,
    },
    Retry {
        job: String,
    },
    Cancel {
        job: String,
    },
    Jobs,
    Results {
        job: String,
        offset: usize,
    },
    Output {
        job: String,
        index: usize,
        action: String,
    },
    Dismiss {
        job: String,
    },
}
pub(super) fn pick_folder(app: &AppHandle) -> Result<Option<PathBuf>> {
    let Some(selection) = app.dialog().file().blocking_pick_folder() else {
        return Ok(None);
    };
    let path = selection.into_path()?;
    local(&path)?;
    let path = dunce::canonicalize(path)?;
    if path.starts_with(&db(app)?.store()?.root) {
        return Err("Choose a folder outside application storage".into());
    }
    Ok(Some(path))
}
fn shelf_input(d: &Db, key: &str) -> Result<Source> {
    let mut source = Source::new(d.path(key)?)?;
    let original: String = d
        .sql
        .query_row("SELECT source FROM shelf WHERE id=?1", [key], |r| r.get(0))?;
    source.beside = Path::new(&original).parent().ok_or("No parent")?.to_owned();
    Ok(source)
}
fn select(app: &AppHandle, ids: Option<Vec<String>>, folders: bool) -> Result<Value> {
    let mut inputs = vec![];
    if let Some(ids) = ids {
        if ids.len() > 1000 {
            return Err("Select up to 1,000 inputs".into());
        }
        for key in ids {
            inputs.push(shelf_input(db(app)?.store()?, &key)?)
        }
    } else {
        let picker = app.dialog().file();
        let paths = if folders {
            picker.blocking_pick_folders()
        } else {
            picker.blocking_pick_files()
        };
        let Some(paths) = paths else {
            return Ok(Value::Null);
        };
        if paths.len() > 1000 {
            return Err("Select up to 1,000 inputs".into());
        }
        let root = db(app)?.store()?.root.clone();
        for path in paths {
            let path = path.into_path()?;
            local(&path)?;
            let path = dunce::canonicalize(path)?;
            if path.starts_with(&root) {
                return Err("Cannot process private storage".into());
            }
            inputs.push(Source::new(path)?);
        }
    }
    let mut list = vec![];
    let mut map = HashMap::new();
    let root = db(app)?.store()?.root.clone();
    for s in inputs {
        if s.path.is_dir() && root.starts_with(dunce::canonicalize(&s.path)?) {
            return Err("Choose a folder without private application data".into());
        }
        let token = id();
        let meta = s.path.metadata()?;
        list.push(json!({"token":token,"name":filename(&s.path),"kind":kind(&s.path),"size":if meta.is_file(){meta.len()}else{0}}));
        map.insert(token, s);
    }
    book(app).inputs = map;
    Ok(Value::Array(list))
}
fn input(app: &AppHandle, token: &str) -> Result<Source> {
    book(app)
        .inputs
        .get(token)
        .cloned()
        .ok_or_else(|| "Choose the files again".into())
}
fn launch(app: &AppHandle, work: Work) -> Result<Value> {
    let workers = config(app)?.options.workers;
    let status = book(app).enqueue(work)?;
    status_event(app, &status);
    pump(app, workers);
    Ok(json!(status))
}
fn run(app: &AppHandle, request: Command) -> Result<Value> {
    use Command::*;
    match request {
        ExportSettings { body } => {
            if body.len() > 240000 || serde_json::from_str::<Value>(&body)?["version"] != 2 {
                return Err("Invalid export".into());
            }
            let Some(p) = app
                .dialog()
                .file()
                .add_filter("JSON", &["json"])
                .set_file_name("Dynamic Notch.json")
                .blocking_save_file()
            else {
                return Ok(json!(false));
            };
            let path = p.into_path()?;
            if path
                .extension()
                .is_none_or(|e| !e.eq_ignore_ascii_case("json"))
            {
                return Err("Choose a new JSON file".into());
            }
            local(path.parent().ok_or("Missing folder")?)?;
            files::export(&path, &body)?;
            Ok(json!(true))
        }
        Preferences => Ok(json!(config(app)?)),
        Configure { options } => {
            let workers = options.workers;
            let value = save(
                app,
                Config {
                    options,
                    ..config(app)?
                },
            )?;
            pump(app, workers);
            Ok(value)
        }
        Directory => {
            let Some(folder) = pick_folder(app)? else {
                return Ok(Value::Null);
            };
            let mut c = config(app)?;
            c.folder = Some(folder);
            c.options.beside = false;
            save(app, c)
        }
        Inputs { ids, folders } => select(app, ids, folders),
        Inspect { token, offset } => {
            inspect(&input(app, &token)?.path, &config(app)?.options, offset)
        }
        Thumbnail { token } => files::shelf_thumbnail(input(app, &token)?.path),
        Start {
            tokens,
            plan,
            choose,
        } => {
            plan.validate()?;
            if tokens.is_empty()
                || tokens.len() > 1000
                || tokens.iter().collect::<HashSet<_>>().len() != tokens.len()
            {
                return Err("Select 1 to 1,000 distinct files".into());
            }
            let inputs = tokens
                .iter()
                .map(|t| input(app, t))
                .collect::<Result<Vec<_>>>()?;
            let folder = if choose {
                let Some(dir) = pick_folder(app)? else {
                    return Ok(Value::Null);
                };
                Some(dir)
            } else if plan.options.beside {
                None
            } else {
                Some(
                    config(app)?
                        .folder
                        .ok_or("Choose an output folder in Settings")?,
                )
            };
            launch(
                app,
                Work {
                    id: id(),
                    inputs,
                    folder,
                    plan,
                    cancel: Arc::default(),
                },
            )
        }
        Chain { job, plan } => {
            plan.validate()?;
            let inputs = {
                let b = book(app);
                let j = b.find(&job)?;
                if j.status.state != "complete" || j.results.is_empty() {
                    return Err("Job did not complete".into());
                }
                j.results
                    .iter()
                    .map(|o| Source::new(o.path.clone().ok_or("Missing output")?))
                    .collect::<Result<Vec<_>>>()?
            };
            launch(
                app,
                Work {
                    id: id(),
                    inputs,
                    folder: None,
                    plan,
                    cancel: Arc::default(),
                },
            )
        }
        Jobs => Ok(json!(book(app)
            .jobs
            .iter()
            .rev()
            .map(|j| &j.status)
            .collect::<Vec<_>>())),
        Cancel { job } => {
            let status = {
                let mut b = book(app);
                let j = b
                    .jobs
                    .iter_mut()
                    .find(|j| j.status.id == job)
                    .ok_or("Job expired")?;
                j.work.cancel.store(true, Ordering::Relaxed);
                if j.status.state == "queued" {
                    j.status.state = "cancelled";
                    j.retry = std::mem::take(&mut j.work.inputs);
                }
                j.status.clone()
            };
            status_event(app, &status);
            Ok(json!(status))
        }
        Retry { job } => {
            let work = {
                let b = book(app);
                let j = b.find(&job)?;
                if j.retry.is_empty() || matches!(j.status.state, "queued" | "running") {
                    return Err("No failed files".into());
                }
                Work {
                    id: id(),
                    inputs: j.retry.clone(),
                    cancel: Arc::default(),
                    ..j.work.clone()
                }
            };
            launch(app, work)
        }
        Results { job, offset } => {
            let b = book(app);
            let r = &b.find(&job)?.results;
            Ok(
                json!({"total":r.len(),"items":r.iter().skip(offset).take(30).map(|r|&r.info).collect::<Vec<_>>() }),
            )
        }
        Output { job, index, action } => {
            let path = book(app)
                .find(&job)?
                .results
                .get(index)
                .and_then(|o| o.path.clone())
                .ok_or("Output unavailable")?;
            local(&path)?;
            if action == "thumbnail" {
                return files::shelf_thumbnail(path);
            }
            files::transfer(app, &action, path)?;
            Ok(Value::Null)
        }
        Dismiss { job } => {
            book(app)
                .jobs
                .retain(|j| j.status.id != job || matches!(j.status.state, "queued" | "running"));
            Ok(Value::Null)
        }
    }
}

#[tauri::command]
pub async fn file_tools(app: AppHandle, request: Command) -> std::result::Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        run(&app, request).map_err(|e| e.to_string().chars().take(150).collect())
    })
    .await
    .map_err(|_| "Processing unavailable".to_string())?
}
#[cfg(test)]
mod tests;
