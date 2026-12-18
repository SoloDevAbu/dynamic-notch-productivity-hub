use super::*;
use std::time::Instant;
#[test]
fn preferences_and_commands() {
    let mut p = defaults();
    assert!(valid(&p));
    p["low"] = json!(5);
    assert!(!valid(&p));
    p = defaults();
    p["priority"]["media"] = json!(6);
    assert!(!valid(&p));
    assert!(!control("Music", "quit", 0));
    assert!(!control("VLC", "volume", 101));
    assert!(control("Music", "seek", 18000));
    assert!(!control("", "play", 0));
}
#[test]
fn threshold_edges_and_suppression() {
    let p = defaults();
    let mut detector = power::PowerEvents::default();
    let now = Instant::now();
    let mut sample = |n, state, source, save, t| {
        detector
            .edges(
                &p,
                &json!({"charge":n,"state":state,"power":source}),
                Some(save),
                now + Duration::from_secs(t),
            )
            .into_iter()
            .map(|v| v.0)
            .collect::<Vec<_>>()
    };
    assert!(sample(45, "paused", "External", false, 0).is_empty());
    assert_eq!(
        sample(18, "discharging", "Battery", true, 1),
        ["disconnected", "saver", "warning"]
    );
    assert!(sample(15, "discharging", "Battery", true, 5).is_empty());
    assert_eq!(sample(9, "discharging", "Battery", true, 10), ["urgent"]);
    assert_eq!(
        sample(12, "charging", "External", false, 12),
        ["connected", "charging"]
    );
    assert!(sample(9, "discharging", "Battery", false, 14).is_empty());
    assert_eq!(
        sample(99, "charging", "External", false, 200),
        ["connected", "charging"]
    );
    assert_eq!(sample(100, "full", "External", false, 204), ["full"]);
    assert!(detector.edges(&p, &Value::Null, None, now).is_empty());
}
fn picture() -> Vec<u8> {
    let mut bytes = std::io::Cursor::new(Vec::new());
    image::RgbImage::new(1600, 1600)
        .write_to(&mut bytes, image::ImageFormat::Png)
        .unwrap();
    bytes.into_inner()
}
#[test]
fn bounded_artwork() {
    assert!(artwork::decode(&vec![0; 5 * 1024 * 1024]).is_none());
    assert!(artwork::decode(b"junk").is_none());
    let value = artwork::decode(&picture()).unwrap();
    assert!(value["url"]
        .as_str()
        .unwrap()
        .starts_with("data:image/png;base64,"));
    let mut cache = VecDeque::new();
    for i in 0..20 {
        artwork::insert(&mut cache, i.to_string(), value.clone());
    }
    assert_eq!(cache.len(), 8);
}
#[test]
#[ignore = "synthetic release workload"]
fn live_benchmark() {
    let mut batch = downloads::Batch::default();
    let t = Instant::now();
    for i in 0..10000 {
        batch.push(PathBuf::from(format!("{}.part", i % 100)));
    }
    let fs = t.elapsed().as_micros();
    let mut events = power::PowerEvents::default();
    let p = defaults();
    let mut sample = json!({"state":"discharging","power":"Battery"});
    let t = Instant::now();
    for i in 0..10000 {
        sample["charge"] = json!(i % 101);
        std::hint::black_box(events.edges(&p, &sample, None, t + Duration::from_secs(i)));
    }
    let power = t.elapsed().as_micros();
    let data = picture();
    let t = Instant::now();
    let picture = artwork::decode(&data).unwrap();
    let decode = t.elapsed().as_micros();
    let mut cache = VecDeque::new();
    artwork::insert(&mut cache, "art".into(), picture);
    let t = Instant::now();
    for _ in 0..10000 {
        std::hint::black_box(cache.iter().find(|v| v.0 == "art").unwrap());
    }
    let report = json!({"events10000us":fs,"battery10000us":power,"art1600us":decode,"cache10000us":t.elapsed().as_micros()});
    println!("::notice title=Live costs::{report}");
    std::fs::create_dir_all("../reports/perf").unwrap();
    std::fs::write("../reports/perf/live.json", report.to_string()).unwrap();
    assert!(fs < 500000 && power < 500000 && decode < 2000000);
}
