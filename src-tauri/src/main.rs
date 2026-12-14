#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]

#[tauri::command]
fn check_setup() -> &'static str {
    "Local check passed"
}

#[cfg(feature = "smoke")]
#[tauri::command]
fn smoke_passed(app: tauri::AppHandle) {
    println!("Native check passed");
    app.exit(0);
}

#[cfg(any(test, not(feature = "smoke")))]
fn register<R: tauri::Runtime>(builder: tauri::Builder<R>) -> tauri::Builder<R> {
    builder.invoke_handler(tauri::generate_handler![check_setup])
}

fn main() {
    let builder = tauri::Builder::default();
    #[cfg(not(feature = "smoke"))]
    let builder = register(builder);

    #[cfg(feature = "smoke")]
    let builder = builder
        .invoke_handler(tauri::generate_handler![check_setup, smoke_passed])
        .on_page_load(|window, payload| {
            if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished) {
                window
                    .eval(include_str!("smoke.js"))
                    .expect("inject smoke check");
            }
        })
        .setup(|app| {
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(30));
                eprintln!("Native UI check timed out");
                handle.exit(1);
            });
            Ok(())
        });

    builder
        .run(tauri::generate_context!())
        .expect("launch Dynamic Notch");
}

#[cfg(test)]
mod tests {
    use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets, INVOKE_KEY};

    #[test]
    fn registered_command_responds_through_ipc() {
        let app = super::register(mock_builder())
            .build(mock_context(noop_assets()))
            .unwrap();
        let window = tauri::WebviewWindowBuilder::new(&app, "main", Default::default())
            .build()
            .unwrap();
        let request = tauri::webview::InvokeRequest {
            cmd: "check_setup".into(),
            callback: tauri::ipc::CallbackFn(0),
            error: tauri::ipc::CallbackFn(1),
            url: window.url().unwrap(),
            body: Default::default(),
            headers: Default::default(),
            invoke_key: INVOKE_KEY.to_string(),
        };
        let response = get_ipc_response(&window, request).unwrap();
        assert_eq!(
            response.deserialize::<String>().unwrap(),
            "Local check passed"
        );
    }
}
