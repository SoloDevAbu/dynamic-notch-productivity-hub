use super::utilities::{Focus, Runtime};
use super::*;
use std::sync::mpsc::Receiver;
use std::time::Duration;

// Sleep-inclusive monotonic time. Wall time is only needed at process restart and for history.
#[cfg(windows)]
fn ticks() -> i64 {
    unsafe { windows::Win32::System::SystemInformation::GetTickCount64() as i64 }
}
#[cfg(target_os = "macos")]
fn ticks() -> i64 {
    let mut t = libc::timespec {
        tv_sec: 0,
        tv_nsec: 0,
    };
    // Darwin CLOCK_MONOTONIC includes system sleep (unlike CLOCK_UPTIME_RAW).
    unsafe {
        libc::clock_gettime(libc::CLOCK_MONOTONIC, &mut t);
    }
    t.tv_sec * 1000 + t.tv_nsec / 1_000_000
}
#[cfg(not(any(windows, target_os = "macos")))]
fn ticks() -> i64 {
    use std::{sync::OnceLock, time::Instant};
    static START: OnceLock<Instant> = OnceLock::new();
    START.get_or_init(Instant::now).elapsed().as_millis() as i64
}
#[derive(Clone, Copy, PartialEq, Serialize, Deserialize, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Pomodoro,
    Countdown,
    Stopwatch,
}
#[derive(Clone, Copy, PartialEq, Serialize, Deserialize, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Phase {
    Focus,
    Short,
    Long,
}
#[derive(Clone, Copy, PartialEq, Serialize, Deserialize, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    Idle,
    Running,
    Paused,
    Finished,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Timer {
    pub mode: Mode,
    pub phase: Phase,
    pub status: Status,
    pub round: u32,
    pub duration: i64,
    pub elapsed: i64,
    pub laps: Vec<i64>,
    pub saved: i64,
    #[serde(skip)]
    anchor: i64,
}
#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum Action {
    Start,
    Pause,
    Resume,
    Toggle,
    Cancel,
    Reset,
    Lap,
    Select,
    Skip,
}
impl Timer {
    pub fn new(mode: Mode, seconds: i64, p: &Focus) -> Self {
        Self {
            mode,
            phase: Phase::Focus,
            status: Status::Idle,
            round: 1,
            duration: match mode {
                Mode::Pomodoro => p.minutes * 60000,
                Mode::Countdown => seconds * 1000,
                Mode::Stopwatch => 0,
            },
            elapsed: 0,
            laps: vec![],
            anchor: 0,
            saved: now(),
        }
    }
    pub fn restore(d: &Db, p: &Focus, wall: i64, tick: i64) -> Result<Self> {
        use rusqlite::OptionalExtension;
        let json: Option<String> = d
            .sql
            .query_row("SELECT state FROM active_timer", [], |r| r.get(0))
            .optional()?;
        let Some(raw) = json else {
            return Ok(Self::new(Mode::Pomodoro, 0, p));
        };
        let mut t: Self = serde_json::from_str(&raw)?;
        if t.elapsed < 0
            || t.duration < 0
            || t.duration > 86400000
            || (t.duration == 0 && t.mode != Mode::Stopwatch)
            || t.round > 20
            || t.laps.len() > 200
        {
            return Err("Invalid timer".into());
        }
        if t.status == Status::Running {
            t.elapsed = t
                .elapsed
                .saturating_add(wall.saturating_sub(t.saved).max(0))
        }
        t.anchor = tick;
        Ok(t)
    }
    fn persist(&self, d: &mut Db, sessions: &[(i64, i64)]) -> Result<()> {
        let tx = d.sql.transaction()?;
        for (end, duration) in sessions {
            tx.execute(
                "INSERT OR IGNORE INTO focus_history VALUES(?1,?2)",
                params![end, duration],
            )?;
        }
        tx.execute(
            "INSERT OR REPLACE INTO active_timer VALUES(1,?1)",
            [serde_json::to_string(self)?],
        )?;
        tx.commit()?;
        Ok(())
    }
    fn transition(&mut self, p: &Focus) {
        if self.mode != Mode::Pomodoro {
            self.status = Status::Finished;
            self.elapsed = self.duration;
            return;
        }
        let auto = if self.phase == Phase::Focus {
            if self.round >= p.rounds {
                self.phase = Phase::Long;
                self.duration = p.long * 60000
            } else {
                self.phase = Phase::Short;
                self.duration = p.short * 60000
            }
            p.auto_break
        } else {
            self.round = if self.phase == Phase::Long {
                1
            } else {
                self.round + 1
            };
            self.phase = Phase::Focus;
            self.duration = p.minutes * 60000;
            p.auto_focus
        };
        self.status = if auto { Status::Running } else { Status::Idle };
        if !auto {
            self.elapsed = 0
        }
    }
    fn advance(
        &mut self,
        p: &Focus,
        wall: i64,
        tick: i64,
    ) -> (Option<&'static str>, Vec<(i64, i64)>) {
        if self.status != Status::Running {
            return (None, vec![]);
        }
        self.elapsed = self.elapsed.saturating_add((tick - self.anchor).max(0));
        self.anchor = tick;
        self.saved = wall;
        let mut sessions = vec![];
        let mut message = None;
        // Carry overshoot into auto-started phases. Stop after one unattended cycle.
        let mut remaining = p.rounds * 2;
        while self.duration > 0 && self.elapsed >= self.duration && self.status == Status::Running {
            self.elapsed -= self.duration;
            message = Some(if self.mode == Mode::Countdown {
                "Countdown finished"
            } else if self.phase == Phase::Focus {
                sessions.push((wall.saturating_sub(self.elapsed), self.duration));
                "Focus complete"
            } else {
                "Break complete"
            });
            self.transition(p);
            remaining -= 1;
            if remaining == 0 && self.status == Status::Running {
                self.status = Status::Idle;
                self.elapsed = 0
            }
        }
        (message, sessions)
    }
    fn apply(
        &mut self,
        p: &Focus,
        action: Action,
        mode: Option<Mode>,
        seconds: Option<i64>,
        tick: i64,
    ) -> Result<()> {
        let action = if matches!(action, Action::Toggle) {
            if self.status == Status::Running {
                Action::Pause
            } else {
                Action::Start
            }
        } else {
            action
        };
        match action {
            Action::Select => {
                let seconds = seconds.unwrap_or(300);
                if !(1..=86400).contains(&seconds)
                    || matches!(self.status, Status::Running | Status::Paused)
                {
                    return Err("Cancel active timer first".into());
                }
                *self = Self::new(mode.ok_or("Missing mode")?, seconds, p);
            }
            Action::Start | Action::Resume => {
                if self.status == Status::Finished {
                    self.elapsed = 0
                }
                if self.status == Status::Idle && self.mode == Mode::Pomodoro {
                    self.duration = match self.phase {
                        Phase::Focus => p.minutes,
                        Phase::Short => p.short,
                        Phase::Long => p.long,
                    } * 60000
                }
                self.status = Status::Running;
                self.anchor = tick;
            }
            Action::Pause if self.status == Status::Running => self.status = Status::Paused,
            Action::Lap
                if self.mode == Mode::Stopwatch
                    && self.status == Status::Running
                    && self.laps.len() < 200 =>
            {
                self.laps.push(self.elapsed)
            }
            Action::Skip if self.mode == Mode::Pomodoro => {
                self.elapsed = 0;
                self.transition(p);
                self.anchor = tick;
            }
            Action::Cancel | Action::Reset => {
                let secs = if matches!(action, Action::Cancel) {
                    300
                } else {
                    self.duration / 1000
                };
                *self = Self::new(self.mode, secs, p);
            }
            _ => return Err("Invalid timer state".into()),
        }
        Ok(())
    }
}
pub fn stats(d: &Db) -> Result<Value> {
    let (day,week,count):(i64,i64,i64)=d.sql.query_row(
 "SELECT coalesce(sum(CASE WHEN date(finished/1000,'unixepoch','localtime')=date('now','localtime') THEN duration ELSE 0 END),0),
 coalesce(sum(duration),0),count(*) FROM focus_history WHERE finished>=unixepoch('now','localtime','-6 days','start of day','utc')*1000",
 [],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?)))?;
    Ok(json!({"day":day,"week":week,"count":count}))
}
pub fn restore(d: &Db, p: &Focus) -> Result<Timer> {
    Timer::restore(d, p, now(), ticks())
}
pub fn update(
    app: &AppHandle,
    command: Option<(Action, Option<Mode>, Option<i64>)>,
) -> Result<Value> {
    let rt = app.state::<Runtime>();
    let p = rt.options.lock().unwrap().focus.clone();
    let mut state = rt.timer.lock().unwrap();
    let mut next = state.clone();
    let wall = now();
    let tick = ticks();
    let (message, sessions) = next.advance(&p, wall, tick);
    if let Some((action, mode, seconds)) = command {
        next.apply(&p, action, mode, seconds, tick)?;
        next.saved = wall;
    }
    if command.is_some() || message.is_some() {
        next.persist(db(app)?.store()?, &sessions)?;
    }
    *state = next;
    if command.is_none()
        && message.is_none()
        && !rt.timer_visible.load(std::sync::atomic::Ordering::Relaxed)
    {
        return Ok(Value::Null);
    }
    let data = serde_json::to_value(&*state)?;
    let _ = app.emit_to("main", "timer-state", &data);
    drop(state);
    if command.is_some() {
        let _ = rt.wake.try_send(());
    }
    if let Some(title) = message {
        utilities::alert(app, "timer-complete", title, 5, p.notifications, p.sound);
    }
    Ok(data)
}
// Visible displays change on whole seconds. Hidden countdowns still have deadlines.
// Bound wake-after-sleep latency on platforms whose timeout excludes suspend.
fn delay(t: &Timer, visible: bool) -> Option<Duration> {
    if t.status != Status::Running {
        return None;
    }
    let ms = if visible {
        1000 - t.elapsed % 1000
    } else if t.mode == Mode::Stopwatch {
        return None;
    } else {
        (t.duration - t.elapsed).clamp(1, 15000)
    };
    Some(Duration::from_millis(ms as u64))
}
pub fn worker(app: AppHandle, rx: Receiver<()>) {
    let rt = app.state::<Runtime>();
    loop {
        let running = rt.timer.lock().unwrap().status == Status::Running;
        let failed = running && update(&app, None).is_err();
        if failed {
            let _ = app.emit("hub-warning", "Could not save timer");
        }
        let wait = if failed {
            Some(Duration::from_secs(5))
        } else {
            delay(
                &rt.timer.lock().unwrap(),
                rt.timer_visible.load(std::sync::atomic::Ordering::Relaxed),
            )
        };
        match wait {
            None => {
                if rx.recv().is_err() {
                    break;
                }
            }
            Some(time) => {
                if matches!(
                    rx.recv_timeout(time),
                    Err(std::sync::mpsc::RecvTimeoutError::Disconnected)
                ) {
                    break;
                }
            }
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn hidden_deadlines_and_day_long_stopwatch() -> Result<()> {
        let prefs = utilities::Options::default().focus;
        let mut timer = Timer::new(Mode::Stopwatch, 0, &prefs);
        timer.apply(&prefs, Action::Start, None, None, 0)?;
        assert_eq!(delay(&timer, false), None);
        for n in 1..=86400 {
            timer.advance(&prefs, n * 1000 + 10, n * 1000 + 10);
        }
        assert_eq!(timer.elapsed, 86400010);
        assert_eq!(delay(&timer, true), Some(Duration::from_millis(990)));
        timer.mode = Mode::Countdown;
        timer.duration = timer.elapsed + 2300;
        assert_eq!(delay(&timer, false), Some(Duration::from_millis(2300)));
        Ok(())
    }
    #[test]
    fn pomodoro_sleep_overshoot_and_history() -> Result<()> {
        let mut p = utilities::Options::default().focus;
        p.auto_break = true;
        p.auto_focus = true;
        p.rounds = 2;
        let mut t = Timer::new(Mode::Pomodoro, 0, &p);
        t.apply(&p, Action::Start, None, None, 0)?;
        let wall = now();
        let (msg, sessions) = t.advance(&p, wall, 55 * 60000 + 3000);
        assert_eq!(msg, Some("Focus complete"));
        assert_eq!(t.phase, Phase::Long);
        assert_eq!(t.elapsed, 3000);
        let tmp = tempfile::tempdir()?;
        let mut d = Db::open(tmp.path().into())?;
        t.persist(&mut d, &sessions)?;
        t.persist(&mut d, &sessions)?;
        assert_eq!(stats(&d)?["count"], 2);
        p.auto_focus = false;
        t.advance(&p, wall + 900000, 70 * 60000 + 3000);
        assert_eq!(t.status, Status::Idle);
        assert_eq!(t.round, 1);
        Ok(())
    }
    #[test]
    fn countdown_restart_pause_and_reset() -> Result<()> {
        let p = utilities::Options::default().focus;
        let mut t = Timer::new(Mode::Countdown, 120, &p);
        t.apply(&p, Action::Start, None, None, 1)?;
        t.advance(&p, 50000, 3001);
        t.apply(&p, Action::Pause, None, None, 3001)?;
        let tmp = tempfile::tempdir()?;
        let mut d = Db::open(tmp.path().into())?;
        t.persist(&mut d, &[])?;
        let mut t = Timer::restore(&d, &p, 90000, 2)?;
        assert_eq!(t.elapsed, 3000);
        t.apply(&p, Action::Resume, None, None, 2)?;
        t.advance(&p, 91000, 1002);
        t.persist(&mut d, &[])?;
        let mut t = Timer::restore(&d, &p, 190000, 0)?;
        assert_eq!(t.elapsed, 103000);
        assert_eq!(t.advance(&p, 207000, 17000).0, Some("Countdown finished"));
        assert_eq!(t.status, Status::Finished);
        assert!(t.advance(&p, 209000, 19000).0.is_none());
        t.apply(&p, Action::Reset, None, None, 19000)?;
        assert_eq!(t.elapsed, 0);
        assert_eq!(t.duration, 120000);
        Ok(())
    }
    #[test]
    fn stopwatch_laps_and_wall_clock_adjustment() -> Result<()> {
        let p = utilities::Options::default().focus;
        let mut t = Timer::new(Mode::Stopwatch, 0, &p);
        t.apply(&p, Action::Toggle, None, None, 0)?;
        t.advance(&p, 100000, 2123);
        t.apply(&p, Action::Lap, None, None, 2123)?;
        t.advance(&p, 1000, 4123);
        assert_eq!(t.elapsed, 4123);
        assert_eq!(t.laps, vec![2123]);
        t.apply(&p, Action::Pause, None, None, 4123)?;
        t.advance(&p, 500000, 50123);
        assert_eq!(t.elapsed, 4123);
        t.apply(&p, Action::Reset, None, None, 50123)?;
        assert!(t.laps.is_empty());
        Ok(())
    }
}
