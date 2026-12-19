use super::*;
use jiff::{civil::DateTime, tz::TimeZone, Timestamp, ToSpan};
use rusqlite::{Connection, OptionalExtension};
use std::{
    collections::{BinaryHeap, VecDeque},
    io::Read,
    sync::OnceLock,
};
include!(concat!(env!("OUT_DIR"), "/zones.rs"));

pub const DAY: i64 = 86400000;
pub const MIN: i64 = 60000;
pub const LIMIT: i64 = 4133980800000;
#[derive(Clone, Serialize, Deserialize, Default, Debug)]
#[serde(deny_unknown_fields, default)]
pub struct Item {
    pub id: String,
    pub event: bool,
    pub title: String,
    pub body: String,
    pub location: String,
    pub url: String,
    pub color: String,
    pub wall: String,
    pub zone: String,
    pub start: i64,
    pub minutes: i64,
    pub all: bool,
    pub repeat: String,
    pub lead: i64,
    pub pinned: bool,
    pub priority: u8,
    pub list: String,
    pub completed: i64,
    pub snoozed: i64,
}

pub fn meeting(s: &str) -> bool {
    s.len() <= 2048
        && !s.contains(['\\', '\n', '\r', '\t', ' '])
        && (s.starts_with("https://") || s.starts_with("http://"))
        && url::Url::parse(s)
            .is_ok_and(|u| u.has_host() && u.password().is_none() && u.username().is_empty())
}
#[cfg(test)]
pub(super) fn verify_zones() -> Result<usize> {
    for &(name, _) in INDEX {
        zone(name)?;
    }
    Ok(INDEX.len())
}
pub fn valid_list(s: &str) -> bool {
    !s.trim().is_empty() && s.len() <= 100 && !s.contains(char::is_control)
}
// Accept only the minute-precision civil shape used by datetime-local.
// Jiff validates the Gregorian date and the separate named zone.
pub(super) fn civil(wall: &str) -> Result<DateTime> {
    if wall.len() != 16
        || !wall.is_ascii()
        || !wall
            .bytes()
            .enumerate()
            .all(|(i, b)| matches!(i, 4 | 7 | 10 | 13) || b.is_ascii_digit())
        || wall.as_bytes()[4] != b'-'
        || wall.as_bytes()[7] != b'-'
        || wall.as_bytes()[10] != b'T'
        || wall.as_bytes()[13] != b':'
    {
        return Err("Invalid wall time".into());
    }
    Ok(DateTime::new(
        wall[..4].parse()?,
        wall[5..7].parse()?,
        wall[8..10].parse()?,
        wall[11..13].parse()?,
        wall[14..].parse()?,
        0,
        0,
    )?)
}
pub fn local(ms: i64, z: &str) -> Result<DateTime> {
    Ok(Timestamp::from_millisecond(ms)?
        .to_zoned_datetime(zone(z)?)
        .datetime())
}
pub(super) fn zone(z: &str) -> Result<TimeZone> {
    if z.is_empty()
        || z.len() > 80
        || z.contains("..")
        || z.starts_with('/')
        || !z
            .bytes()
            .all(|v| v.is_ascii_alphanumeric() || b"_+-/".contains(&v))
    {
        return Err("Invalid zone".into());
    }
    static DATA: OnceLock<Vec<u8>> = OnceLock::new();
    static CACHE: Mutex<VecDeque<(usize, TimeZone)>> = Mutex::new(VecDeque::new());
    let key = z.to_ascii_lowercase();
    let i = INDEX
        .binary_search_by_key(&key.as_str(), |entry| entry.0)
        .map_err(|_| "Unknown zone")?;
    let mut cache = CACHE.lock().map_err(|_| "Zone cache unavailable")?;
    if let Some((_, tz)) = cache.iter().find(|(id, _)| *id == i) {
        return Ok(tz.clone());
    }
    let data = DATA.get_or_init(|| {
        let mut raw = Vec::new();
        flate2::read::ZlibDecoder::new(&include_bytes!(concat!(env!("OUT_DIR"), "/tzif.z"))[..])
            .read_to_end(&mut raw)
            .expect("bundled TZif data");
        raw
    });
    let (_, (start, end)) = INDEX[i];
    let zone = TimeZone::tzif(z, &data[start..end])?;
    if cache.len() >= 16 {
        cache.pop_front();
    }
    cache.push_back((i, zone.clone()));
    Ok(zone)
}
impl Item {
    pub fn validate(&mut self) -> Result<()> {
        if uuid::Uuid::parse_str(&self.id)?.to_string() != self.id
            || self.title.trim().is_empty()
            || self.title.len() > 500
            || self.title.contains(char::is_control)
            || self.body.len() > 8192
            || self.location.len() > 500
            || self.location.contains(char::is_control)
            || (!self.url.is_empty() && !meeting(&self.url))
            || (!self.list.is_empty() && !valid_list(&self.list))
            || !matches!(
                self.repeat.as_str(),
                "" | "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY"
            )
            || self.priority > 3
            || !(-1..=1440).contains(&self.lead)
            || !(0..=LIMIT).contains(&self.completed)
            || !(0..=LIMIT).contains(&self.snoozed)
            || (!self.color.is_empty()
                && (self.color.len() != 7
                    || !self.color.starts_with('#')
                    || !self.color[1..].bytes().all(|c| c.is_ascii_hexdigit())))
        {
            return Err("Invalid fields".into());
        }
        if self.event
            && (!(1..=10080).contains(&self.minutes)
                || self.completed != 0
                || self.snoozed != 0
                || self.all && self.minutes % 1440 != 0)
        {
            return Err("Invalid event".into());
        }
        if !self.event {
            self.minutes = 0;
            self.lead = 0;
            self.all = false;
        }
        if self.wall.is_empty() && !self.event && self.repeat.is_empty() {
            self.start = 0;
            self.snoozed = 0;
            self.zone.clear();
            return Ok(());
        }
        if self.wall.len() != 16 || self.all && !self.wall.ends_with("T00:00") {
            return Err("Invalid time".into());
        }
        let dt: DateTime = civil(&self.wall)?;
        self.start = dt
            .to_zoned_datetime(zone(&self.zone)?)?
            .timestamp()
            .as_millisecond();
        if !(1..LIMIT).contains(&self.start) {
            return Err("Date outside range".into());
        }
        Ok(())
    }
    pub fn end(&self, at: i64) -> Result<i64> {
        if self.all {
            Ok(local(at, &self.zone)?
                .checked_add((self.minutes / 1440).days())?
                .to_zoned_datetime(zone(&self.zone)?)?
                .timestamp()
                .as_millisecond())
        } else {
            Ok(at + self.minutes * MIN)
        }
    }
    // Jump close to the requested window, then advance from the original civil
    // anchor. Invalid dates (31st, leap day) are skipped, never clamped.
    pub fn next(&self, from: i64) -> Result<Option<i64>> {
        if self.start >= from {
            return Ok(Some(self.start));
        }
        if self.repeat.is_empty() || from >= LIMIT {
            return Ok(None);
        }
        let base: DateTime = civil(&self.wall)?;
        let tz = zone(&self.zone)?;
        let target = Timestamp::from_millisecond(from)?
            .to_zoned_datetime(tz.clone())
            .datetime();
        let years = i64::from(target.year() - base.year());
        let months = years * 12 + i64::from(target.month() - base.month());
        let days = (from - self.start) / DAY;
        let n = match self.repeat.as_str() {
            "DAILY" => days,
            "WEEKLY" => days / 7,
            "MONTHLY" => months,
            _ => years,
        };
        for k in n.saturating_sub(1).max(1)..=n + 10 {
            let delta = match self.repeat.as_str() {
                "DAILY" => k.days(),
                "WEEKLY" => k.weeks(),
                "MONTHLY" => k.months(),
                _ => k.years(),
            };
            let dt = base.checked_add(delta)?;
            if matches!(self.repeat.as_str(), "MONTHLY" | "YEARLY") && dt.day() != base.day() {
                continue;
            }
            let ms = dt
                .to_zoned_datetime(tz.clone())?
                .timestamp()
                .as_millisecond();
            if ms >= from {
                return Ok((ms < LIMIT).then_some(ms));
            }
        }
        Ok(None)
    }
    pub fn insert(&self, c: &Connection, clock: i64, add_only: bool) -> Result<usize> {
        let mut occ = self.start;
        let mut alarm =
            (self.completed == 0 && self.start != 0).then_some(self.start.max(self.snoozed));
        if self.event {
            if !self.repeat.is_empty() {
                occ = self
                    .next(clock - self.minutes * MIN - if self.all { DAY } else { 0 })?
                    .unwrap_or(self.start);
            }
            alarm = (self.end(occ)? > clock || !self.repeat.is_empty())
                .then_some(occ - self.lead.max(0) * MIN);
        }
        let count=c.execute("INSERT INTO planner VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,0) ON CONFLICT(id) DO NOTHING",params![self.id,self.event,self.start,!self.repeat.is_empty(),self.completed,self.pinned,self.list,format!("{} {} {}",self.title,self.body,self.location).to_lowercase(),serde_json::to_string(self)?,occ,alarm])?;
        if count == 0 && !add_only {
            return Err("Duplicate".into());
        }
        if count > 0 && !self.list.is_empty() {
            c.execute("INSERT OR IGNORE INTO task_lists VALUES(?)", [&self.list])?;
        }
        Ok(count)
    }
}
pub fn get(c: &Connection, id: &str) -> Result<Item> {
    Ok(serde_json::from_str(&c.query_row(
        "SELECT data FROM planner WHERE id=?",
        [id],
        |r| r.get::<_, String>(0),
    )?)?)
}
pub fn save(c: &mut Connection, mut item: Item, clock: i64) -> Result<()> {
    let tx = c.transaction()?;
    let mut retain = None;
    if item.id.is_empty() {
        item.id = id();
        item.completed = 0;
        item.snoozed = 0;
    } else {
        let old = get(&tx, &item.id)?;
        if old.event != item.event {
            return Err("Wrong type".into());
        }
        item.completed = old.completed;
        item.snoozed = if old.wall == item.wall && old.zone == item.zone {
            old.snoozed
        } else {
            0
        };
        if old.wall == item.wall
            && old.zone == item.zone
            && old.lead == item.lead
            && old.repeat == item.repeat
            && old.minutes == item.minutes
        {
            retain = Some(tx.query_row(
                "SELECT occurrence,alarm,stage FROM planner WHERE id=?",
                [&item.id],
                |r| {
                    Ok((
                        r.get::<_, i64>(0)?,
                        r.get::<_, Option<i64>>(1)?,
                        r.get::<_, u8>(2)?,
                    ))
                },
            )?);
        }
        tx.execute("DELETE FROM planner WHERE id=?", [&item.id])?;
    }
    item.validate()?;
    item.insert(&tx, clock, false)?;
    if let Some((occ, alarm, stage)) = retain {
        tx.execute(
            "UPDATE planner SET occurrence=?,alarm=?,stage=? WHERE id=?",
            params![occ, alarm, stage, item.id],
        )?;
    }
    tx.commit()?;
    Ok(())
}
pub fn change(c: &mut Connection, key: &str, op: &str, clock: i64, snooze: i64) -> Result<()> {
    let tx = c.transaction()?;
    let mut item = get(&tx, key)?;
    tx.execute("DELETE FROM planner WHERE id=?", [key])?;
    if op != "delete" {
        if item.event {
            return Err("Expected task".into());
        }
        item.snoozed = 0;
        match op {
            "snooze" if item.start > 0 && item.completed == 0 => {
                item.snoozed = clock.max(item.start) + snooze * MIN
            }
            "undo" if item.completed != 0 => item.completed = 0,
            "complete" if item.completed == 0 => {
                if !item.repeat.is_empty() {
                    if let Some(at) = item.next(clock.max(item.start) + 1)? {
                        let mut future = item.clone();
                        let dt = local(at, &item.zone)?;
                        // Retain the nominal wall clock even when a DST gap moved one occurrence.
                        future.wall = format!(
                            "{:04}-{:02}-{:02}{}",
                            dt.year(),
                            dt.month(),
                            dt.day(),
                            &item.wall[10..]
                        );
                        future.validate()?;
                        future.insert(&tx, clock, false)?;
                        item.id = id();
                    }
                    item.repeat.clear();
                }
                item.completed = clock;
            }
            _ => return Err("Invalid action".into()),
        }
        item.insert(&tx, clock, false)?;
    }
    tx.commit()?;
    Ok(())
}
#[derive(Deserialize)]
pub struct Query {
    pub view: String,
    pub from: i64,
    pub to: i64,
    pub q: String,
    pub list: String,
    pub offset: u32,
}
pub fn query(c: &Connection, x: &Query) -> Result<Value> {
    if x.q.len() > 500
        || x.list.len() > 100
        || !(0..LIMIT).contains(&x.from)
        || !(x.from..=x.from + 50 * DAY).contains(&x.to)
        || x.offset > 1_000_000
    {
        return Err("Invalid range".into());
    }
    let search = x.q.trim().to_lowercase();
    if x.view == "events" {
        let mut s=c.prepare("SELECT data FROM planner WHERE event=1 AND recurring=?1 AND start>=?2 AND start<?3 AND instr(search,?4) AND (?5='' OR json_extract(data,'$.color')=?5)")?;
        let mut heap = BinaryHeap::new();
        let mut marks = std::collections::BTreeSet::new();
        let mut count = 0;
        for recurring in [false, true] {
            let rows = s.query_map(
                params![
                    recurring,
                    if recurring { 0 } else { x.from - 8 * DAY },
                    x.to,
                    search,
                    x.list
                ],
                |r| r.get::<_, String>(0),
            )?;
            for raw in rows {
                let raw = raw?;
                let item: Item = serde_json::from_str(&raw)?;
                let mut from = x.from - item.minutes * MIN - if item.all { DAY } else { 0 };
                while let Some(ms) = item.next(from)? {
                    if ms >= x.to {
                        break;
                    }
                    if item.end(ms)? > x.from {
                        count += 1;
                        if marks.len() < 4096 {
                            marks.insert(ms);
                        }
                        heap.push((ms, raw.clone()));
                        if heap.len() > 80 {
                            heap.pop();
                        }
                    }
                    from = ms + 1;
                }
            }
        }
        let items = heap
            .into_sorted_vec()
            .into_iter()
            .map(|(ms, raw)| {
                let mut v: Value = serde_json::from_str(&raw)?;
                v["at"] = json!(ms);
                Ok(v)
            })
            .collect::<Result<Vec<_>>>()?;
        return Ok(json!({"items":items,"marks":marks,"more":count>80}));
    }
    let condition = match x.view.as_str() {
        "today" => "completed=0 AND start>=?1 AND start<?2",
        "upcoming" => "completed=0 AND start>=?2",
        "completed" => "completed>0",
        "overdue" => "completed=0 AND start>0 AND stage=3",
        "all" => "completed=0",
        _ => return Err("Invalid view".into()),
    };
    let order = if x.view == "completed" {
        "completed DESC,id"
    } else {
        "pinned DESC,start,id"
    };
    let mut s=c.prepare(&format!("SELECT data FROM planner WHERE event=0 AND {condition} AND instr(search,?3) AND (?4='' OR list=?4) ORDER BY {order} LIMIT 41 OFFSET ?5"))?;
    let mut rows = s
        .query_map(params![x.from, x.to, search, x.list, x.offset], |r| {
            r.get::<_, String>(0)
        })?
        .map(|r| Ok(serde_json::from_str::<Value>(&r?)?))
        .collect::<Result<Vec<_>>>()?;
    let more = rows.len() > 40;
    rows.truncate(40);
    Ok(json!({"items":rows,"more":more,"lists":lists(c)?}))
}
pub fn lists(c: &Connection) -> Result<Vec<String>> {
    let mut s = c.prepare("SELECT name FROM task_lists ORDER BY name")?;
    let rows = s
        .query_map([], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    Ok(rows)
}
#[derive(Default, Serialize, Deserialize)]
pub struct Archive {
    items: Vec<Item>,
    lists: Vec<String>,
}
pub fn archive(c: &Connection) -> Result<Archive> {
    let mut s = c.prepare("SELECT data FROM planner")?;
    let items = s
        .query_map([], |r| r.get::<_, String>(0))?
        .map(|r| Ok(serde_json::from_str(&r?)?))
        .collect::<Result<_>>()?;
    Ok(Archive {
        items,
        lists: lists(c)?,
    })
}
pub fn restore(c: &Connection, a: Archive) -> Result<usize> {
    let mut n = 0;
    for name in a.lists {
        if !valid_list(&name) {
            return Err("Invalid list".into());
        }
        n += c.execute("INSERT OR IGNORE INTO task_lists VALUES(?)", [name])?;
    }
    for mut item in a.items {
        item.validate()?;
        n += item.insert(c, now(), true)?;
    }
    Ok(n)
}
pub fn earliest(c: &Connection) -> Result<Option<i64>> {
    Ok(c.query_row(
        "SELECT alarm FROM planner WHERE alarm IS NOT NULL ORDER BY alarm LIMIT 1",
        [],
        |r| r.get(0),
    )
    .optional()?)
}
