use super::*;
use image::{Rgb, RgbImage};
use std::{
    fs::{self, File},
    io::Write,
};
use tempfile::tempdir;
fn plan(op: Op) -> Plan {
    Plan {
        op,
        media: Default::default(),
        options: Options::default(),
        every: 1,
        pages: String::new(),
        degrees: 90,
        selected: vec![],
        separate: false,
    }
}
fn work(paths: &[&Path], op: &Plan) -> Result<Product> {
    let sources = paths
        .iter()
        .map(|p| Source::new(p.to_path_buf()))
        .collect::<Result<Vec<_>>>()?;
    execute(
        &sources,
        None,
        op,
        &Progress {
            cancel: &AtomicBool::new(false),
            report: &|_, _| {},
        },
    )
}
fn photo(path: &Path, w: u32, h: u32) -> Result<()> {
    RgbImage::from_fn(w, h, |x, y| Rgb([x as u8, y as u8, ((x + y) / 4) as u8])).save(path)?;
    Ok(())
}
fn clean(root: &Path) -> Result<()> {
    for item in fs::read_dir(root)? {
        assert!(!item?.file_name().to_string_lossy().starts_with(".notch-"))
    }
    Ok(())
}
#[test]
fn static_formats_resize_compress_and_conflicts() -> Result<()> {
    let dir = tempdir()?;
    let src = dir.path().join("東京.png");
    photo(&src, 48, 24)?;
    let bytes = fs::read(&src)?;
    for fmt in ["png", "jpeg", "tiff", "gif", "bmp", "webp"] {
        let mut p = plan(Op::Convert);
        p.options.format = fmt.into();
        p.options.naming = "original".into();
        let output = work(&[&src], &p)?;
        assert_ne!(output.path, src);
        assert_eq!(kind(&output.path), "image");
        assert_eq!(image::image_dimensions(&output.path)?, (48, 24));
        let stripped = work(&[&output.path], &plan(Op::Strip))?;
        assert_eq!(pictures::inspect(&stripped.path)?["exif"], false);
        if matches!(fmt, "png" | "jpeg" | "webp") {
            p.op = Op::Compress;
            let compressed = work(&[&src], &p)?;
            assert_eq!(compressed.before, bytes.len() as u64);
            let rgb = image::open(compressed.path)?.to_rgb8();
            if fmt != "jpeg" {
                assert_eq!(rgb, image::open(&src)?.to_rgb8());
            }
        }
    }
    for (mode, expected) in [
        ("fit", (12, 6)),
        ("fill", (12, 12)),
        ("crop", (12, 12)),
        ("stretch", (12, 12)),
        ("percent", (24, 12)),
    ] {
        let mut p = plan(Op::Resize);
        p.options.width = 12;
        p.options.height = 12;
        p.options.resize = mode.into();
        assert_eq!(image::image_dimensions(work(&[&src], &p)?.path)?, expected);
    }
    assert_eq!(fs::read(src)?, bytes);
    clean(dir.path())
}
#[test]
fn metadata_orientation_and_transparency() -> Result<()> {
    use image::ImageEncoder;
    let d = tempdir()?;
    let f = d.path().join("alpha.png");
    let mut encoder = image::codecs::png::PngEncoder::new(File::create(&f)?);
    encoder.set_exif_metadata(
        b"II*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0\x06\0\0\0\0\0\0\0".to_vec(),
    )?;
    encoder.write_image(&[0; 32], 4, 2, image::ExtendedColorType::Rgba8)?;
    assert_eq!(pictures::inspect(&f)?["orientation"], 6);
    let out = work(&[&f], &plan(Op::Strip))?.path;
    assert_eq!(image::image_dimensions(&out)?, (2, 4));
    assert_eq!(pictures::inspect(&out)?["exif"], false);
    let mut op = plan(Op::Convert);
    op.options.format = "jpeg".into();
    assert!(work(&[&f], &op).is_err());
    op.options.flatten = true;
    assert_eq!(
        image::open(work(&[&f], &op)?.path)?
            .to_rgb8()
            .get_pixel(0, 0)
            .0,
        [255; 3]
    );
    let gif = d.path().join("animated.gif");
    {
        let mut w = image::codecs::gif::GifEncoder::new(File::create(&gif)?);
        for _ in 0..2 {
            w.encode_frame(image::Frame::new(image::RgbaImage::new(4, 4)))?;
        }
    }
    assert!(work(&[&gif], &op).is_err());
    clean(d.path())
}
#[test]
fn archives_roundtrip_select_limits() -> Result<()> {
    let d = tempdir()?;
    let f = d.path().join("資料");
    fs::create_dir(&f)?;
    let a = f.join("a.txt");
    fs::write(&a, "Hello")?;
    fs::write(f.join("b.txt"), "B")?;
    let z = work(&[&f], &plan(Op::Zip))?;
    let list = inspect(&z.path, &Options::default(), 0)?;
    assert_eq!(list["count"], 3);
    assert_eq!(z.before, 6);
    let entry = list["list"]
        .as_array()
        .unwrap()
        .iter()
        .find(|i| i["name"] == "資料/a.txt")
        .unwrap();
    let mut p = plan(Op::Extract);
    p.selected.push(entry["index"].as_u64().unwrap() as usize);
    let unpacked = work(&[&z.path], &p)?;
    assert_eq!(fs::read(unpacked.path.join("資料/a.txt"))?, b"Hello");
    assert!(!unpacked.path.join("資料/b.txt").exists());
    p.options.entries = 2;
    assert!(work(&[&z.path], &p).is_err());
    let gz = work(&[&a], &plan(Op::Gzip))?;
    assert_eq!(
        fs::read(work(&[&gz.path], &plan(Op::Gunzip))?.path)?,
        b"Hello"
    );
    clean(d.path())
}
#[test]
fn unsafe_archives_and_corrupt_inputs() -> Result<()> {
    use zip::{write::SimpleFileOptions, CompressionMethod, ZipWriter};
    let d = tempdir()?;
    let z = d.path().join("bad.zip");
    for name in [
        "../escape",
        "/abs",
        "a/../../bad",
        "C:/folder",
        "bad\\file",
        "foo:bar",
        "nul.txt",
        "com1",
        "a/./b",
        "trailing.",
    ] {
        let mut w = ZipWriter::new(File::create(&z)?);
        w.start_file(
            name,
            SimpleFileOptions::default().compression_method(CompressionMethod::Stored),
        )?;
        w.write_all(b"bad")?;
        w.finish()?;
        assert!(work(&[&z], &plan(Op::Extract)).is_err(), "{name}");
    }
    let mut w = ZipWriter::new(File::create(&z)?);
    w.add_symlink("link", "../escape", SimpleFileOptions::default())?;
    w.finish()?;
    assert!(work(&[&z], &plan(Op::Extract)).is_err());
    let mut w = ZipWriter::new(File::create(&z)?);
    w.start_file(
        "large",
        SimpleFileOptions::default().compression_method(CompressionMethod::Deflated),
    )?;
    w.write_all(&vec![0; 4 << 20])?;
    w.finish()?;
    assert!(work(&[&z], &plan(Op::Extract)).is_err());
    fs::write(&z, b"corrupt")?;
    for op in [
        Op::Convert,
        Op::Extract,
        Op::Gunzip,
        Op::Split,
        Op::Optimize,
    ] {
        assert!(work(&[&z], &plan(op)).is_err())
    }
    clean(d.path())
}
#[test]
fn pdf_page_content_order_and_signatures() -> Result<()> {
    use lopdf::{dictionary, Document};
    let dir = tempdir()?;
    let a = dir.path().join("a.jpg");
    let b = dir.path().join("b.jpg");
    photo(&a, 16, 8)?;
    photo(&b, 28, 15)?;
    let one = work(&[&a, &b], &plan(Op::ImagePdf))?.path;
    let pages = |f: &Path| -> Result<Vec<f32>> {
        let d = Document::load(f)?;
        d.page_iter()
            .map(|id| Ok(d.get_dictionary(id)?.get(b"MediaBox")?.as_array()?[2].as_float()?))
            .collect()
    };
    let all = work(&[&one, &one], &plan(Op::Merge))?.path;
    assert_eq!(pages(&all)?, [16., 28., 16., 28.]);
    assert_eq!(pdf::inspect(&all)?["pages"], 4);
    for (op, s, expected) in [
        (Op::Remove, "2,4", vec![16., 16.]),
        (Op::Pages, "1-2", vec![16., 28.]),
        (Op::Reorder, "2,4,1,3", vec![28., 28., 16., 16.]),
    ] {
        let mut p = plan(op);
        p.pages = s.into();
        assert_eq!(pages(&work(&[&all], &p)?.path)?, expected);
    }
    let mut p = plan(Op::Rotate);
    p.pages = "2".into();
    let rotated = Document::load(work(&[&all], &p)?.path)?;
    assert_eq!(
        rotated
            .get_dictionary(rotated.get_pages()[&2])?
            .get(b"Rotate")?
            .as_i64()?,
        90
    );
    let mut split = plan(Op::Split);
    split.pages = "1,2-4".into();
    for (every, count) in [(1, 4), (2, 2), (0, 2)] {
        split.every = every;
        let out = work(&[&all], &split)?.path;
        assert_eq!(fs::read_dir(&out)?.count(), count);
        assert_eq!(
            pages(&out.join("Part 0001.pdf"))?.len(),
            if every == 2 { 2 } else { 1 }
        );
    }
    let mut d = Document::load(&one)?;
    d.add_object(dictionary! {"FT"=>"Sig","ByteRange"=>1});
    d.save(&one)?;
    assert!(pdf::inspect(&one).is_err());
    clean(dir.path())
}
#[test]
fn progress_cancel_cleanup_and_queue_limits() -> Result<()> {
    let d = tempdir()?;
    let f = d.path().join("source");
    fs::write(&f, vec![1; 256 * 1024])?;
    let input = Source::new(f.clone())?;
    let cancel = AtomicBool::new(false);
    let p = Progress {
        cancel: &cancel,
        report: &|n, total| {
            assert!(n <= total);
            cancel.store(true, Ordering::Relaxed)
        },
    };
    assert!(execute(std::slice::from_ref(&input), None, &plan(Op::Zip), &p).is_err());
    assert!(cancel.load(Ordering::Relaxed));
    assert_eq!(fs::read_dir(d.path())?.count(), 1);
    let mut b = Book::default();
    let job = || Work {
        id: id(),
        plan: plan(Op::Zip),
        inputs: vec![input.clone()],
        folder: None,
        cancel: Arc::default(),
    };
    for _ in 0..8 {
        b.enqueue(job())?;
    }
    assert!(b.enqueue(job()).is_err());
    assert!(b.take(1).is_some());
    assert!(b.take(1).is_none());
    assert!(b.take(2).is_some());
    assert!(b.take(2).is_none());
    clean(d.path())
}

fn sample() -> Result<(u64, u64)> {
    usage(std::process::id())
}
pub(super) fn usage(pid: u32) -> Result<(u64, u64)> {
    use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};
    let pid = Pid::from_u32(pid);
    let mut system = System::new()?;
    system.refresh_processes_specifics(
        ProcessesToUpdate::Some(&[pid]),
        false,
        ProcessRefreshKind::nothing().with_memory().with_cpu(),
    );
    let process = system.process(pid).ok_or("Missing benchmark process")?;
    Ok((process.memory(), process.accumulated_cpu_time()))
}

#[test]
#[ignore = "Release benchmark using disposable fixtures"]
fn file_tools_performance() -> Result<()> {
    use std::{cell::Cell, sync::mpsc, thread};
    let report = Path::new(env!("CARGO_MANIFEST_DIR")).join("../reports/perf");
    fs::create_dir_all(&report)?;
    let extended = std::env::var("PERF_EXTENDED").as_deref() == Ok("true");
    let d = tempdir()?;
    let tiny = d.path().join("photo.png");
    photo(&tiny, 240, 160)?;
    let mut results = json!({"extended":extended});
    results["initialBytes"] = json!(sample()?.0);
    println!("BEGIN_TOOLS");
    for (name, w, h) in [("4K", 3840, 2160), ("8K", 7680, 4320)] {
        let file = d.path().join(format!("{name}.bmp"));
        photo(&file, w, h)?;
        let (send, stop) = mpsc::channel();
        let sampler = thread::spawn(move || -> Result<u64> {
            let mut peak = 0;
            loop {
                peak = peak.max(sample()?.0);
                if !matches!(
                    stop.recv_timeout(Duration::from_millis(50)),
                    Err(mpsc::RecvTimeoutError::Timeout)
                ) {
                    return Ok(peak);
                }
            }
        });
        let cpu = sample()?.1;
        for (op, fmt) in [
            (Op::Convert, "jpeg"),
            (Op::Resize, "webp"),
            (Op::Compress, "png"),
        ] {
            let mut p = plan(op);
            p.options.format = fmt.into();
            let start = Instant::now();
            let product = work(&[&file], &p)?;
            let ms = start.elapsed().as_secs_f64() * 1000.;
            results[name][format!("{op:?}")] =
                json!({"ms":ms,"before":product.before,"after":product.after});
            assert_eq!(
                image::image_dimensions(&product.path)?,
                if op == Op::Resize {
                    (1920, 1080)
                } else {
                    (w, h)
                }
            );
        }
        send.send(())?;
        results[name]["peakBytes"] = json!(sampler.join().unwrap()?);
        results[name]["cpuMs"] = json!(sample()?.1.saturating_sub(cpu));
    }
    for count in [100, 1000] {
        if count == 1000 && !extended {
            continue;
        }
        let p = plan(Op::Convert);
        let start = Instant::now();
        for i in 0..count {
            let f = d.path().join(format!("photo-{i}.png"));
            fs::copy(&tiny, &f)?;
            work(&[&f], &p)?;
        }
        results[format!("batch{count}Ms")] = json!(start.elapsed().as_millis());
    }
    let folder = d.path().join("tree");
    fs::create_dir(&folder)?;
    for i in 0..2000 {
        fs::write(folder.join(format!("{i}.txt")), b"hello")?;
    }
    let start = Instant::now();
    let z = work(&[&folder], &plan(Op::Zip))?;
    results["zip2000Ms"] = json!(start.elapsed().as_millis());
    let start = Instant::now();
    let out = work(&[&z.path], &plan(Op::Extract))?;
    results["extract2000Ms"] = json!(start.elapsed().as_millis());
    assert_eq!(out.after, 10000);
    let big = d.path().join("payload.bin");
    let size = if extended { 1 << 30 } else { 16 << 20 };
    File::create(&big)?.set_len(size)?;
    let mut store = plan(Op::Zip);
    store.options.level = 0;
    let start = Instant::now();
    let archive = work(&[&big], &store)?;
    results["streamBytes"] = json!(size);
    results["storeMs"] = json!(start.elapsed().as_millis());
    let start = Instant::now();
    let unpack = work(&[&archive.path], &plan(Op::Extract))?;
    results["unpackMs"] = json!(start.elapsed().as_millis());
    assert_eq!(unpack.after, size);
    let mut latency = vec![];
    for _ in 0..20 {
        let cancel = AtomicBool::new(false);
        let sent = Cell::new(None);
        let p = Progress {
            cancel: &cancel,
            report: &|_, _| {
                sent.set(Some(Instant::now()));
                cancel.store(true, Ordering::Relaxed)
            },
        };
        assert!(execute(&[Source::new(big.clone())?], None, &store, &p).is_err());
        latency.push(sent.get().unwrap().elapsed().as_micros());
        clean(d.path())?;
    }
    results["cancelUs"] = json!(latency);
    let doc = work(&[&tiny], &plan(Op::ImagePdf))?;
    let start = Instant::now();
    let pdf = work(&vec![doc.path.as_path(); 300], &plan(Op::Merge))?;
    results["merge300Ms"] = json!(start.elapsed().as_millis());
    assert_eq!(pdf::inspect(&pdf.path)?["pages"], 300);
    let mut p = plan(Op::Split);
    p.every = 10;
    let start = Instant::now();
    let split = work(&[&pdf.path], &p)?;
    results["split300Ms"] = json!(start.elapsed().as_millis());
    assert_eq!(fs::read_dir(split.path)?.count(), 30);
    let gz = work(&[&tiny], &plan(Op::Gzip))?;
    let png = work(&[&tiny], &plan(Op::Strip))?;
    for (file, name) in [
        (&z.path, "sample.zip"),
        (&gz.path, "sample.gz"),
        (&pdf.path, "sample.pdf"),
        (&png.path, "sample.png"),
    ] {
        fs::copy(file, report.join(name))?;
    }
    clean(d.path())?;
    thread::sleep(Duration::from_millis(300));
    results["recoveredBytes"] = json!(sample()?.0);
    fs::write(
        report.join("tools.json"),
        serde_json::to_vec_pretty(&results)?,
    )?;
    println!("::notice title=Tool costs::{results}");
    Ok(())
}

#[test]
fn storage_errors_and_invalid_requests() {
    for kind in [
        std::io::ErrorKind::PermissionDenied,
        std::io::ErrorKind::StorageFull,
        std::io::ErrorKind::ReadOnlyFilesystem,
    ] {
        assert!(failure(&std::io::Error::from(kind)).0)
    }
    assert!(!failure(&std::io::Error::from(std::io::ErrorKind::InvalidData)).0);
    let o = Options {
        entries: 0,
        ..Default::default()
    };
    assert!(o.validate().is_err());
    assert!(serde_json::from_value::<Command>(
        json!({"op":"inputs","path":"/private","folders":false})
    )
    .is_err());
}

#[cfg(target_os = "linux")]
#[test]
fn native_storage_failures_leave_original_intact() -> Result<()> {
    use std::os::unix::fs::PermissionsExt;
    let dir = tempdir()?;
    let src = dir.path().join("photo.png");
    photo(&src, 32, 16)?;
    let original = fs::read(&src)?;
    let dest = dir.path().join("locked");
    fs::create_dir(&dest)?;
    let p = Progress {
        cancel: &AtomicBool::new(false),
        report: &|_, _| {},
    };
    let op = plan(Op::Convert);
    // SAFETY: geteuid has no arguments or preconditions. Root bypasses mode bits.
    if unsafe { libc::geteuid() } != 0 {
        fs::set_permissions(&dest, fs::Permissions::from_mode(0o500))?;
        let result = execute(&[Source::new(src.clone())?], Some(&dest), &op, &p);
        fs::set_permissions(&dest, fs::Permissions::from_mode(0o700))?;
        assert!(failure(result.err().ok_or("Read-only write")?.as_ref()).0);
        assert_eq!(fs::read_dir(&dest)?.count(), 0);
    }
    let mut full = File::options().write(true).open("/dev/full")?;
    let err = pictures::write(&src, &mut full, &op, &p).unwrap_err();
    assert!(failure(err.as_ref()).0);
    assert_eq!(fs::read(&src)?, original);
    clean(dir.path())
}

#[test]
fn extract_corrupt_payload_and_cancelled_output_are_not_published() -> Result<()> {
    let dir = tempdir()?;
    let src = dir.path().join("test.txt");
    fs::write(&src, b"unchanged original")?;
    let mut store = plan(Op::Zip);
    store.options.level = 0;
    let archive = work(&[&src], &store)?.path;
    let mut bytes = fs::read(&archive)?;
    let offset = bytes.windows(9).position(|s| s == b"unchanged").unwrap();
    bytes[offset] ^= 1;
    fs::write(&archive, bytes)?;
    assert!(work(&[&archive], &plan(Op::Extract)).is_err());
    assert_eq!(fs::read_dir(dir.path())?.count(), 2);
    clean(dir.path())
}

#[test]
fn media_parameters_are_bounded() {
    let mut p = plan(Op::Video);
    for format in [
        "mp4;rm",
        "-filter",
        "../escape",
        "http://example.com",
        "m3u8",
    ] {
        p.media.format = format.into();
        assert!(p.validate().is_err());
    }
    p.media.format = "mp4".into();
    assert!(p.validate().is_ok());
    p.media.height = 9999;
    assert!(p.validate().is_err());
}

fn generate(dir: &Path, size: &str, seconds: u32) -> Result<PathBuf> {
    let path = dir.join(format!("test clip {size}.mp4"));
    let s = media::program("ffmpeg")?
        .args([
            "-f",
            "lavfi",
            "-i",
            &format!("testsrc2=size={size}:duration={seconds}"),
            "-f",
            "lavfi",
            "-i",
            &format!("sine=duration={seconds}"),
            "-threads",
            "2",
            "-c:v",
            "mpeg4",
            "-c:a",
            "aac",
        ])
        .arg(&path)
        .status()?;
    assert!(s.success());
    Ok(path)
}

#[test]
#[ignore = "requires the separate LGPL test kit"]
fn media_video() -> Result<()> {
    let tmp = tempdir()?;
    let path = generate(tmp.path(), "320x240", 3)?;
    let source = fs::read(&path)?;
    let flag = AtomicBool::new(false);
    for format in ["mp4", "avi", "mkv", "mov", "gif", "bmp", "m4a"] {
        let mut p = plan(match format {
            "bmp" => Op::Frame,
            "m4a" => Op::Soundtrack,
            _ => Op::Video,
        });
        p.media.format = format.into();
        p.media.muted = format == "mp4";
        p.media.start = 1;
        p.media.seconds = 1;
        p.media.height = 360;
        p.media.rotate = 90;
        p.media.fps = 15;
        let out = work(&[&path], &p)?;
        assert_eq!(out.path.extension().unwrap(), format);
        if matches!(format, "bmp" | "gif") {
            assert_eq!(image::image_dimensions(out.path)?, (270, 360));
        } else {
            let info = media::probe(&out.path, &flag)?;
            if format == "mp4" {
                assert_eq!(info["streams"].as_array().unwrap().len(), 1);
                assert_eq!(info["streams"][0]["height"], 360);
                assert_eq!(info["streams"][0]["avg_frame_rate"], "15/1");
            }
            if format == "m4a" {
                assert_eq!(info["streams"][0]["codec_type"], "audio");
            }
            assert!(
                info["format"]["duration"]
                    .as_str()
                    .unwrap()
                    .parse::<f32>()?
                    < 1.3
            );
        }
        assert_eq!(fs::read(&path)?, source);
    }
    let broken = tmp.path().join("malformed.mp4");
    fs::write(&broken, b"bad")?;
    assert!(work(&[&broken], &plan(Op::Frame)).is_err());
    assert!(!tmp
        .path()
        .read_dir()?
        .any(|e| filename(&e.unwrap().path()).starts_with(".notch-")));
    Ok(())
}

#[test]
#[ignore = "requires the separate LGPL test kit"]
fn media_audio() -> Result<()> {
    let tmp = tempdir()?;
    let path = generate(tmp.path(), "160x120", 4)?;
    let cancel = AtomicBool::new(false);
    let mut p = plan(Op::Soundtrack);
    p.media.format = "wav".into();
    let wav = work(&[&path], &p)?;
    p.op = Op::Audio;
    p.media.start = 1;
    p.media.seconds = 2;
    p.media.low_power = true;
    p.media.channels = 1;
    p.media.rate = 44100;
    p.media.fade_in = 1;
    p.media.fade_out = 1;
    p.media.normalize = true;
    p.media.gain = -3;
    for format in ["flac", "m4a", "aac", "wav"] {
        p.media.format = format.into();
        let result = work(&[&wav.path], &p)?;
        let data = media::probe(&result.path, &cancel)?;
        assert_eq!(data["streams"][0]["channels"], 1);
        assert_eq!(data["streams"][0]["sample_rate"], "44100");
        let seconds = data["format"]["duration"]
            .as_str()
            .unwrap()
            .parse::<f32>()?;
        assert!((seconds - 2.).abs() < 0.3);
    }
    p.op = Op::JoinAudio;
    p.media.seconds = 0;
    p.media.channels = 2;
    let result = work(&[&wav.path, &wav.path], &p)?;
    let data = media::probe(&result.path, &cancel)?;
    assert_eq!(data["streams"][0]["channels"], 2);
    assert!(
        (data["format"]["duration"]
            .as_str()
            .unwrap()
            .parse::<f32>()?
            - 6.)
            .abs()
            < 0.3
    );
    Ok(())
}

#[test]
#[ignore = "generated media workload"]
fn studio_benchmark() -> Result<()> {
    println!("BEGIN_STUDIO");
    let mut report = json!({"hardware":"NOT VERIFIED","initialBytes":sample()?.0});
    let extended = std::env::var("PERF_EXTENDED").as_deref() == Ok("true");
    let tmp = tempdir()?;
    let dir = tmp.path();
    for size in ["1920x1080", "3840x2160"] {
        let path = generate(dir, size, 2)?;
        if extended && size == "3840x2160" {
            // ISO BMFF free box. Sparse padding tests large-file handling, not 1 GB of decode.
            let mut f = File::options().append(true).open(&path)?;
            f.write_all(&((1_000_000_000 - f.metadata()?.len()) as u32).to_be_bytes())?;
            f.write_all(b"free")?;
            f.set_len(1_000_000_000)?;
        }
        let mut v = plan(Op::Video);
        v.media.format = "mp4".into();
        v.media.height = 720;
        media::PEAK.store(0, Ordering::Relaxed);
        media::CPU.store(0, Ordering::Relaxed);
        let t = Instant::now();
        let out = work(&[&path], &v)?;
        report[size] = json!({"ms":t.elapsed().as_millis(),"seconds":2,"input":out.before,"output":out.after,"peakBytes":media::PEAK.load(Ordering::Relaxed),"cpuMs":media::CPU.load(Ordering::Relaxed)});
        if size == "1920x1080" && cfg!(any(windows, target_os = "macos")) {
            v.media.hardware = true;
            let start = Instant::now();
            report["hardware"] = if work(&[&path], &v).is_ok() {
                json!({"encoderMs":start.elapsed().as_millis()})
            } else {
                json!("unavailable")
            };
            v.media.hardware = false;
        }
        let stop = AtomicBool::new(false);
        let when = std::cell::Cell::new(None);
        let p = Progress {
            cancel: &stop,
            report: &|_, _| {
                when.set(Some(Instant::now()));
                stop.store(true, Ordering::Relaxed);
            },
        };
        assert!(execute(&[Source::new(path)?], None, &v, &p).is_err());
        report["cancelMs"] = json!(when.get().unwrap().elapsed().as_millis());
        clean(dir)?;
    }
    let wav = dir.join("long.wav");
    let seconds = if extended { 3600 } else { 120 };
    assert!(media::program("ffmpeg")?
        .args([
            "-f",
            "lavfi",
            "-i",
            &format!("sine=duration={seconds}"),
            "-c:a",
            "pcm_s16le"
        ])
        .arg(&wav)
        .status()?
        .success());
    let mut audio = plan(Op::Audio);
    audio.media.format = "flac".into();
    media::PEAK.store(0, Ordering::Relaxed);
    media::CPU.store(0, Ordering::Relaxed);
    let t = Instant::now();
    work(&[&wav], &audio)?;
    report["audio"] = json!({"seconds":seconds,"ms":t.elapsed().as_millis(),"peakBytes":media::PEAK.load(Ordering::Relaxed),"cpuMs":media::CPU.load(Ordering::Relaxed)});
    audio.media.seconds = 1;
    let t = Instant::now();
    for n in 0..100 {
        let s = dir.join(format!("part{n}.wav"));
        fs::hard_link(&wav, &s)?;
        work(&[&s], &audio)?;
    }
    report["batch100Ms"] = json!(t.elapsed().as_millis());
    report["recoveredBytes"] = json!(sample()?.0);
    let kit = PathBuf::from(std::env::var_os("NOTCH_TEST_MEDIA").unwrap());
    report["kitBytes"] = json!(["ffmpeg", "ffprobe"]
        .iter()
        .map(|name| kit
            .join(format!("{name}{}", std::env::consts::EXE_SUFFIX))
            .metadata()
            .unwrap()
            .len())
        .sum::<u64>());
    fs::create_dir_all("../reports/perf")?;
    fs::write("../reports/perf/studio.json", report.to_string())?;
    println!("::notice title=Studio::{report}");
    clean(dir)
}
