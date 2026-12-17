//! Isolated scale checks. No system clipboard, personal paths or production retention overrides.
use super::*;
use std::{fs, time::Instant};
use tempfile::tempdir;

fn samples(mut run: impl FnMut() -> Result<()>, count: usize) -> Result<Vec<f64>> {
    run()?;
    (0..count)
        .map(|_| {
            let t = Instant::now();
            run()?;
            Ok(t.elapsed().as_secs_f64() * 1000.)
        })
        .collect()
}

#[test]
#[ignore = "release benchmark with synthetic data only"]
fn performance_fixture() -> Result<()> {
    let tmp = tempdir()?;
    let mut d = Db::open(tmp.path().join("test"))?;
    let mut metrics = json!({});
    let tx = d.sql.transaction()?;
    tx.execute_batch("WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<50000)
    INSERT INTO clipboard SELECT 'c'||x,'h'||x,'Synthetic clipboard '||x,'text',32,0,x FROM n;
    INSERT INTO launcher SELECT 'a'||rowid,'Application '||rowid,'/App/'||rowid,'app',0,1 FROM clipboard WHERE rowid<=10000;
    INSERT INTO notes SELECT 'n'||rowid,'Title '||rowid,'Field journal '||rowid,0,0,rowid,rowid FROM clipboard WHERE rowid<=10000;")?;
    // Windows requires the volume prefix as well as a rooted path.
    let prefix = tmp.path().join("synthetic").join("ref-");
    assert!(prefix.is_absolute());
    tx.execute("INSERT INTO shelf SELECT 's'||rowid,?1||rowid,0,'File '||rowid,'txt',12,0,rowid FROM clipboard WHERE rowid<=10000",
        [prefix.to_str().ok_or("Temporary path is not UTF-8")?])?;
    tx.commit()?;
    for (key, m, q, total) in [
        ("shelfPage", Module::Shelf, "", 10000),
        ("clipboardPage", Module::Clipboard, "", 50000),
        ("notesPage", Module::Notes, "", 10000),
        ("notesSearch", Module::Notes, "journal 12", 111),
        ("clipboardSearch", Module::Clipboard, "clipboard 12", 1111),
    ] {
        metrics[key] = json!(samples(
            || {
                let page = d.list(m, q.into(), String::new(), 40)?;
                assert_eq!(page["total"], total);
                assert_eq!(page["items"].as_array().unwrap().len(), 40);
                Ok(())
            },
            21
        )?);
    }
    metrics["catalog"] = json!(samples(
        || {
            assert_eq!(launcher::catalog(&d)?.as_array().unwrap().len(), 10000);
            Ok(())
        },
        7
    )?);
    let mut plans = vec![];
    for table in ["clipboard", "shelf", "notes"] {
        let order = if table == "notes" {
            "modified"
        } else {
            "created"
        };
        let sql=format!("EXPLAIN QUERY PLAN SELECT id FROM {table} ORDER BY pinned DESC,{order} DESC,rowid DESC LIMIT 40 OFFSET 40");
        let mut stmt = d.sql.prepare(&sql)?;
        let rows = stmt
            .query_map([], |row| row.get::<_, String>(3))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        plans.push(rows);
    }
    d.clean()?;
    assert_eq!(
        d.list(Module::Clipboard, "".into(), "".into(), 0)?["total"],
        0
    );
    assert_eq!(d.list(Module::Shelf, "".into(), "".into(), 0)?["total"], 0);
    let path = tmp.path().join("synthetic.png");
    image::RgbImage::from_fn(2048, 2048, |x, y| {
        image::Rgb([x as u8, y as u8, (x ^ y) as u8])
    })
    .save(&path)?;
    let raw = fs::read(&path)?;
    d.prefs.clipboard.enabled = true;
    d.prefs.clipboard.mb = 16;
    assert!(d.record("image", "", &raw)?);
    assert!(!d.record("image", "", &vec![0; 17 * 1024 * 1024])?);
    metrics["thumbnail"] = json!(samples(
        || {
            assert!(files::shelf_thumbnail(path.clone())?.is_string());
            Ok(())
        },
        8
    )?);
    metrics["clipboardDedup"] = json!(samples(
        || {
            assert!(d.record("image", "", &raw)?);
            Ok(())
        },
        12
    )?);
    assert_eq!(
        d.list(Module::Clipboard, "".into(), "".into(), 0)?["total"],
        1
    );
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../reports/perf");
    fs::create_dir_all(&root)?;
    fs::write(
        root.join("database.json"),
        serde_json::to_vec_pretty(
            &json!({"samples":metrics,"plans":plans,"rows":{"notes":10000,"clipboard":50000,"shelf":10000,"launcher":10000}}),
        )?,
    )?;
    Ok(())
}
