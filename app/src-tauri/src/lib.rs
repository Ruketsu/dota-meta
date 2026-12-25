#[cfg(windows)]
mod update;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init());
    #[cfg(windows)]
    let builder = builder.invoke_handler(tauri::generate_handler![update::install_update]);
    builder
        .run(tauri::generate_context!())
        .expect("не удалось запустить приложение");
}
