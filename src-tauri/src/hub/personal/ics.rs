//! A deliberately small VEVENT grammar. No alarm, attachment or remote
//! property is ever executed or dereferenced.
use super::*;
use std::io::Read;
const MAX: usize = 2 * 1024 * 1024;
fn unescape(s: &str) -> Result<String> {
    let mut out = String::new();
    let mut it = s.chars();
    while let Some(ch) = it.next() {
        if ch == '\\' {
            out.push(match it.next() {
                Some('n' | 'N') => '\n',
                Some(c @ (';' | ',' | '\\')) => c,
                _ => return Err("Invalid escape".into()),
            })
        } else {
            out.push(ch)
        }
    }
    Ok(out)
}
fn date(key: &str, value: &str) -> Result<(String, String, bool, i64)> {
    let all = key.ends_with(";VALUE=DATE") || value.len() == 8;
    let z = key.split_once(";TZID=").map(|(_, v)| v).unwrap_or("UTC");
    if !value.is_ascii()
        || !(key == "DTSTART"
            || key == "DTEND"
            || key.ends_with(";VALUE=DATE")
            || key.ends_with(";VALUE=DATE-TIME")
            || key.contains(";TZID="))
        || !(if all {
            value.len() == 8
        } else {
            value.strip_suffix('Z').unwrap_or(value).len() == 15
                && value.as_bytes()[8] == b'T'
                && &value[13..15] == "00"
        })
        || value.ends_with('Z') && z != "UTC"
    {
        return Err("Invalid date".into());
    }
    let wall = format!(
        "{}-{}-{}T{}:{}",
        &value[..4],
        &value[4..6],
        &value[6..8],
        if all { "00" } else { &value[9..11] },
        if all { "00" } else { &value[11..13] }
    );
    let ms = civil(&wall)?
        .to_zoned_datetime(store::zone(z)?)?
        .timestamp()
        .as_millisecond();
    Ok((wall, z.into(), all, ms))
}
fn event(fields: &HashMap<String, (String, String)>) -> Result<Item> {
    let val = |k: &str| fields.get(k).map(|v| v.1.as_str()).unwrap_or("");
    let start = fields.get("DTSTART").ok_or("Missing start")?;
    let (wall, zone, all, at) = date(&start.0, &start.1)?;
    let minutes = if let Some((k, s)) = fields.get("DTEND") {
        let (_, _, same, end) = date(k, s)?;
        if same != all {
            return Err("Mixed dates".into());
        }
        if all {
            ((end - at) as f64 / DAY as f64).round() as i64 * 1440
        } else {
            (end - at) / MIN
        }
    } else if all {
        1440
    } else {
        60
    };
    if fields.contains_key("RRULE")
        && !matches!(
            val("RRULE"),
            "FREQ=DAILY" | "FREQ=WEEKLY" | "FREQ=MONTHLY" | "FREQ=YEARLY"
        )
    {
        return Err("Unsupported recurrence".into());
    }
    let uid = val("UID");
    if uid.is_empty() || uid.len() > 512 {
        return Err("Missing UID".into());
    }
    let key = uid
        .strip_suffix("@dynamic-notch")
        .and_then(|id| uuid::Uuid::parse_str(id).ok())
        .unwrap_or_else(|| {
            uuid::Uuid::from_bytes(
                blake3::hash(uid.as_bytes()).as_bytes()[..16]
                    .try_into()
                    .unwrap(),
            )
        });
    let mut i = Item {
        id: key.to_string(),
        event: true,
        title: unescape(val("SUMMARY"))?,
        body: unescape(val("DESCRIPTION"))?,
        location: unescape(val("LOCATION"))?,
        color: val("COLOR").into(),
        url: val("URL").into(),
        wall,
        zone,
        all,
        minutes,
        lead: -1,
        repeat: val("RRULE")
            .strip_prefix("FREQ=")
            .unwrap_or(val("RRULE"))
            .into(),
        ..Item::default()
    };
    i.validate()?;
    Ok(i)
}
pub fn parse(raw: &str) -> Result<Vec<Item>> {
    if raw.len() > MAX || raw.contains('\0') {
        return Err("Invalid input".into());
    }
    let mut lines: Vec<String> = vec![];
    for l in raw.trim_start_matches('\u{feff}').lines() {
        if l.starts_with([' ', '\t']) {
            lines.last_mut().ok_or("Invalid folding")?.push_str(&l[1..])
        } else if !l.is_empty() {
            lines.push(l.to_string())
        }
        if lines.len() > 80000 || lines.last().is_some_and(|v| v.len() > 16384) {
            return Err("Oversized".into());
        }
    }
    let mut fields = HashMap::new();
    let mut output = vec![];
    let mut state = 0;
    for line in lines {
        match (state, line.as_str()) {
            (0, "BEGIN:VCALENDAR") => state = 1,
            (1, "BEGIN:VEVENT") => {
                fields.clear();
                state = 2
            }
            (2, "END:VEVENT") if output.len() < 5000 => {
                output.push(event(&fields)?);
                state = 1
            }
            (1, "END:VCALENDAR") => state = 3,
            (1 | 2, _) => {
                let (key, val) = line.split_once(':').ok_or("Invalid property")?;
                let name = key.split(';').next().unwrap_or("");
                if matches!(
                    name,
                    "BEGIN"
                        | "END"
                        | "EXDATE"
                        | "RDATE"
                        | "RECURRENCE-ID"
                        | "DURATION"
                        | "EXRULE"
                        | "ATTACH"
                        | "ACTION"
                ) {
                    return Err("Unsupported calendar component".into());
                }
                if state == 2
                    && fields
                        .insert(name.into(), (key.into(), val.into()))
                        .is_some()
                {
                    return Err("Duplicate property".into());
                }
            }
            _ => return Err("Invalid calendar".into()),
        }
    }
    if state != 3 || output.is_empty() {
        return Err("Incomplete calendar".into());
    }
    Ok(output)
}
fn push(out: &mut String, line: &str) {
    let mut used = 0;
    for c in line.chars() {
        if used + c.len_utf8() > 75 {
            out.push_str("\r\n ");
            used = 1;
        }
        out.push(c);
        used += c.len_utf8();
    }
    out.push_str("\r\n");
}
// RFC 5545 uses the basic format with a fixed field order and no fractions.
fn basic(dt: jiff::civil::DateTime, all_day: bool) -> String {
    let date = format!("{:04}{:02}{:02}", dt.year(), dt.month(), dt.day());
    if all_day {
        date
    } else {
        format!(
            "{date}T{:02}{:02}{:02}",
            dt.hour(),
            dt.minute(),
            dt.second()
        )
    }
}
pub fn encode(c: &rusqlite::Connection) -> Result<String> {
    let mut out =
        "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Dynamic Notch//Local//EN\r\n".to_string();
    let mut stmt = c.prepare("SELECT data FROM planner WHERE event=1 ORDER BY id LIMIT 5001")?;
    let stamp = basic(local(now(), "UTC")?, false);
    for (n, raw) in stmt.query_map([], |r| r.get::<_, String>(0))?.enumerate() {
        if n >= 5000 {
            return Err("Too many events".into());
        }
        let i: Item = serde_json::from_str(&raw?)?;
        push(&mut out, "BEGIN:VEVENT");
        push(&mut out, &format!("UID:{}@dynamic-notch", i.id));
        push(&mut out, &format!("DTSTAMP:{stamp}Z"));
        for (k, v) in [
            ("SUMMARY", &i.title),
            ("DESCRIPTION", &i.body),
            ("LOCATION", &i.location),
        ] {
            if !v.is_empty() {
                push(
                    &mut out,
                    &format!(
                        "{k}:{}",
                        v.replace('\\', "\\\\")
                            .replace('\r', "")
                            .replace('\n', "\\n")
                            .replace(';', "\\;")
                            .replace(',', "\\,")
                    ),
                )
            }
        }
        for (k, v) in [("COLOR", &i.color), ("URL", &i.url)] {
            if !v.is_empty() {
                push(&mut out, &format!("{k}:{v}"))
            }
        }
        for (k, ms) in [("DTSTART", i.start), ("DTEND", i.end(i.start)?)] {
            let dt = local(ms, &i.zone)?;
            let v = if i.all {
                format!(";VALUE=DATE:{}", basic(dt, true))
            } else {
                if i.zone == "UTC" {
                    format!(":{}Z", basic(dt, false))
                } else {
                    format!(";TZID={}:{}", i.zone, basic(dt, false))
                }
            };
            push(&mut out, &format!("{k}{v}"));
        }
        if !i.repeat.is_empty() {
            push(&mut out, &format!("RRULE:FREQ={}", i.repeat))
        }
        push(&mut out, "END:VEVENT");
        if out.len() + 15 > MAX {
            return Err("Too large".into());
        }
    }
    push(&mut out, "END:VCALENDAR");
    Ok(out)
}
pub fn file(app: &AppHandle, import: bool) -> Result<Value> {
    let picker = app.dialog().file().add_filter("iCalendar", &["ics"]);
    if import {
        let Some(path) = picker.blocking_pick_file() else {
            return Ok(Value::Null);
        };
        let path = path.into_path()?;
        if !path.symlink_metadata()?.is_file() {
            return Err("Unsafe file".into());
        }
        let mut raw = String::new();
        std::fs::File::open(path)?
            .take(MAX as u64 + 1)
            .read_to_string(&mut raw)?;
        let items = parse(&raw)?;
        let mut guard = db(app)?;
        let tx = guard.store()?.sql.transaction()?;
        let mut n = 0;
        for item in items {
            n += item.insert(&tx, now(), true)?;
        }
        tx.commit()?;
        Ok(json!(n))
    } else {
        let Some(path) = picker.set_file_name("Schedule.ics").blocking_save_file() else {
            return Ok(Value::Null);
        };
        let path = path.into_path()?;
        if !path
            .extension()
            .is_some_and(|s| s.eq_ignore_ascii_case("ics"))
        {
            return Err("Invalid extension".into());
        }
        let raw = encode(&db(app)?.store()?.sql)?;
        files::export(&path, &raw)?;
        Ok(json!(true))
    }
}
