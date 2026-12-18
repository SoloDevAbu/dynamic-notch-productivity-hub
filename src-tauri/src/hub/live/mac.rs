use super::*;
use std::{
    io::Write,
    process::{Command as Script, Stdio},
    sync::mpsc::RecvTimeoutError,
};

// NSWorkspace runs locally without Automation consent. Avoid launching
// osascript when no supported, permitted player is present.
fn available(skip: &[String]) -> bool {
    objc2::rc::autoreleasepool(|_| {
        let apps = objc2_app_kit::NSWorkspace::sharedWorkspace().runningApplications();
        (0..apps.count()).any(|i| {
            let Some(bundle) = apps.objectAtIndex(i).bundleIdentifier() else {
                return false;
            };
            let player = match bundle.to_string().as_str() {
                "com.apple.Music" => "Music",
                "com.spotify.client" => "Spotify",
                "org.videolan.vlc" => "VLC",
                _ => return false,
            };
            !skip.iter().any(|name| name == player)
        })
    })
}

fn query(args: &[String], old: &Value) -> Option<Value> {
    let mut identities = json!({});
    for s in old["sessions"].as_array().into_iter().flatten() {
        identities[s["id"].as_str()?] = s["identity"].clone();
    }
    let mut child = Script::new("/usr/bin/osascript")
        .args(["-l", "JavaScript", "-"])
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    // Send opaque track IDs via stdin, never in process arguments.
    writeln!(
        child.stdin.take()?,
        "const previous = {identities};\n{}",
        include_str!("mac.js")
    )
    .ok()?;
    let output = child.wait_with_output().ok()?;
    let mut response: Value = serde_json::from_slice(&output.stdout).ok()?;
    for s in response["sessions"].as_array_mut()? {
        if s.get("title").is_none() {
            if let Some(last) = old["sessions"]
                .as_array()?
                .iter()
                .find(|r| r["id"] == s["id"] && r["identity"] == s["identity"])
            {
                for k in ["title", "artist", "album", "duration"] {
                    s[k] = last[k].clone();
                }
            }
        }
        if s["duration"].as_f64().unwrap_or_default() > 0.0 {
            s["controls"].as_array_mut()?.push(json!("seek"));
        }
    }
    if !response["denied"].as_array()?.is_empty() {
        response["message"] =
            json!("Player unavailable. Check Privacy & Security → Automation and retry.");
    }
    Some(response)
}
pub(super) fn player(
    app: &AppHandle,
    epoch: u64,
    rx: Receiver<Event>,
) -> std::result::Result<(), &'static str> {
    let mut previous = json!({"sessions":[]});
    let mut request = None;
    loop {
        if service(app).media_epoch != epoch {
            return Ok(());
        }
        let mut args = match request.take() {
            Some(Event::Control(id, action, n)) => vec![id, action, n.to_string()],
            None => vec![String::new(); 3],
        };
        args.extend(
            previous["denied"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|v| v.as_str().map(String::from)),
        );
        let next = if available(&args[3..]) {
            query(&args, &previous).ok_or("Automation unavailable. Check permissions and retry.")?
        } else {
            json!({"sessions":[],"denied":previous["denied"],"message":previous["message"],"failed":!args[0].is_empty()})
        };
        if next["failed"] == true {
            utilities::alert(
                app,
                "media-error",
                "Player declined control",
                4,
                false,
                false,
            );
        }
        let active = next["sessions"].as_array().is_some_and(|s| !s.is_empty());
        if next != previous {
            let mut rt = service(app);
            if rt.media_epoch != epoch {
                return Ok(());
            }
            previous = next;
            rt.sessions = previous.clone();
            rt.publish_media(app);
        }
        match rx.recv_timeout(Duration::from_secs(if active { 4 } else { 12 })) {
            Ok(event) => request = Some(event),
            Err(RecvTimeoutError::Disconnected) => return Ok(()),
            Err(RecvTimeoutError::Timeout) => {}
        }
    }
}
#[test]
fn scripting_bridge_with_no_allowed_players() {
    let args = ["", "", "", "Music", "Spotify", "VLC"].map(str::to_string);
    assert_eq!(query(&args, &json!({})).unwrap()["sessions"], json!([]));
}
