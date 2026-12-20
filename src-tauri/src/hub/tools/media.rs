//! Optional, separately installed media kit. No PATH lookup or command text from IPC.
use super::*;
use std::{
    io::{BufRead, BufReader, Read},
    process::{Command as Process, Stdio},
    sync::atomic::AtomicU64,
    thread,
};

#[derive(Clone, Deserialize, Default)]
#[serde(default, deny_unknown_fields)]
pub struct Media {
    pub format: String,
    pub start: u32,
    pub seconds: u32,
    pub height: u32,
    pub fps: u32,
    pub rotate: u16,
    pub muted: bool,
    pub hardware: bool,
    #[serde(rename = "lowPower")]
    pub low_power: bool,
    pub quality: u8,
    pub rate: u32,
    pub channels: u8,
    pub gain: i8,
    pub normalize: bool,
    pub fade_in: u16,
    pub fade_out: u16,
}
impl Media {
    pub fn validate(&self, op: Op) -> Result<()> {
        if matches!(op, Op::Audio | Op::JoinAudio | Op::Soundtrack)
            && (!matches!(self.format.as_str(), "m4a" | "flac" | "wav" | "aac")
                || !matches!(self.rate, 0 | 16000 | 22050 | 44100 | 48000 | 96000)
                || self.channels > 2
                || !(-30..=12).contains(&self.gain)
                || self.fade_in > 600
                || self.fade_out > 600)
        {
            return Err("Check audio options".into());
        }
        if self.start > 86400
            || self.seconds > 86400
            || self.quality > 2
            || !matches!(self.height, 0 | 360 | 480 | 720 | 1080 | 2160)
            || !matches!(self.fps, 0 | 10 | 15 | 24 | 25 | 30 | 50 | 60)
            || !matches!(self.rotate, 0 | 90 | 180 | 270)
            || op == Op::Video
                && !matches!(self.format.as_str(), "mp4" | "mov" | "mkv" | "avi" | "gif")
        {
            return Err("Check video options".into());
        }
        Ok(())
    }
}
pub(super) fn program(name: &str) -> Result<Process> {
    #[cfg(test)]
    let root = PathBuf::from(std::env::var_os("NOTCH_TEST_MEDIA").ok_or("No test kit")?);
    #[cfg(not(test))]
    let root = if cfg!(windows) {
        PathBuf::from(r"C:\Program Files\Dynamic Notch Media\bin")
    } else if cfg!(target_os = "macos") {
        PathBuf::from("/Library/Application Support/Dynamic Notch Media/bin")
    } else {
        PathBuf::from("/opt/dynamic-notch-media/bin")
    };
    let path = root.join(format!("{name}{}", std::env::consts::EXE_SUFFIX));
    if !path.is_absolute() || !path.is_file() || path.is_symlink() {
        return Err("Install the offline media kit · see user guide".into());
    }
    let mut cmd = Process::new(path);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd.stdin(Stdio::null())
        .stderr(Stdio::null())
        .stdout(Stdio::piped())
        .env_remove("FFREPORT")
        .args(["-v", "error", "-max_alloc", "268435456"]);
    Ok(cmd)
}
fn input(cmd: &mut Process, path: &Path, threads: &str) -> Result<()> {
    local(path)?;
    if !path.is_file() || !matches!(kind(path).as_str(), "video" | "audio") {
        return Err("Select local media files".into());
    }
    cmd.args([
        "-protocol_whitelist",
        "file",
        "-format_whitelist",
        "mov,matroska,avi,mp3,wav,flac,aac,ogg",
        "-threads",
        threads,
        "-i",
    ])
    .arg(path);
    Ok(())
}
// Drain stdout concurrently. Retain only probe fields or the most recent timestamp.
#[cfg(test)]
pub(super) static PEAK: AtomicU64 = AtomicU64::new(0);
#[cfg(test)]
pub(super) static CPU: AtomicU64 = AtomicU64::new(0);
fn invoke(
    cmd: &mut Process,
    cancel: &AtomicBool,
    reporting: Option<(&Progress<'_>, u64)>,
) -> Result<Vec<u8>> {
    let mut child = cmd.spawn()?;
    let stdout = child.stdout.take().ok_or("No pipe")?;
    let stamp = Arc::new(AtomicU64::new(0));
    let time = stamp.clone();
    let probe = reporting.is_none();
    let reader = thread::spawn(move || -> std::io::Result<Vec<u8>> {
        let mut buf = Vec::new();
        if probe {
            stdout.take(65537).read_to_end(&mut buf)?;
        } else {
            for line in BufReader::new(stdout).lines() {
                if let Some(n) = line?
                    .strip_prefix("out_time_us=")
                    .and_then(|s| s.parse().ok())
                {
                    time.store(n, Ordering::Relaxed);
                }
            }
        }
        Ok(buf)
    });
    let start = Instant::now();
    let result = (|| -> Result<()> {
        loop {
            if cancel.load(Ordering::Relaxed) {
                return Err("Cancelled".into());
            }
            if start.elapsed().as_secs() > if probe { 15 } else { 86400 } {
                return Err("Media timeout".into());
            }
            if let Some(status) = child.try_wait()? {
                if !status.success() {
                    return Err("Unsupported or damaged media, stream or encoder".into());
                }
                return Ok(());
            }
            #[cfg(test)]
            if reporting.is_some() {
                if let Ok((rss, ms)) = super::tests::usage(child.id()) {
                    PEAK.fetch_max(rss, Ordering::Relaxed);
                    CPU.fetch_max(ms, Ordering::Relaxed);
                }
            }
            if let Some((p, total)) = reporting {
                p.update(stamp.load(Ordering::Relaxed), total)?;
            }
            thread::sleep(Duration::from_millis(40));
        }
    })();
    if result.is_err() {
        let _ = child.kill();
        let _ = child.wait();
    }
    let data = reader.join().map_err(|_| "Media pipe failed")?;
    result?;
    Ok(data?)
}
pub fn probe(path: &Path, cancel: &AtomicBool) -> Result<Value> {
    let mut cmd = program("ffprobe")?;
    cmd.args(["-of","json","-show_entries","format=duration,bit_rate:stream=codec_type,codec_name,width,height,avg_frame_rate,sample_rate,channels"]);
    input(&mut cmd, path, "1")?;
    let raw = invoke(&mut cmd, cancel, None)?;
    let info: Value = serde_json::from_slice(&raw)?;
    let streams = info["streams"].as_array().ok_or("Missing media streams")?;
    if streams.is_empty()
        || streams.len() > 32
        || streams.iter().any(|s| {
            ["width", "height"]
                .iter()
                .any(|k| s[*k].as_u64().unwrap_or(0) > 8192)
        })
    {
        return Err("Unsupported media dimensions or streams".into());
    }
    Ok(info)
}
pub fn render<'a>(
    files: &[Source],
    plan: &'a Plan,
    out: &Path,
    p: &Progress<'_>,
) -> Result<&'a str> {
    let m = &plan.media;
    let threads = if m.low_power { "1" } else { "2" };
    let mut cmd = program("ffmpeg")?;
    cmd.args([
        "-nostdin",
        "-hide_banner",
        "-xerror",
        "-y",
        "-progress",
        "pipe:1",
        "-filter_threads",
        threads,
        "-filter_complex_threads",
        threads,
    ]);
    if plan.op == Op::JoinAudio && !(2..=16).contains(&files.len()) {
        return Err("Merge 2–16 clips".into());
    }
    let mut duration = 0.;
    for f in files {
        p.check()?;
        let info = probe(&f.path, p.cancel)?;
        let seconds = info["format"]["duration"]
            .as_str()
            .and_then(|s| s.parse::<f64>().ok())
            .filter(|s| s.is_finite() && *s > 0.)
            .ok_or("Missing duration")?;
        if seconds <= m.start as f64 {
            return Err("Trim start outside clip".into());
        }
        duration += seconds - m.start as f64;
        cmd.arg("-ss").arg(m.start.to_string());
        input(&mut cmd, &f.path, threads)?;
    }
    cmd.args([
        "-map_metadata",
        "-1",
        "-map_chapters",
        "-1",
        "-sn",
        "-dn",
        "-threads",
        threads,
    ]);
    if m.seconds > 0 {
        cmd.arg("-t").arg(m.seconds.to_string());
        duration = duration.min(m.seconds as f64);
    }
    let ext = if matches!(plan.op, Op::Audio | Op::JoinAudio | Op::Soundtrack) {
        let mut fx = vec![];
        if files.len() > 1 {
            let inputs = (0..files.len())
                .map(|n| format!("[{n}:a:0]"))
                .collect::<String>();
            fx.push(format!("{inputs}concat=n={}:v=0:a=1", files.len()));
        }
        if m.normalize {
            fx.push("loudnorm=I=-16:TP=-1.5:LRA=11".to_owned())
        }
        fx.push(format!("volume={}dB", m.gain));
        if m.fade_in > 0 {
            fx.push(format!("afade=t=in:d={}", m.fade_in))
        }
        if m.fade_out > 0 {
            fx.push(format!(
                "afade=t=out:st={:.5}:d={}",
                (duration - f64::from(m.fade_out)).max(0.),
                m.fade_out
            ))
        }
        if files.len() > 1 {
            cmd.arg("-filter_complex")
                .arg(format!("{}[mix]", fx.join(",")))
                .args(["-map", "[mix]"]);
        } else {
            cmd.args(["-map", "0:a:0", "-af", &fx.join(",")]);
        }
        if m.channels > 0 {
            cmd.arg("-ac").arg(m.channels.to_string());
        }
        if m.rate > 0 {
            cmd.arg("-ar").arg(m.rate.to_string());
        } else if m.normalize {
            cmd.args(["-ar", "48000"]);
        }
        cmd.arg("-vn");
        match m.format.as_str() {
            "wav" => {
                cmd.args(["-c:a", "pcm_s16le"]);
            }
            "flac" => {
                cmd.args(["-c:a", "flac", "-compression_level", "5"]);
            }
            _ => {
                cmd.args([
                    "-c:a",
                    "aac",
                    "-b:a",
                    ["96k", "160k", "256k"][m.quality as usize],
                ]);
            }
        }
        m.format.as_str()
    } else {
        cmd.args(["-map", "0:v:0"]);
        let mut vf = Vec::new();
        match m.rotate {
            90 => vf.push("transpose=clock".to_owned()),
            180 => vf.push("hflip,vflip".to_owned()),
            270 => vf.push("transpose=cclock".to_owned()),
            _ => {}
        }
        if m.height != 0 {
            vf.push(format!("scale=-2:{}", m.height))
        }
        if m.fps != 0 {
            vf.push(format!("fps={}", m.fps))
        }
        let ext = if plan.op == Op::Frame {
            "bmp"
        } else {
            m.format.as_str()
        };
        match ext {
            "bmp" => {
                cmd.args(["-frames:v", "1", "-an", "-c:v", "bmp", "-update", "1"]);
            }
            "gif" => {
                cmd.args(["-an", "-c:v", "gif"]);
            }
            _ => {
                let codec = if !m.hardware {
                    "mpeg4"
                } else if cfg!(windows) {
                    "h264_mf"
                } else if cfg!(target_os = "macos") {
                    "h264_videotoolbox"
                } else {
                    return Err("Hardware encoding unavailable".into());
                };
                if vf.is_empty() || m.height == 0 {
                    vf.push("scale=trunc(iw/2)*2:trunc(ih/2)*2".into())
                }
                cmd.args([
                    "-pix_fmt",
                    if cfg!(windows) && m.hardware {
                        "nv12"
                    } else {
                        "yuv420p"
                    },
                    "-c:v",
                    codec,
                    "-b:v",
                    ["900k", "3000k", "8000k"][m.quality as usize],
                ]);
                if m.muted {
                    cmd.arg("-an");
                } else {
                    cmd.args(["-map", "0:a:0?", "-c:a", "aac", "-b:a", "128k"]);
                }
            }
        }
        if !vf.is_empty() {
            cmd.arg("-vf").arg(vf.join(","));
        }
        ext
    };
    let mux = match ext {
        "mkv" => "matroska",
        "bmp" => "image2",
        "m4a" => "ipod",
        "aac" => "adts",
        other => other,
    };
    cmd.args(["-protocol_whitelist", "file", "-f", mux])
        .arg(out);
    invoke(
        &mut cmd,
        p.cancel,
        Some((p, (duration * 1_000_000.) as u64)),
    )?;
    Ok(ext)
}
