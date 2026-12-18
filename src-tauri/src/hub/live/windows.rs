//! WinRT callbacks only wake the owning MTA worker. Dropping its last sender
//! disconnects the receiver and revokes all registrations on that worker.
use super::*;
use ::windows::{
    core::Result as WinResult,
    Foundation::TypedEventHandler,
    Media::{
        Control::{
            GlobalSystemMediaTransportControlsSession as Session,
            GlobalSystemMediaTransportControlsSessionManager as Sessions,
            GlobalSystemMediaTransportControlsSessionMediaProperties as Metadata,
            GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
        },
        MediaPlaybackAutoRepeatMode,
    },
    Storage::Streams::DataReader,
    Win32::System::WinRT::{RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED},
};
use std::{
    sync::Arc,
    time::{SystemTime, UNIX_EPOCH},
};
#[derive(Default)]
struct Subscriptions(Vec<Box<dyn FnOnce()>>);
impl Drop for Subscriptions {
    fn drop(&mut self) {
        for remove in self.0.drain(..) {
            remove();
        }
    }
}
struct Apartment;
impl Drop for Apartment {
    fn drop(&mut self) {
        unsafe { RoUninitialize() }
    }
}
fn thumbnail(meta: &Metadata) -> WinResult<Vec<u8>> {
    let stream = meta.Thumbnail()?.OpenReadAsync()?.join()?;
    let len = stream.Size()?;
    if len == 0 || len > 4 * 1024 * 1024 {
        return Ok(vec![]);
    }
    let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?;
    let count = reader.LoadAsync(len as u32)?.join()?;
    let mut bytes = vec![0; count as usize];
    reader.ReadBytes(&mut bytes)?;
    Ok(bytes)
}
fn properties(app: &AppHandle, epoch: u64, s: &Session) -> Value {
    let Ok(meta) = s.TryGetMediaPropertiesAsync().and_then(|v| v.join()) else {
        return json!({});
    };
    let mut data = json!({"title":meta.Title().unwrap_or_default().to_string_lossy(),"artist":meta.Artist().unwrap_or_default().to_string_lossy(),"album":meta.AlbumTitle().unwrap_or_default().to_string_lossy()});
    if service(app).config.prefs["art"] == true {
        if let Ok(bytes) = thumbnail(&meta) {
            let key = blake3::hash(&bytes).to_hex().to_string();
            if service(app).art.iter().any(|e| e.0 == key) {
                data["art"] = json!(key);
            } else if let Some(picture) = artwork::decode(&bytes) {
                let mut rt = service(app);
                if rt.media_epoch == epoch {
                    data["art"] = json!(key);
                    artwork::insert(&mut rt.art, key, picture);
                }
            }
        }
    }
    data
}
fn playback(s: &Session, mut data: Value, id: &str, current: bool) -> Option<Value> {
    let info = s.GetPlaybackInfo().ok()?;
    let status = info.PlaybackStatus().ok()?;
    if status == Status::Closed {
        return None;
    }
    let playing = status == Status::Playing;
    let source = s.SourceAppUserModelId().ok()?.to_string_lossy();
    let rate = info.PlaybackRate().and_then(|v| v.Value()).unwrap_or(1.0);
    let mut controls = vec![];
    if packaged::identity(&source) {
        controls.push("open");
    }
    let shuffle = info.IsShuffleActive().and_then(|v| v.Value()).ok();
    let repeat = info
        .AutoRepeatMode()
        .and_then(|v| v.Value())
        .ok()
        .map(|v| v.0);
    if let Ok(c) = info.Controls() {
        let toggle = c.IsPlayPauseToggleEnabled().unwrap_or(false);
        for (key, enabled) in [
            (
                "play",
                c.IsPlayEnabled().unwrap_or(false) || (!playing && toggle),
            ),
            (
                "pause",
                c.IsPauseEnabled().unwrap_or(false) || (playing && toggle),
            ),
            ("previous", c.IsPreviousEnabled().unwrap_or(false)),
            ("next", c.IsNextEnabled().unwrap_or(false)),
            (
                "shuffle",
                shuffle.is_some() && c.IsShuffleEnabled().unwrap_or(false),
            ),
            (
                "repeat",
                repeat.is_some() && c.IsRepeatEnabled().unwrap_or(false),
            ),
        ] {
            if enabled {
                controls.push(key);
            }
        }
        if let Ok(time) = s.GetTimelineProperties() {
            let start = time.StartTime().unwrap_or_default().Duration;
            let duration = (time
                .EndTime()
                .unwrap_or_default()
                .Duration
                .saturating_sub(start))
                / 10000;
            let mut position = time
                .Position()
                .unwrap_or_default()
                .Duration
                .saturating_sub(start)
                / 10000;
            if playing {
                let stamp = time.LastUpdatedTime().unwrap_or_default().UniversalTime / 10000
                    - 11644473600000;
                let now = SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .ok()?
                    .as_millis() as i64;
                if stamp > 0 && stamp <= now {
                    position = position.saturating_add(((now - stamp) as f64 * rate) as i64);
                }
            }
            if duration > 0 {
                data["duration"] = json!(duration);
                if c.IsPlaybackPositionEnabled().unwrap_or(false) {
                    controls.push("seek");
                }
            }
            data["position"] = json!(position.max(0));
        }
    }
    data.as_object_mut()?.extend(json!({"id":id,"source":source,"current":current,"playing":playing,"status":if status==Status::Stopped{"stopped"}else if playing{"playing"}else{"paused"},"rate":rate,"controls":controls,"shuffle":shuffle,"repeat":repeat}).as_object()?.clone());
    Some(data)
}
fn execute(s: &Session, key: &str, n: u64) -> WinResult<bool> {
    let c = s.GetPlaybackInfo()?.Controls()?;
    match key {
        "open" => {
            return Ok(packaged::activate(&s.SourceAppUserModelId()?.to_string_lossy()).is_ok())
        }
        "play" if c.IsPlayEnabled()? => s.TryPlayAsync()?,
        "pause" if c.IsPauseEnabled()? => s.TryPauseAsync()?,
        "play" | "pause"
            if c.IsPlayPauseToggleEnabled()?
                && (key == "pause")
                    == (s.GetPlaybackInfo()?.PlaybackStatus()? == Status::Playing) =>
        {
            s.TryTogglePlayPauseAsync()?
        }
        "next" => s.TrySkipNextAsync()?,
        "previous" => s.TrySkipPreviousAsync()?,
        "shuffle" => s.TryChangeShuffleActiveAsync(n == 1)?,
        "repeat" => s.TryChangeAutoRepeatModeAsync(MediaPlaybackAutoRepeatMode(n as i32))?,
        "seek" => {
            let time = s.GetTimelineProperties()?;
            let target = time.StartTime()?.Duration.saturating_add(n as i64 * 10000);
            if target > time.EndTime()?.Duration {
                return Ok(false);
            }
            s.TryChangePlaybackPositionAsync(target)?
        }
        _ => return Ok(false),
    }
    .join()
}
pub(super) fn player(
    app: &AppHandle,
    epoch: u64,
    rx: Receiver<Event>,
) -> std::result::Result<(), &'static str> {
    unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.map_err(|_| "Windows media unavailable")?;
    let _apartment = Apartment;
    let manager = Sessions::RequestAsync()
        .and_then(|v| v.join())
        .map_err(|_| "Windows denied media session access")?;
    let wake = {
        let rt = service(app);
        if rt.media_epoch != epoch {
            return Ok(());
        }
        Arc::downgrade(rt.media.as_ref().unwrap())
    };
    macro_rules! listen {
        ($bag:expr,$owner:expr,$on:ident,$off:ident,$metadata:expr) => {{
            let signal = wake.clone();
            let owner = $owner.clone();
            let token = owner
                .$on(&TypedEventHandler::new(move |_, _| {
                    if let Some(tx) = signal.upgrade() {
                        let _ = tx.try_send(Event::Changed($metadata));
                    }
                    Ok(())
                }))
                .map_err(|_| "Media subscription unavailable")?;
            $bag.0.push(Box::new(move || {
                let _ = owner.$off(token);
            }));
        }};
    }
    let mut global = Subscriptions::default();
    listen!(
        global,
        manager,
        SessionsChanged,
        RemoveSessionsChanged,
        true
    );
    listen!(
        global,
        manager,
        CurrentSessionChanged,
        RemoveCurrentSessionChanged,
        false
    );
    let mut listeners = Subscriptions::default();
    let mut entries: Vec<(Session, String, Value)> = vec![];
    let mut metadata = true;
    loop {
        if wake.upgrade().is_none() {
            break;
        }
        let current = manager.GetCurrentSession().ok();
        let list = manager
            .GetSessions()
            .map_err(|_| "Session list unavailable")?;
        let sessions: Vec<_> = (0..list.Size().unwrap_or_default().min(8))
            .filter_map(|i| list.GetAt(i).ok())
            .collect();
        if !entries.iter().map(|e| &e.0).eq(&sessions) {
            listeners = Subscriptions::default();
            let mut next = vec![];
            for s in sessions {
                listen!(
                    listeners,
                    s,
                    MediaPropertiesChanged,
                    RemoveMediaPropertiesChanged,
                    true
                );
                listen!(
                    listeners,
                    s,
                    PlaybackInfoChanged,
                    RemovePlaybackInfoChanged,
                    false
                );
                listen!(
                    listeners,
                    s,
                    TimelinePropertiesChanged,
                    RemoveTimelinePropertiesChanged,
                    false
                );
                let key = entries
                    .iter()
                    .find(|e| e.0 == s)
                    .map_or_else(id, |e| e.1.clone());
                next.push((s, key, json!({})));
            }
            entries = next;
            metadata = true;
        }
        let mut rows = vec![];
        for (s, key, data) in &mut entries {
            if metadata {
                *data = properties(app, epoch, s);
            }
            if let Some(item) = playback(s, data.clone(), key, current.as_ref() == Some(s)) {
                rows.push(item);
            }
        }
        let next = json!({"sessions":rows});
        {
            let mut rt = service(app);
            if rt.media_epoch != epoch {
                break;
            }
            if rt.sessions != next {
                rt.sessions = next;
                rt.publish_media(app);
            }
        }
        metadata = false;
        let Ok(mut event) = rx.recv() else { break };
        loop {
            match event {
                Event::Changed(dirty) => metadata |= dirty,
                Event::Control(key, action, n) => {
                    if !entries
                        .iter()
                        .any(|(s, k, _)| k == &key && execute(s, &action, n).unwrap_or(false))
                    {
                        utilities::alert(
                            app,
                            "media-error",
                            "Player declined control",
                            4,
                            false,
                            false,
                        );
                    }
                }
            }
            match rx.try_recv() {
                Ok(e) => event = e,
                Err(_) => break,
            }
        }
    }
    drop(listeners);
    Ok(())
}
#[test]
fn system_session_broker() {
    unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.unwrap();
    let _apartment = Apartment;
    let manager = Sessions::RequestAsync().unwrap().join().unwrap();
    manager.GetSessions().unwrap().Size().unwrap();
}
