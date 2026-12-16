use super::*;
use rusqlite::{Connection, OptionalExtension};
use std::fs;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Clone, Serialize, Deserialize)]
pub struct Preferences {
    pub shelf: Shelf,
    pub clipboard: Recording,
    pub notes: Editor,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Shelf {
    pub limit: u32,
    pub days: u32,
    pub managed: bool,
    pub thumbnails: bool,
    pub sort: String,
    pub grid: bool,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Recording {
    pub limit: u32,
    pub days: u32,
    pub enabled: bool,
    pub paused: bool,
    pub mb: u32,
    pub interval: u64,
    pub types: Vec<String>,
    pub exclude: String,
    pub sensitive: bool,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Editor {
    pub markdown: bool,
    pub preview: bool,
    pub font: u32,
    pub sort: String,
    pub shortcut: String,
}

impl Preferences {
    pub fn validate(&self) -> Result<()> {
        let c = &self.clipboard;
        let n = &self.notes;
        let s = &self.shelf;
        if !(1..=1000).contains(&s.limit)
            || s.days > 365
            || !matches!(s.sort.as_str(), "created" | "title" | "size")
            || !(1..=2000).contains(&c.limit)
            || c.days > 365
            || !(1..=16).contains(&c.mb)
            || !(250..=5000).contains(&c.interval)
            || c.exclude.len() > 2048
            || c.types.len() > 5
            || c.types
                .iter()
                .any(|t| !matches!(t.as_str(), "text" | "code" | "url" | "image" | "files"))
            || !(11..=20).contains(&n.font)
            || !matches!(n.sort.as_str(), "created" | "modified")
            || !matches!(
                n.shortcut.as_str(),
                "Off" | "CommandOrControl+Alt+N" | "Alt+Shift+Q" | "CommandOrControl+Shift+M"
            )
        {
            return Err("Invalid module preferences".into());
        }
        Ok(())
    }
}
pub fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}
pub fn id() -> String {
    uuid::Uuid::new_v4().to_string()
}
#[derive(Copy, Clone, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Module {
    Shelf,
    Clipboard,
    Notes,
}
impl Module {
    pub fn table(self) -> &'static str {
        match self {
            Self::Shelf => "shelf",
            Self::Clipboard => "clipboard",
            Self::Notes => "notes",
        }
    }
}

pub struct Db {
    pub sql: Connection,
    pub root: PathBuf,
    pub prefs: Preferences,
    pub echo: Option<String>,
}
impl Db {
    pub fn open(root: PathBuf) -> Result<Self> {
        fs::create_dir_all(&root)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&root, fs::Permissions::from_mode(0o700))?;
        }
        let objects = root.join("objects");
        fs::create_dir_all(&objects)?;
        if !objects.symlink_metadata()?.is_dir() {
            return Err("Invalid objects directory".into());
        }
        let file = root.join("hub.sqlite");
        let mut sql = Connection::open(&file)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(file, fs::Permissions::from_mode(0o600))?;
        }
        sql.execute_batch("PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON;")?;
        let version: u32 = sql.query_row("PRAGMA user_version", [], |r| r.get(0))?;
        if version > 3 {
            return Err("Unsupported database version".into());
        }
        for migration in [
            include_str!("schema.sql"),
            include_str!("search.sql"),
            include_str!("utilities.sql"),
        ]
        .iter()
        .skip(version as usize)
        {
            let tx = sql.transaction()?;
            tx.execute_batch(migration)?;
            tx.commit()?;
        }
        let raw: Option<String> = sql
            .query_row(
                "SELECT value FROM preferences WHERE key='modules'",
                [],
                |r| r.get(0),
            )
            .optional()?;
        let prefs: Preferences = serde_json::from_str(
            raw.as_deref()
                .unwrap_or(include_str!("../../../src/hub/defaults.json")),
        )?;
        prefs.validate()?;
        let mut db = Self {
            sql,
            root,
            prefs,
            echo: None,
        };
        db.expire()?;
        // Locked files (e.g. open in an editor on Windows) must not disable the hub.
        let _ = db.sweep();
        Ok(db)
    }
    pub fn configure(&mut self, prefs: Preferences) -> Result<()> {
        prefs.validate()?;
        self.sql.execute(
            "INSERT OR REPLACE INTO preferences VALUES('modules',?1)",
            [serde_json::to_string(&prefs)?],
        )?;
        self.prefs = prefs;
        Ok(())
    }
    pub fn object(&self, key: &str) -> Result<PathBuf> {
        if uuid::Uuid::parse_str(key)?.to_string() != key {
            return Err("Invalid object".into());
        }
        Ok(self.root.join("objects").join(key))
    }
    pub fn clean(&mut self) -> Result<()> {
        self.expire()?;
        self.sweep()
    }
    pub fn expire(&mut self) -> Result<()> {
        let mut objects = Vec::new();
        let tx = self.sql.transaction()?;
        for (table, limit, days) in [
            ("shelf", self.prefs.shelf.limit, self.prefs.shelf.days),
            (
                "clipboard",
                self.prefs.clipboard.limit,
                self.prefs.clipboard.days,
            ),
        ] {
            let cutoff = if days == 0 {
                0
            } else {
                now() - i64::from(days) * 86_400_000
            };
            let owned = if table == "shelf" {
                "managed=1"
            } else {
                "kind='image'"
            };
            let mut stmt = tx.prepare(&format!(
                "DELETE FROM {table} WHERE pinned=0 AND
              (created<?1 OR id IN (SELECT id FROM {table} WHERE pinned=0
              ORDER BY created DESC,rowid DESC LIMIT -1 OFFSET ?2)) RETURNING id,{owned}"
            ))?;
            let mut rows = stmt.query(params![cutoff, limit])?;
            while let Some(row) = rows.next()? {
                if row.get::<_, bool>(1)? {
                    objects.push(row.get::<_, String>(0)?);
                }
            }
        }
        tx.commit()?;
        // A failed unlink is retried on the hourly sweep. Never use the source path.
        for key in objects {
            let _ = fs::remove_dir_all(self.object(&key)?);
        }
        Ok(())
    }
    fn sweep(&self) -> Result<()> {
        let mut used=self.sql.prepare(
            "SELECT 1 FROM shelf WHERE managed=1 AND id=?1 UNION ALL SELECT 1 FROM attachments WHERE id=?1"
        )?;
        for entry in fs::read_dir(self.root.join("objects"))? {
            let entry = entry?;
            let key = entry.file_name().to_string_lossy().into_owned();
            if entry.file_type()?.is_dir() && self.object(&key).is_ok() && !used.exists([key])? {
                fs::remove_dir_all(entry.path())?;
            }
        }
        Ok(())
    }
    pub fn usage(&self) -> Result<Value> {
        let sum = |q| self.sql.query_row(q, [], |r| r.get::<_, i64>(0));
        Ok(
            json!({"shelf":sum("SELECT coalesce(sum(size),0) FROM shelf WHERE managed=1")?,
 "clipboard":sum("SELECT coalesce(sum(size),0) FROM clipboard")?,
 "notes":sum("SELECT coalesce(sum(length(cast(body AS blob))+length(cast(title AS blob))),0) FROM notes")?,
 "database":fs::metadata(self.root.join("hub.sqlite"))?.len()}),
        )
    }
    pub fn list(&self, module: Module, q: String, kind: String, offset: u32) -> Result<Value> {
        if q.len() > 1024 || kind.len() > 20 {
            return Err("Invalid query".into());
        }
        let (fields, filter, order) = match module {
            Module::Shelf => (
                "title,kind,size,managed,source,created,0",
                "title || ' ' || source",
                self.prefs.shelf.sort.as_str(),
            ),
            Module::Clipboard => (
                "substr(body,1,180),kind,size,0,'',created,0",
                "body",
                "created",
            ),
            Module::Notes => (
                "title,'note' AS kind,0,0,'',modified,markdown",
                "title || ' ' || body",
                self.prefs.notes.sort.as_str(),
            ),
        };
        let table = module.table();
        let sort = if order == "title" {
            "title COLLATE NOCASE ASC".into()
        } else {
            format!("{order} DESC")
        };
        // Never interpret the user's input as FTS operators. Trigrams require three characters.
        let indexed = matches!(module, Module::Notes) && q.chars().count() >= 3;
        let search = if indexed {
            "rowid IN (SELECT rowid FROM note_search WHERE note_search MATCH ?1)".to_owned()
        } else {
            format!("(?1='' OR instr(lower({filter}),lower(?1))>0)")
        };
        let q = if indexed {
            format!(r#""{}""#, q.replace('"', r#""""#))
        } else {
            q
        };
        let mut stmt = self.sql.prepare(&format!(
            "SELECT id,pinned,created,{fields},count(*) OVER() FROM {table}
             WHERE {search} AND (?2='' OR kind=?2)
             ORDER BY pinned DESC,{sort},rowid DESC LIMIT 40 OFFSET ?3"
        ))?;
        let mut rows = stmt.query(params![q, kind, offset])?;
        let mut items = vec![];
        let mut total = 0u32;
        while let Some(r) = rows.next()? {
            let key: String = r.get(0)?;
            let title: String = r.get(3)?;
            let managed: bool = r.get(6)?;
            let mut size: i64 = r.get(5)?;
            let mut missing = false;
            if matches!(module, Module::Shelf) {
                let path = self.resolve(&key, managed, &title, r.get(7)?)?;
                match fs::metadata(path) {
                    Ok(m) if m.is_file() => size = m.len() as i64,
                    Err(_) => missing = true,
                    _ => (),
                }
            }
            total = r.get(10)?;
            items.push(json!({
                "id":key, "pinned":r.get::<_,bool>(1)?, "created":r.get::<_,i64>(2)?,
                "title":title, "kind":r.get::<_,String>(4)?, "size":size, "managed":managed,
                "missing":missing, "modified":r.get::<_,i64>(8)?, "markdown":r.get::<_,bool>(9)?
            }));
        }
        Ok(json!({"items":items,"total":total}))
    }
    pub fn note(&self, key: &str) -> Result<Value> {
        Ok(self.sql.query_row(
            "SELECT title,body,markdown FROM notes WHERE id=?1",
            [key],
            |r| {
                Ok(json!({
                   "id":key, "title":r.get::<_,String>(0)?,
                   "body":r.get::<_,String>(1)?, "markdown":r.get::<_,bool>(2)?
                }))
            },
        )?)
    }
    pub fn save(&self, key: &str, title: &str, body: &str, markdown: bool) -> Result<()> {
        uuid::Uuid::parse_str(key)?;
        if title.len() > 500 || body.len() > 1024 * 1024 {
            return Err("Note too large".into());
        }
        self.sql.execute(
            "INSERT INTO notes(id,title,body,markdown,created,modified)
             VALUES(?1,?2,?3,?4,?5,?5)
             ON CONFLICT(id) DO UPDATE SET title=?2,body=?3,markdown=?4,modified=?5",
            params![key, title, body, markdown, now()],
        )?;
        Ok(())
    }
    pub fn remove(&mut self, module: Module, key: Option<String>, all: bool) -> Result<()> {
        let table = module.table();
        if let Some(key) = key {
            self.sql
                .execute(&format!("DELETE FROM {table} WHERE id=?1"), [key])?;
        } else if matches!(module, Module::Notes) {
            return Err("Select one note".into());
        } else {
            self.sql.execute(
                &format!("DELETE FROM {table} WHERE pinned=0 OR ?1"),
                [all && matches!(module, Module::Clipboard)],
            )?;
        }
        self.clean()
    }
}
