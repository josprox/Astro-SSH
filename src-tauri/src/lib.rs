pub mod backup;
pub mod cli_path;
pub mod config;
mod console;
pub mod credentials;
mod forward;
mod local_fs;
mod observe;
mod platform;
mod sftp;
mod ssh;
pub mod storage;
mod transfers;
pub mod vault;
pub mod updates;
type Reply<T> = Result<T, String>;
pub fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
pub fn default_data_dir() -> std::path::PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Some(appdata) = std::env::var_os("APPDATA") {
            return std::path::PathBuf::from(appdata).join("com.josprox.astrossh");
        }
    }
    #[cfg(target_os = "macos")]
    {
        if let Some(home) = std::env::var_os("HOME") {
            return std::path::PathBuf::from(home)
                .join("Library/Application Support/com.josprox.astrossh");
        }
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if let Some(xdg) = std::env::var_os("XDG_DATA_HOME") {
            return std::path::PathBuf::from(xdg).join("com.josprox.astrossh");
        }
        if let Some(home) = std::env::var_os("HOME") {
            return std::path::PathBuf::from(home).join(".local/share/com.josprox.astrossh");
        }
    }
    std::path::PathBuf::from(".")
}
fn reply<T>(f: impl FnOnce() -> anyhow::Result<T>) -> Reply<T> {
    f().map_err(err)
}
pub fn lock<T>(
    m: &std::sync::Mutex<T>,
) -> anyhow::Result<std::sync::MutexGuard<'_, T>> {
    m.lock()
        .map_err(|_| anyhow::anyhow!("Estado interno temporalmente bloqueado"))
}

#[cfg(target_os = "android")]
mod android;
#[cfg(target_os = "android")]
use android::platform_call;
#[cfg(target_os = "android")]
mod documents;
#[cfg(target_os = "android")]
mod keystore;
#[cfg(any(target_os = "ios", test))]
mod ios_documents;
use tauri::Manager;
#[tauri::command]
fn background() -> Reply<()> {
    #[cfg(target_os = "android")]
    platform_call("background", serde_json::json!([])).map_err(err)?;
    Ok(())
}
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(windows)]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new()
        .pubkey(option_env!("ASTROSSH_UPDATER_PUBLIC_KEY").unwrap_or("").trim())
        .build());
    builder
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            #[cfg(mobile)]
            let _ = updates::DATA_DIR.set(dir.clone());
            std::fs::create_dir_all(&dir)?;
            let db = storage::init(rusqlite::Connection::open(dir.join("ferrosh.sqlite"))?)?;
            #[cfg(target_os = "android")]
            android::migrate(&db)?;
            app.manage(db);
            Ok(())
        })
        .manage(ssh::Sessions::default())
        .manage(transfers::Jobs::default())
        .manage(backup::Pending::default())
        .manage(credentials::Selection::default())
        .invoke_handler(tauri::generate_handler![
            background,
            updates::check_updates,
            updates::open_download,
            #[cfg(windows)]
            updates::install_update,
            storage::snapshot,
            storage::update,
            storage::forget,
            credentials::identity,
            credentials::pick_key,
            credentials::discard_key,
            ssh::connect,
            observe::observe,
            sftp::remote,
            transfers::cancel,
            transfers::transfer,
            transfers::local_transfer,
            local_fs::local_list,
            cli_path::cli_install_path,
            backup::export,
            backup::preview,
            backup::restore,
            forward::tunnel,
            forward::check_tunnel,
            ssh::input
        ])
        .run(tauri::generate_context!())
        .expect("Error iniciando AstroSSH");
}
#[cfg(test)]
mod integration;
