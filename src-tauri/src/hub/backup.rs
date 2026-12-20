//! Portable, additive backup. No paths, SQL, clipboard payloads or launch targets are accepted.
use super::*;
use std::{fs, io::Read};
const LIMIT: u64 = 32 * 1024 * 1024;

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Backup {
    version: u8,
    #[serde(default)]
    personal: personal::Archive,
    notes: Vec<SavedNote>,
    sessions: Vec<(i64, i64)>,
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct SavedNote {
    id: String,
    title: String,
    body: String,
    markdown: bool,
    pinned: bool,
    created: i64,
    modified: i64,
}
impl Db {
    pub(super) fn backup_bytes(&self) -> Result<Vec<u8>> {
        let estimate:i64=self.sql.query_row("SELECT coalesce(sum(length(cast(body AS blob))+length(cast(title AS blob))+160),0)+(SELECT count(*)*32 FROM focus_history)+(SELECT coalesce(sum(length(cast(data AS blob))),0) FROM planner) FROM notes",[],|r|r.get(0))?;
        if estimate > LIMIT as i64 {
            return Err("Backup too large".into());
        }
        let mut query = self.sql.prepare(
            "SELECT id,title,body,markdown,pinned,created,modified FROM notes ORDER BY id",
        )?;
        // Keep a single portable, size-limited output. Never materialize all note bodies
        // or all completed sessions in a second collection alongside their JSON.
        let mut raw = Vec::new();
        raw.extend_from_slice(br#"{"version":2,"notes":["#);
        let mut rows = query.query([])?;
        let mut first = true;
        while let Some(r) = rows.next()? {
            let note = SavedNote {
                id: r.get(0)?,
                title: r.get(1)?,
                body: r.get(2)?,
                markdown: r.get(3)?,
                pinned: r.get(4)?,
                created: r.get(5)?,
                modified: r.get(6)?,
            };
            if !first {
                raw.push(b',');
            }
            first = false;
            serde_json::to_writer(&mut raw, &note)?;
            if raw.len() as u64 > LIMIT {
                return Err("Backup too large".into());
            }
        }
        raw.extend_from_slice(br#"],"sessions":["#);
        let mut sessions = self
            .sql
            .prepare("SELECT finished,duration FROM focus_history ORDER BY finished")?;
        let mut rows = sessions.query([])?;
        first = true;
        while let Some(r) = rows.next()? {
            if !first {
                raw.push(b',');
            }
            first = false;
            serde_json::to_writer(&mut raw, &(r.get::<_, i64>(0)?, r.get::<_, i64>(1)?))?;
            if raw.len() as u64 > LIMIT {
                return Err("Backup too large".into());
            }
        }
        raw.extend_from_slice(br#"],"personal":"#);
        serde_json::to_writer(&mut raw, &personal::archive(&self.sql)?)?;
        raw.push(b'}');
        if raw.len() as u64 > LIMIT {
            return Err("Backup too large".into());
        }
        Ok(raw)
    }
    pub(super) fn restore_bytes(&mut self, raw: &[u8]) -> Result<usize> {
        if raw.len() as u64 > LIMIT {
            return Err("Backup too large".into());
        }
        let data: Backup = serde_json::from_slice(raw)?;
        if !matches!(data.version, 1 | 2) {
            return Err("Unsupported backup".into());
        }
        let tx = self.sql.transaction()?;
        let mut added = personal::restore(&tx, data.personal)?;
        for n in data.notes {
            if uuid::Uuid::parse_str(&n.id)?.to_string() != n.id
                || n.title.len() > 500
                || n.body.len() > 1024 * 1024
                || n.created < 0
                || n.modified < 0
                || n.created > 253402300799999
                || n.modified > 253402300799999
            {
                return Err("Invalid note".into());
            }
            added+=tx.execute("INSERT INTO notes(id,title,body,markdown,pinned,created,modified) VALUES(?1,?2,?3,?4,?5,?6,?7) ON CONFLICT(id) DO NOTHING",params![n.id,n.title,n.body,n.markdown,n.pinned,n.created,n.modified])?;
        }
        for (end, duration) in data.sessions {
            if !(1..=253402300799999).contains(&end) || !(1..=10800000).contains(&duration) {
                return Err("Invalid session".into());
            }
            added += tx.execute(
                "INSERT INTO focus_history VALUES(?1,?2) ON CONFLICT(finished) DO NOTHING",
                params![end, duration],
            )?;
        }
        tx.commit()?;
        Ok(added)
    }
}
pub fn run(app: &AppHandle, restore: bool) -> Result<Value> {
    let picker = app
        .dialog()
        .file()
        .add_filter("Dynamic Notch backup", &["json"]);
    if restore {
        let Some(file) = picker.blocking_pick_file() else {
            return Ok(Value::Null);
        };
        let path = file.into_path()?;
        if !path.symlink_metadata()?.is_file() {
            return Err("Invalid backup path".into());
        }
        let mut raw = Vec::new();
        fs::File::open(path)?
            .take(LIMIT + 1)
            .read_to_end(&mut raw)?;
        let added = db(app)?.store()?.restore_bytes(&raw)?;
        app.emit("hub-changed", "all")?;
        app.emit("history-changed", ())?;
        personal::changed(app);
        Ok(json!(added))
    } else {
        let Some(file) = picker
            .set_file_name("Dynamic Notch backup.json")
            .blocking_save_file()
        else {
            return Ok(Value::Null);
        };
        let raw = db(app)?.store()?.backup_bytes()?;
        files::export(&file.into_path()?, std::str::from_utf8(&raw)?)?;
        Ok(json!(true))
    }
}
