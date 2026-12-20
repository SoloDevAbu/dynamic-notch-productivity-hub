use std::{collections::BTreeMap, fs, io::Write, path::PathBuf};

// Keep the complete, pinned IANA dataset. Aliases share the same TZif slice.
// A single compressed stream deduplicates transitions between related zones.
fn bundle_zones() -> std::io::Result<()> {
    let out = PathBuf::from(std::env::var_os("OUT_DIR").unwrap());
    let mut archive = flate2::write::ZlibEncoder::new(
        fs::File::create(out.join("tzif.z"))?,
        flate2::Compression::best(),
    );
    let mut offset = 0;
    let mut slices = BTreeMap::new();
    let mut names: BTreeMap<_, _> = BTreeMap::new();
    for name in jiff_tzdb::available() {
        let (_, bytes) = jiff_tzdb::get(name).expect("IANA zone");
        if !slices.contains_key(bytes) {
            archive.write_all(bytes)?;
            slices.insert(bytes, (offset, offset + bytes.len()));
            offset += bytes.len();
        }
        names.insert(name.to_ascii_lowercase(), slices[bytes]);
    }
    archive.finish()?;
    let index = names.into_iter().collect::<Vec<_>>();
    fs::write(
        out.join("zones.rs"),
        format!("const INDEX:&[(&str,(usize,usize))]=&{index:?};"),
    )
}

fn main() {
    bundle_zones().expect("compress time zones");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=src/hub/personal/calendar.m");
        cc::Build::new()
            .file("src/hub/personal/calendar.m")
            .flag("-fobjc-arc")
            .flag("-fblocks")
            .compile("calendar");
        println!("cargo:rustc-link-lib=framework=EventKit");
        println!("cargo:rustc-link-lib=framework=Foundation");
    }
    tauri_build::build()
}
