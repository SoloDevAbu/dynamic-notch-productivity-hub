use super::*;
use std::fs;
use tempfile::tempdir;
use Module::*;

fn list(d: &Db, m: Module, q: &str) -> Value {
    d.list(m, q.into(), "".into(), 0).unwrap()
}
#[test]
fn shelf_references_missing_duplicates_and_persistence() -> Result<()> {
    let tmp = tempdir()?;
    let dir = tmp.path();
    let file = dir.join("Plan.txt");
    fs::write(&file, "outline")?;
    let folder = dir.join("photos");
    fs::create_dir(&folder)?;
    let root = dir.join("app");
    let mut d = Db::open(root.clone())?;
    let result = d.add_many(vec![file.clone(), folder.clone(), file.clone()])?;
    assert_eq!(result["added"], 2);
    assert_eq!(result["failed"], 0);
    assert_eq!(result["ids"].as_array().unwrap().len(), 2);
    assert_ne!(result["ids"][0], result["ids"][1]);
    assert_eq!(list(&d, Shelf, "")["total"], 2);
    d.sql
        .execute("UPDATE shelf SET pinned=1 WHERE title='Plan.txt'", [])?;
    drop(d);
    let mut d = Db::open(root)?;
    d.remove(Shelf, None, false)?;
    assert!(folder.exists());
    fs::rename(&file, dir.join("new"))?;
    let items = list(&d, Shelf, "plan.txt");
    assert_eq!(items["items"][0]["missing"], true);
    assert_eq!(items["items"][0]["pinned"], true);
    assert!(d.path(items["items"][0]["id"].as_str().unwrap()).is_err());
    Ok(())
}
#[test]
fn copies_and_orphan_cleanup_never_remove_sources() -> Result<()> {
    let tmp = tempdir()?;
    let mut d = Db::open(tmp.path().join("app"))?;
    let folder = tmp.path().join("folder");
    fs::create_dir(&folder)?;
    let file = folder.join("sample.png");
    image::RgbImage::new(180, 120).save(&file)?;
    d.prefs.shelf.managed = true;
    assert!(d.add(&folder)?);
    assert!(d.add(&file)?);
    let rows = list(&d, Shelf, "sample.png");
    let key = rows["items"][0]["id"].as_str().unwrap();
    let copy = d.path(key)?;
    assert_ne!(copy, file);
    assert!(files::thumbnail(copy.clone(), false)?
        .as_str()
        .unwrap()
        .starts_with("data:image/png;base64,"));
    assert!(d.object("../folder").is_err());
    assert!(d.add(tmp.path()).is_err());
    d.remove(Shelf, Some(key.into()), false)?;
    assert!(file.exists() && !copy.exists());
    d.sql.execute("UPDATE shelf SET created=1", [])?;
    d.clean()?;
    assert_eq!(fs::read_dir(d.root.join("objects"))?.count(), 0);
    assert!(file.exists());
    Ok(())
}
#[test]
fn clipboard_consent_filters_pause_dedupe_and_limits() -> Result<()> {
    let tmp = tempdir()?;
    let mut d = Db::open(tmp.path().into())?;
    assert!(!d.record("text", "hello", &[])?);
    d.prefs.clipboard.enabled = true;
    assert!(d.record("text", "hello", &[])?);
    assert!(d.record("text", "hello", &[])?);
    assert!(!d.record("url", "https://name:pass@example.test/", &[])?);
    assert!(!d.record("text", "github_pat_example", &[])?);
    assert_eq!(list(&d, Clipboard, "")["total"], 1);
    d.sql.execute("UPDATE clipboard SET pinned=1", [])?;
    d.prefs.clipboard.paused = true;
    assert!(!d.record("text", "paused", &[])?);
    let c = &mut d.prefs.clipboard;
    c.paused = false;
    c.limit = 1;
    c.mb = 1;
    c.exclude = "Calendar, Chat".into();
    assert!(!c.allowed(Some("Chat.exe".into()), &["text".into()]));
    assert!(!c.allowed(Some("1Password".into()), &["text".into()]));
    assert!(!c.allowed(
        Some("Mail".into()),
        &["org.nspasteboard.ConcealedType".into()]
    ));
    assert!(c.allowed(Some("Editor".into()), &["text".into()]));
    assert!(!d.record("text", "password: example", &[])?);
    assert!(!d.record("text", &"x".repeat(1_048_577), &[])?);
    assert_eq!(clipboard::classify("https://example.test"), "url");
    assert_eq!(clipboard::classify("const hello = 1"), "code");
    assert!(d.record("url", "https://example.test", &[])?);
    assert!(d.record("code", "const hello = 1", &[])?);
    assert_eq!(
        d.list(Clipboard, "hello".into(), "code".into(), 0)?["total"],
        1
    );
    assert_eq!(list(&d, Clipboard, "")["total"], 2);
    d.sql.execute("UPDATE clipboard SET created=0", [])?;
    d.clean()?;
    assert_eq!(list(&d, Clipboard, "")["total"], 1);
    d.prefs.clipboard.types.clear();
    assert!(!d.record("text", "excluded", &[])?);
    Ok(())
}
#[test]
fn attachments_survive_restart_and_clear() -> Result<()> {
    let tmp = tempdir()?;
    let root = tmp.path().join("data");
    let mut d = Db::open(root.clone())?;
    let mut p = d.prefs.clone();
    p.clipboard.enabled = true;
    d.configure(p)?;
    let png = include_bytes!("../../icons/icon.png");
    assert!(d.record("image", "", png)?);
    assert!(d.record("image", "", png)?);
    drop(d);
    let mut d = Db::open(root)?;
    assert!(d.prefs.clipboard.enabled);
    assert_eq!(d.usage()?["clipboard"], png.len());
    let key: String = d
        .sql
        .query_row("SELECT id FROM attachments", [], |row| row.get(0))?;
    let path = d.object(&key)?.join("image.png");
    assert_eq!(fs::read(&path)?, png);
    d.remove(Clipboard, None, true)?;
    assert!(!path.exists());
    assert_eq!(list(&d, Clipboard, "")["total"], 0);
    Ok(())
}
#[test]
fn note_save_search_rename_export_and_remove() -> Result<()> {
    let tmp = tempdir()?;
    let root = tmp.path().join("db");
    let d = Db::open(root.clone())?;
    let key = id();
    d.save(&key, "Old", "first", false)?;
    d.sql.execute("UPDATE notes SET pinned=1", [])?;
    d.save(&key, "New", "**Topic**", true)?;
    drop(d);
    let mut d = Db::open(root)?;
    assert_eq!(list(&d, Notes, "old")["total"], 0);
    assert_eq!(list(&d, Notes, "topic")["items"][0]["pinned"], true);
    let note = d.note(&key)?;
    assert_eq!(note["title"], "New");
    let path = tmp.path().join("out.md");
    files::export(&path, note["body"].as_str().unwrap())?;
    assert!(files::export(&path, "replace").is_err());
    assert_eq!(fs::read_to_string(path)?, "**Topic**");
    d.remove(Notes, Some(key), false)?;
    assert!(d.note(note["id"].as_str().unwrap()).is_err());
    assert_eq!(list(&d, Notes, "")["total"], 0);
    Ok(())
}
#[test]
fn rejects_corruption_and_untrusted_paths() -> Result<()> {
    let tmp = tempdir()?;
    let mut d = Db::open(tmp.path().into())?;
    let mut p = d.prefs.clone();
    p.shelf.sort = "bogus".into();
    assert!(d.configure(p).is_err());
    assert!(
        serde_json::from_str::<Request>(r#"{"op":"file","action":"open","path":"arbitrary"}"#)
            .is_err()
    );
    d.sql.execute_batch("PRAGMA user_version=99;")?;
    drop(d);
    assert!(Db::open(tmp.path().into()).is_err());
    Ok(())
}
#[cfg(any(windows, target_os = "macos"))]
#[test]
#[ignore = "uses the disposable runner clipboard"]
fn system_clipboard() -> Result<()> {
    use clipboard_rs::{
        common::{RustImage, RustImageData},
        Clipboard as _, ClipboardContext, ClipboardHandler, ClipboardWatcher,
        ClipboardWatcherContext,
    };
    use std::sync::mpsc;
    struct Changed(mpsc::Sender<()>);
    impl ClipboardHandler for Changed {
        fn on_clipboard_change(&mut self) {
            let _ = self.0.send(());
        }
    }
    let tmp = tempdir()?;
    let mut d = Db::open(tmp.path().into())?;
    d.prefs.clipboard.enabled = true;
    let ctx = ClipboardContext::new()?;
    let (tx, rx) = mpsc::channel();
    let mut watcher = ClipboardWatcherContext::new_with_interval(Duration::from_millis(300))?;
    watcher.add_handler(Changed(tx));
    let shutdown = watcher.get_shutdown_channel();
    let worker = std::thread::spawn(move || watcher.start_watch());
    ctx.set_text("initial fixture".into())?;
    std::thread::sleep(Duration::from_secs(1));
    while rx.try_recv().is_ok() {}
    ctx.set_text("offline sample".into())?;
    rx.recv_timeout(Duration::from_secs(8))?;
    drop(shutdown);
    worker.join().unwrap();
    let start = std::time::Instant::now();
    assert!(d.capture()?);
    println!(
        "Text capture and persistence duration {:?}",
        start.elapsed()
    );
    let key: String = d
        .sql
        .query_row("SELECT id FROM clipboard", [], |row| row.get(0))?;
    ctx.set_image(RustImageData::from_bytes(include_bytes!(
        "../../icons/icon.png"
    ))?)?;
    assert!(d.capture()?);
    assert_eq!(d.list(Clipboard, "".into(), "image".into(), 0)?["total"], 1);
    d.copy(Clipboard, &key)?;
    assert!(ctx.get_text()? == "offline sample");
    assert!(!d.capture()?);
    let file = tmp.path().join("example.txt");
    fs::write(&file, "example")?;
    ctx.set_files(vec![file.to_string_lossy().into_owned()])?;
    assert!(d.capture()?);
    assert_eq!(
        d.list(Clipboard, "example.txt".into(), "files".into(), 0)?["total"],
        1
    );
    ctx.clear()?;
    Ok(())
}

#[test]
fn migrate_v1_notes_and_search_literal_quotes() -> Result<()> {
    let tmp = tempdir()?;
    let db = rusqlite::Connection::open(tmp.path().join("hub.sqlite"))?;
    db.execute_batch(include_str!("schema.sql"))?;
    let key = id();
    db.execute(
        "INSERT INTO notes VALUES(?1,'Field','a \"quote\" here',1,0,1,1)",
        [&key],
    )?;
    drop(db);
    let d = Db::open(tmp.path().into())?;
    assert_eq!(list(&d, Notes, "\"quote\"")["total"], 1);
    assert_eq!(list(&d, Notes, "iel")["total"], 1);
    assert_eq!(list(&d, Notes, "* OR")["total"], 0);
    d.save(&key, "Next", "updated", false)?;
    assert_eq!(list(&d, Notes, "iel")["total"], 0);
    assert_eq!(list(&d, Notes, "te")["total"], 1);
    Ok(())
}

#[test]
fn indexed_page_of_one_thousand_notes() -> Result<()> {
    let tmp = tempdir()?;
    let d = Db::open(tmp.path().into())?;
    d.sql.execute_batch("BEGIN")?;
    for i in 0..1000 {
        let body = if i % 10 == 0 {
            "field guide"
        } else {
            "checklist"
        };
        d.save(&id(), &format!("Note {i}"), body, false)?;
    }
    d.sql.execute_batch("COMMIT")?;
    let start = std::time::Instant::now();
    for _ in 0..100 {
        let page = d.list(Notes, "field".into(), "".into(), 40)?;
        assert_eq!(page["total"], 100);
        assert_eq!(page["items"].as_array().unwrap().len(), 40);
    }
    println!(
        "100 indexed 40-row queries across 1000 notes: {:?}",
        start.elapsed()
    );
    Ok(())
}

#[test]
fn file_references_are_not_password_tokens() -> Result<()> {
    let tmp = tempdir()?;
    let mut d = Db::open(tmp.path().into())?;
    d.prefs.clipboard.enabled = true;
    let refs = serde_json::to_string(&[
        r"C:\Folder42\example.txt",
        "/Users/Example/tmp/Folder42/example.txt",
    ])?;
    assert!(d.record("files", &refs, &[])?);
    assert!(!d.record("text", "MixedCaseFixture42", &[])?);
    assert!(!d.record("text", "password: example", &[])?);
    assert_eq!(list(&d, Clipboard, "example.txt")["total"], 1);
    Ok(())
}

#[test]
fn recovery_only_reclaims_known_staging_directories() -> Result<()> {
    let tmp = tempdir()?;
    let d = Db::open(tmp.path().into())?;
    let staged = d.stage_object(&id())?;
    let orphan = d.object(&id())?;
    fs::create_dir(&orphan)?;
    fs::write(orphan.join("recover"), "mine")?;
    fs::write(staged.join("partial"), "unfinished")?;
    drop(d);
    let mut d = Db::open(tmp.path().into())?;
    d.clean()?;
    assert!(!staged.exists());
    assert_eq!(fs::read(orphan.join("recover"))?, b"mine");
    Ok(())
}

#[cfg(unix)]
#[test]
fn storage_rejects_links() -> Result<()> {
    use std::os::unix::fs::symlink;
    let tmp = tempdir()?;
    let root = tmp.path().join("linked");
    symlink(tmp.path(), &root)?;
    assert!(Db::open(root).is_err());
    // A platform alias above the private root is safe after canonicalization.
    let aliased = Db::open(tmp.path().join("linked").join("profile"))?;
    assert_eq!(
        aliased.root,
        dunce::canonicalize(tmp.path().join("profile"))?
    );
    let real = tmp.path().join("real");
    fs::create_dir(&real)?;
    symlink(tmp.path().join("missing"), real.join("hub.sqlite"))?;
    assert!(Db::open(real).is_err());
    let d = Db::open(tmp.path().join("valid"))?;
    let key = id();
    symlink(tmp.path(), d.object(&key)?)?;
    assert!(d.object(&key).is_err());
    Ok(())
}

#[test]
fn backup_is_additive_atomic_and_private() -> Result<()> {
    let tmp = tempdir()?;
    let mut d = Db::open(tmp.path().join("from"))?;
    let key = id();
    d.save(&key, "title", "body", true)?;
    d.prefs.clipboard.enabled = true;
    d.record("text", "clipboard fixture", &[])?;
    d.sql
        .execute("INSERT INTO focus_history VALUES (90000,60000)", [])?;
    let raw = d.backup_bytes()?;
    assert!(!std::str::from_utf8(&raw)?.contains("clipboard fixture"));
    let mut restored = Db::open(tmp.path().join("to"))?;
    let mut invalid: Value = serde_json::from_slice(&raw)?;
    invalid["sessions"][0][1] = json!(-1);
    assert!(restored
        .restore_bytes(&serde_json::to_vec(&invalid)?)
        .is_err());
    assert_eq!(list(&restored, Notes, "")["total"], 0);
    assert_eq!(restored.restore_bytes(&raw)?, 2);
    restored.save(&key, "edited", "body", true)?;
    assert_eq!(restored.restore_bytes(&raw)?, 0);
    assert_eq!(list(&restored, Notes, "edited")["total"], 1);
    let path = tmp.path().join("existing.json");
    fs::write(&path, b"original")?;
    assert!(files::export(&path, "other").is_err());
    assert_eq!(fs::read(path)?, b"original");
    Ok(())
}

#[test]
fn interrupted_migration_preserves_version_and_data() -> Result<()> {
    let dir = tempdir()?;
    let path = dir.path().join("hub.sqlite");
    let sql = rusqlite::Connection::open(&path)?;
    sql.execute_batch(include_str!("schema.sql"))?;
    sql.execute_batch(
        "INSERT INTO notes(id,title,body,markdown,created,modified) VALUES('kept','a','b',0,1,1);
      CREATE TRIGGER notes_insert AFTER INSERT ON notes BEGIN SELECT 1; END;",
    )?;
    drop(sql);
    assert!(Db::open(dir.path().to_owned()).is_err());
    let sql = rusqlite::Connection::open(&path)?;
    assert_eq!(
        sql.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))?,
        1
    );
    assert_eq!(
        sql.query_row("SELECT body FROM notes", [], |r| r.get::<_, String>(0))?,
        "b"
    );
    assert!(!sql.table_exists(None, "note_search")?);
    sql.execute_batch("DROP TRIGGER notes_insert")?;
    drop(sql);
    let restored = Db::open(dir.path().to_owned())?;
    assert_eq!(list(&restored, Notes, "")["total"], 1);
    Ok(())
}
