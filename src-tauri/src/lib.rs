mod backup;
mod config;
mod credentials;
mod forward;
mod local_fs;
mod platform;
mod sftp;
mod ssh;
mod storage;
mod transfers;
mod vault;
type Reply<T> = Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn reply<T>(f: impl FnOnce() -> anyhow::Result<T>) -> Reply<T> {
    f().map_err(err)
}
pub(crate) fn lock<T>(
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
#[cfg(target_os = "ios")]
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
    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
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
            storage::snapshot,
            storage::update,
            storage::forget,
            credentials::identity,
            credentials::pick_key,
            credentials::discard_key,
            ssh::connect,
            sftp::remote,
            transfers::cancel,
            transfers::transfer,
            transfers::local_transfer,
            local_fs::local_list,
            backup::export,
            backup::preview,
            backup::restore,
            forward::tunnel,
            ssh::input
        ])
        .run(tauri::generate_context!())
        .expect("Error iniciando AstroSSH");
}
#[cfg(test)]
mod integration;
