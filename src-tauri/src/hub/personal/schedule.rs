use super::*;
use rusqlite::{Connection, OptionalExtension};
use std::sync::mpsc::{Receiver, RecvTimeoutError};

#[derive(Default)]
pub struct Batch {
    pub count: usize,
    pub first: Option<Item>,
}

// Consume each deadline in the same transaction as the next cursor. A restart
// can lose a toast after commit, but cannot send a committed toast twice.
pub fn drain(c: &mut Connection, clock: i64, batch: &mut Batch) -> Result<bool> {
    let tx = c.transaction()?;
    let mut s = tx.prepare(
        "SELECT data,occurrence,stage FROM planner WHERE alarm<=? ORDER BY alarm LIMIT 128",
    )?;
    let rows = s
        .query_map([clock], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, u8>(2)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    drop(s);
    let full = rows.len() == 128;
    for (raw, mut at, mut stage) in rows {
        let item: Item = serde_json::from_str(&raw)?;
        let mut alarm = None;
        let mut notify = !item.event;
        if item.event {
            if item.end(at)? <= clock {
                // Jump to a bounded window after suspend. All-day spans can cross
                // a DST transition. Skip only instances known to have ended.
                let lower = clock - item.minutes * MIN - if item.all { DAY } else { 0 };
                while let Some(next) = item.next(lower.max(at + 1))? {
                    at = next;
                    stage = 0;
                    if item.end(at)? > clock {
                        break;
                    }
                }
            }
            let end = item.end(at)?;
            if end <= clock {
                stage = 3;
            } else if at <= clock {
                notify = stage == 0 && item.lead >= 0;
                stage = 2;
                alarm = Some(end)
            } else if at - item.lead.max(0) * MIN <= clock {
                notify = stage == 0 && item.lead >= 0;
                stage = 1;
                alarm = Some(at)
            } else {
                alarm = Some(at - item.lead.max(0) * MIN);
            }
        } else {
            stage = 3
        }
        tx.execute(
            "UPDATE planner SET occurrence=?,alarm=?,stage=? WHERE id=?",
            params![at, alarm, stage, item.id],
        )?;
        if notify {
            batch.count += 1;
            batch.first.get_or_insert(item);
        }
    }
    tx.commit()?;
    Ok(full)
}
pub fn snapshot(c: &Connection) -> Result<Value> {
    let mut output = json!([]);
    for (kind,sql) in [
 ("now","SELECT data,occurrence FROM planner WHERE event=1 AND stage=2 ORDER BY occurrence DESC LIMIT 1"),
 ("next","SELECT data,occurrence FROM planner WHERE event=1 AND stage IN (0,1) AND alarm IS NOT NULL ORDER BY occurrence LIMIT 1"),
 ("due","SELECT data,occurrence FROM planner WHERE event=0 AND stage=3 ORDER BY occurrence DESC LIMIT 1")]{
 let row=c.query_row(sql,[],|r|Ok((r.get::<_,String>(0)?,r.get::<_,i64>(1)?))).optional()?;
 if let Some((raw,at))=row{
 let i:Item=serde_json::from_str(&raw)?;
 output.as_array_mut().unwrap().push(json!({"kind":kind,"id":i.id,"title":i.title,"at":at,"url":i.url,"lead":i.lead}));
 }
 }
    Ok(output)
}
fn cycle(app: &AppHandle) -> Result<Option<i64>> {
    let mut batch = Batch::default();
    while drain(&mut db(app)?.store()?.sql, now(), &mut batch)? {
        std::thread::yield_now();
    }
    let p = options(app);
    if let Some(i) = batch.first {
        // Refresh a mounted overdue view even if notifications are muted.
        let _ = app.emit_to("main", "planner-changed", ());
        let title = if batch.count > 1 {
            format!("{} reminders due", batch.count)
        } else {
            i.title
        };
        if !live::quiet(app) && (p.notify || p.compact) {
            if !p.compact {
                utilities::desktop_alert(app, &title);
            } else {
                utilities::alert(
                    app,
                    &format!("{}-alert-{}", if i.event { "event" } else { "task" }, i.id),
                    &title,
                    5,
                    p.notify,
                    false,
                );
            }
        }
    }
    let (latest, deadline) = {
        let mut guard = db(app)?;
        let c = &guard.store()?.sql;
        (snapshot(c)?, earliest(c)?)
    };
    let _ = app.emit_to("main", "agenda", visible(app, latest));
    Ok(deadline)
}

pub fn visible(app: &AppHandle, mut latest: Value) -> Value {
    let settings = crate::snapshot(app).settings;
    if let Some(rows) = latest.as_array_mut() {
        rows.retain(|row| {
            let widget = if row["kind"] == "due" {
                "tasks"
            } else {
                "calendar"
            };
            settings.enabled
                && !settings
                    .disabled
                    .iter()
                    .chain(&settings.hidden)
                    .any(|k| k == widget)
        });
    }
    latest
}
pub fn wait(deadline: i64, clock: i64) -> Duration {
    Duration::from_millis((deadline - clock).clamp(0, 60000) as u64)
}
pub fn worker(app: AppHandle, rx: Receiver<()>) {
    loop {
        let deadline = cycle(&app).unwrap_or_else(|_| Some(now() + MIN));
        if let Some(at) = deadline {
            // Recheck wall time after suspend or clock corrections without polling SQLite.
            while at > now() {
                match rx.recv_timeout(wait(at, now())) {
                    Ok(()) => break,
                    Err(RecvTimeoutError::Disconnected) => return,
                    Err(RecvTimeoutError::Timeout) => {}
                }
            }
        } else if rx.recv().is_err() {
            return;
        }
    }
}
