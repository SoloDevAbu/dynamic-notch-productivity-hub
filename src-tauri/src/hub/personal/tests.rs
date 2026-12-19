use super::*;
use schedule::{drain, Batch};
use std::time::Instant;
fn sample(event: bool, wall: &str, repeat: &str) -> Item {
    let mut i = Item {
        id: id(),
        event,
        title: "Planning".into(),
        zone: "America/New_York".into(),
        wall: wall.into(),
        repeat: repeat.into(),
        minutes: 60,
        lead: 10,
        ..Item::default()
    };
    i.validate().unwrap();
    i
}
#[test]
fn wall_time_dst_gap_fold_leap_and_travel() -> Result<()> {
    let i = sample(true, "2028-03-11T12:00", "DAILY");
    let at = i.next(i.start + 1)?.unwrap();
    assert_eq!(at - i.start, 23 * 60 * MIN);
    assert_eq!(local(at, "America/New_York")?.hour(), 12);
    assert_eq!(local(at, "Europe/London")?.hour(), 16);
    let i = sample(true, "2028-11-04T12:00", "DAILY");
    assert_eq!(i.next(i.start + 1)?.unwrap() - i.start, 25 * 60 * MIN);
    let i = sample(true, "2028-03-12T02:30", "");
    assert_eq!(local(i.start, &i.zone)?.hour(), 3);
    let i = sample(true, "2028-02-29T09:45", "YEARLY");
    assert_eq!(local(i.next(i.start + 1)?.unwrap(), &i.zone)?.year(), 2032);
    let i = sample(true, "2028-01-31T09:00", "MONTHLY");
    assert_eq!(local(i.next(i.start + 1)?.unwrap(), &i.zone)?.month(), 3);
    Ok(())
}
#[test]
fn reminders_reopen_after_sleep_once_and_snooze() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let item = sample(false, "2031-02-01T10:00", "WEEKLY");
    let key = &item.id;
    let t = item.start;
    {
        let mut db = Db::open(tmp.path().into())?;
        item.insert(&db.sql, t - 1000, false)?;
        assert_eq!(earliest(&db.sql)?, Some(t));
        let mut b = Batch::default();
        drain(&mut db.sql, t + 5000, &mut b)?;
        assert_eq!(b.count, 1);
    }
    let mut db = Db::open(tmp.path().into())?;
    let c = &mut db.sql;
    let mut b = Batch::default();
    drain(c, t + 6000, &mut b)?;
    assert_eq!(b.count, 0);
    change(c, key, "snooze", t + 6000, 10)?;
    assert_eq!(earliest(c)?, Some(t + 6000 + 10 * MIN));
    drain(c, t + DAY, &mut b)?;
    assert_eq!(b.count, 1);
    change(c, key, "complete", t + DAY, 10)?;
    assert_eq!(get(c, key)?.start, t + 7 * DAY);
    let history: String =
        c.query_row("SELECT id FROM planner WHERE completed>0", [], |r| r.get(0))?;
    change(c, &history, "undo", t + DAY, 10)?;
    assert_eq!(get(c, &history)?.completed, 0);
    change(c, &history, "delete", t + DAY, 10)?;
    assert!(get(c, &history).is_err());
    Ok(())
}
#[test]
fn all_day_recovery_across_dst_keeps_the_current_day() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let mut db = Db::open(tmp.path().into())?;
    let mut event = sample(true, "2028-03-08T00:00", "DAILY");
    event.all = true;
    event.minutes = 1440;
    event.validate()?;
    event.insert(&db.sql, event.start, false)?;
    let mut batch = Batch::default();
    for wall in ["2028-03-12T00:00", "2028-03-13T00:00", "2028-11-05T00:00"] {
        let day = sample(true, wall, "").start;
        drain(&mut db.sql, day + MIN, &mut batch)?;
        let view = schedule::snapshot(&db.sql)?;
        assert_eq!(view[0]["kind"], "now");
        assert_eq!(view[0]["at"], day);
        assert_eq!(earliest(&db.sql)?, Some(event.end(day)?));
    }
    Ok(())
}
#[test]
fn agenda_stages_and_backup() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let mut db = Db::open(tmp.path().join("source"))?;
    let i = sample(true, "2031-02-01T10:00", "DAILY");
    let t = i.start;
    let mut task = sample(false, "2031-02-01T10:00", "");
    task.list = "Home".into();
    let c = &mut db.sql;
    i.insert(c, t - MIN, false)?;
    task.insert(c, t - MIN, false)?;
    let mut b = Batch::default();
    drain(c, t - 1000, &mut b)?;
    assert_eq!(b.count, 1);
    assert_eq!(schedule::snapshot(c)?[0]["kind"], "next");
    drain(c, t + 5000, &mut b)?;
    assert_eq!(b.count, 2);
    assert_eq!(schedule::snapshot(c)?[0]["kind"], "now");
    drain(c, t + 10 * DAY + 2 * 60 * MIN, &mut b)?;
    assert_eq!(earliest(c)?, Some(t + 11 * DAY - 10 * MIN));
    let raw = db.backup_bytes()?;
    let mut d = Db::open(tmp.path().join("to"))?;
    assert_eq!(d.restore_bytes(&raw)?, 3);
    assert_eq!(d.restore_bytes(&raw)?, 0);
    assert_eq!(lists(&d.sql)?, ["Home"]);
    assert_eq!(
        d.restore_bytes(br#"{"version":1,"notes":[],"sessions":[]}"#)?,
        0
    );
    Ok(())
}
#[test]
fn calendar_boundary_roundtrip_and_untrusted_imports() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let db = Db::open(tmp.path().into())?;
    let mut item = sample(true, "2032-02-29T09:00", "YEARLY");
    item.body = "Hello,\\\n;✨".repeat(40);
    item.url = "https://example.test/meeting".into();
    item.insert(&db.sql, now(), false)?;
    let raw = ics::encode(&db.sql)?;
    assert!(raw.lines().all(|l| l.len() <= 75));
    let restored = ics::parse(&raw)?.remove(0);
    assert_eq!(restored.body, item.body);
    assert_eq!(restored.start, item.start);
    assert_eq!(restored.repeat, item.repeat);
    assert_eq!(restored.insert(&db.sql, now(), true)?, 0);
    for s in [
        "javascript:alert(1)",
        "file:///etc",
        "https://me@host/path",
        "https://a\\bad",
        "https://host\nURL:http://a",
    ] {
        assert!(!meeting(s));
        assert!(ics::parse(&raw.replace(&item.url, s)).is_err())
    }
    for input in [
        raw.replace("YEARLY", "YEARLY;COUNT=3"),
        raw.replace("END:VEVENT", "BEGIN:VALARM"),
        raw.replace("DTSTART", "EXDATE"),
        "x".repeat(2097153),
    ] {
        assert!(ics::parse(&input).is_err())
    }
    Ok(())
}
#[test]
fn utc_and_all_day_roundtrip_and_task_dst() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let mut db = Db::open(tmp.path().into())?;
    let c = &mut db.sql;
    let mut i = sample(true, "2032-02-29T00:00", "");
    i.zone = "UTC".into();
    i.all = true;
    i.minutes = 1440;
    i.validate()?;
    i.insert(c, now(), false)?;
    let mut j = i.clone();
    j.id = id();
    j.all = false;
    j.minutes = 45;
    j.insert(c, now(), false)?;
    let raw = ics::encode(c)?;
    assert!(raw.contains("DTSTART:20320229T000000Z"));
    assert!(raw.contains("DTEND;VALUE=DATE:20320301"));
    assert_eq!(ics::parse(&raw)?.len(), 2);
    assert!(civil("2032-+2-29T00:00").is_err());
    let task = sample(false, "2028-03-11T02:30", "DAILY");
    task.insert(c, task.start, false)?;
    change(c, &task.id, "complete", task.start, 10)?;
    let next = get(c, &task.id)?;
    assert_eq!(next.wall, "2028-03-12T02:30");
    assert_eq!(local(next.start, &task.zone)?.hour(), 3);
    change(c, &task.id, "complete", next.start, 10)?;
    assert_eq!(get(c, &task.id)?.wall, "2028-03-13T02:30");
    Ok(())
}
#[test]
fn bundled_zones_resolve_offline() -> Result<()> {
    assert!(store::verify_zones()? > 500);
    assert!(store::zone("../invalid").is_err());
    assert!(store::zone("Invalid/Example").is_err());
    Ok(())
}
#[test]
fn global_shortcut_scope_and_preferences() {
    let mut p = defaults();
    assert!(p.valid());
    p.keys.insert("reminder".into(), 1);
    assert!(p.valid());
    assert!(combo(1)
        .parse::<tauri_plugin_global_shortcut::Shortcut>()
        .is_ok());
    p.keys.insert("sleep".into(), 1);
    assert!(!p.valid());
    p.keys.clear();
    p.order.push("shell:bad".into());
    assert!(!p.valid());
}
#[test]
fn migration_and_atomic_series_edit() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let root = tmp.path().to_path_buf();
    {
        let d = Db::open(root.clone())?;
        d.sql.execute_batch("DROP TABLE planner; DROP TABLE task_lists; PRAGMA user_version=4; INSERT INTO notes VALUES('sentinel','before','kept',0,0,1,1);")?;
    }
    let mut d = Db::open(root)?;
    let c = &mut d.sql;
    assert_eq!(
        c.query_row("PRAGMA user_version", [], |r| r.get::<_, u32>(0))?,
        5
    );
    assert_eq!(
        c.query_row("SELECT body FROM notes", [], |r| r.get::<_, String>(0))?,
        "kept"
    );
    let mut i = sample(true, "2031-07-05T12:00", "WEEKLY");
    let t = i.start;
    i.insert(c, t - DAY, false)?;
    let mut b = Batch::default();
    drain(c, t - 5 * MIN, &mut b)?;
    assert_eq!(b.count, 1);
    i.title = "Edited".into();
    save(c, i.clone(), t - 4 * MIN)?;
    drain(c, t - 3 * MIN, &mut b)?;
    assert_eq!(b.count, 1);
    i.url = "file:///invalid".into();
    assert!(save(c, i.clone(), t).is_err());
    assert_eq!(get(c, &i.id)?.title, "Edited");
    change(c, &i.id, "delete", t, 10)?;
    assert_eq!(earliest(c)?, None);
    Ok(())
}
#[test]
#[ignore = "permanent release workload"]
fn personal_benchmark() -> Result<()> {
    let temp = tempfile::tempdir()?;
    let mut d = Db::open(temp.path().into())?;
    let mut item = sample(true, "2030-01-30T09:00", "");
    let t = item.start;
    let start = Instant::now();
    let tx = d.sql.transaction()?;
    for n in 0..10000 {
        item.id = id();
        item.title = format!("Event {n}");
        item.repeat = if n < 1000 {
            "MONTHLY".into()
        } else {
            String::new()
        };
        item.insert(&tx, t - 20 * MIN, false)?;
    }
    tx.commit()?;
    let creation = start.elapsed().as_millis();
    let tx = d.sql.transaction()?;
    for n in 0..10000 {
        let mut task = sample(false, if n < 5000 { "2029-12-01T10:00" } else { "" }, "");
        task.title = format!("Task {n}");
        task.insert(&tx, t - 60 * DAY, false)?;
    }
    tx.commit()?;
    let c = &mut d.sql;
    let start = Instant::now();
    let mut batch = Batch::default();
    while drain(c, t - 20 * MIN, &mut batch)? {}
    assert_eq!(batch.count, 5000);
    let concurrent = start.elapsed().as_millis();
    let mut q = Query {
        view: "events".into(),
        from: t - DAY,
        to: t + 40 * DAY,
        q: "Event 9999".into(),
        list: "".into(),
        offset: 0,
    };
    let mut samples = vec![];
    for (view, needle) in [
        ("events", "Event 9999"),
        ("events", ""),
        ("all", "Task 9999"),
    ] {
        q.view = view.into();
        q.q = needle.into();
        let mut times = vec![];
        for _ in 0..7 {
            let start = Instant::now();
            let page = query(c, &q)?;
            times.push(start.elapsed().as_micros());
            assert_eq!(
                page["items"].as_array().unwrap().len(),
                if needle.is_empty() { 80 } else { 1 }
            );
        }
        times.sort();
        samples.push(times[3]);
    }
    let start = Instant::now();
    for _ in 0..1000 {
        assert!(item.next(t + DAY)?.is_none());
    }
    let recurring = sample(true, "2024-02-29T10:00", "YEARLY");
    for _ in 0..1000 {
        assert!(recurring.next(t)?.is_some());
    }
    let recurrence = start.elapsed().as_micros();
    let raw = format!(
        "BEGIN:VCALENDAR\n{}END:VCALENDAR",
        (0..1000)
            .map(|n| format!(
                "BEGIN:VEVENT\nUID:{n}\nDTSTART:20300101T120000Z\nSUMMARY:Sample\nEND:VEVENT\n"
            ))
            .collect::<String>()
    );
    let start = Instant::now();
    let tx = c.transaction()?;
    for i in ics::parse(&raw)? {
        i.insert(&tx, t, false)?;
    }
    tx.commit()?;
    let import = start.elapsed().as_millis();
    let (_send, rx) = sync_channel::<()>(1);
    let mut lag = vec![];
    for _ in 0..12 {
        let deadline = now() + 25;
        while now() < deadline {
            assert!(rx.recv_timeout(schedule::wait(deadline, now())).is_err())
        }
        lag.push(now() - deadline);
    }
    let start = Instant::now();
    for _ in 0..100000 {
        assert_eq!(schedule::wait(t + DAY, now()), Duration::from_secs(60))
    }
    let idle = start.elapsed().as_micros();
    let report = json!({"creationMs":creation,"batchMs":concurrent,"eventSearchUs":samples[0],"rangeUs":samples[1],"taskSearchUs":samples[2],"recurrenceUs":recurrence,"importMs":import,"wakeLagMs":lag,"idle100kUs":idle});
    std::fs::create_dir_all("../reports/perf")?;
    std::fs::write("../reports/perf/personal.json", report.to_string())?;
    println!("::notice title=Personal costs::{report}");
    assert!(
        samples[0] < 500000
            && samples[1] < 2000000
            && samples[2] < 500000
            && concurrent < 10000
            && import < 10000
    );
    Ok(())
}
