fn main() {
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
