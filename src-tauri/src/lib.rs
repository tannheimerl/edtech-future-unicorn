mod db_migrate;
mod db_settings;
mod file_export;

// Schema creation now happens from the JS side (src/lib/db.ts runs the
// idempotent migration SQL after every `Database.load`), since the database
// path is user-configurable at runtime and can't be pinned to a single
// identifier at build time the way tauri-plugin-sql's migration API expects.
// Exception: table rebuilds that need a real transaction (db_migrate.rs) run
// via `migrate_db` on their own connection *before* the JS side opens the pool.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_sql::Builder::default().build())
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_updater::Builder::new().build())
    .plugin(tauri_plugin_process::init())
    .plugin(tauri_plugin_opener::init())
    .invoke_handler(tauri::generate_handler![
      db_settings::get_db_path,
      db_settings::set_db_path,
      db_settings::db_file_exists,
      db_settings::validate_db,
      db_settings::import_db,
      db_settings::export_db,
      db_migrate::migrate_db,
      file_export::write_binary_file,
    ])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
