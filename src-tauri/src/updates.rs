use anyhow::{ensure, Result};
use semver::Version;
use serde::{Deserialize, Serialize};
use std::{collections::HashMap, fs, io::Read, time::Duration};

const API: &str = "https://astriom.org/api/v2/version/com.josprox.astrossh";
const RELEASES: &str = "https://github.com/josprox/Astro-SSH/releases";
const CURRENT: &str = env!("CARGO_PKG_VERSION");
const STORE_UPDATES: &str = "ms-windows-store://downloadsandupdates";
pub const MSIX: bool = cfg!(windows) && option_env!("VITE_ASTROSSH_MSIX").is_some();
const TTL: Duration = Duration::from_secs(6 * 3600);
const LIMIT: u64 = 512 * 1024;
#[cfg(mobile)]
pub(crate) static DATA_DIR: std::sync::OnceLock<std::path::PathBuf> = std::sync::OnceLock::new();

fn data_dir() -> std::path::PathBuf {
    #[cfg(mobile)]
    if let Some(path) = DATA_DIR.get() {
        return path.clone();
    }
    crate::default_data_dir()
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Catalog {
    aplicacion: String,
    #[serde(flatten)]
    principal: Channel,
    #[serde(default)]
    canales: Vec<Channel>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Channel {
    canal: String,
    version: String,
    #[serde(default)]
    obligatoria: bool,
    plataformas: HashMap<String, HashMap<String, serde_json::Value>>,
}

#[derive(Serialize, Debug)]
pub struct Status {
    pub current: &'static str,
    pub latest: String,
    pub available: bool,
    pub important: bool,
    pub url: String,
    pub installer: Option<&'static str>,
}

fn installer() -> Option<&'static str> {
    if MSIX
        || !cfg!(windows)
        || option_env!("ASTROSSH_UPDATER_PUBLIC_KEY")
            .unwrap_or("")
            .trim()
            .is_empty()
    {
        return None;
    }
    let dir = std::env::current_exe().ok()?.parent()?.to_owned();
    match fs::read_to_string(dir.join("astrossh-channel.txt"))
        .ok()?
        .trim()
    {
        "msi" => Some("msi"),
        "exe" => Some("exe"),
        _ => None,
    }
}

fn parse(bytes: &[u8], os: &str, arch: &str, kind: Option<&'static str>) -> Result<Status> {
    let catalog: Catalog = serde_json::from_slice(bytes)?;
    ensure!(
        catalog.aplicacion == "com.josprox.astrossh",
        "Catálogo incorrecto"
    );
    // Astriom prioritizes the most recent channel, which can be a numeric beta.
    // Select a complete record so beta URLs and flags never leak into stable.
    let release = std::iter::once(&catalog.principal)
        .chain(&catalog.canales)
        .find(|entry| entry.canal == "release")
        .ok_or_else(|| anyhow::anyhow!("No hay canal estable en Astriom"))?;
    let latest = Version::parse(
        release
            .version
            .strip_prefix('v')
            .unwrap_or(&release.version),
    )?;
    ensure!(
        latest.pre.is_empty() && latest.build.is_empty(),
        "Versión no estable"
    );
    let key = if os == "android" {
        "android-universal".to_owned()
    } else {
        format!("{os}-{arch}")
    };
    let platform = release.plataformas.get(&key);
    let available = latest > Version::parse(CURRENT)? && platform.is_some_and(|p| !p.is_empty());
    let mut url = format!("{RELEASES}/tag/v{latest}");
    if os == "android" {
        let apk = format!(
            "{RELEASES}/download/v{latest}/AstroSSH-v{latest}-android-app-universal-release.apk"
        );
        if platform
            .and_then(|p| p.get("apk"))
            .and_then(|a| a["url"].as_str())
            == Some(&apk)
        {
            url = apk;
        }
    }
    let installer = kind.filter(|ext| {
        let cpu = match arch {
            "x86_64" => "x64",
            "aarch64" => "arm64",
            _ => return false,
        };
        let suffix = if *ext == "msi" {
            "store.msi"
        } else {
            "setup.exe"
        };
        let expected =
            format!("{RELEASES}/download/v{latest}/AstroSSH-v{latest}-windows-{cpu}-{suffix}");
        if platform
            .and_then(|p| p.get(*ext))
            .and_then(|a| a["url"].as_str())
            == Some(&expected)
        {
            url = expected;
            true
        } else {
            false
        }
    });
    Ok(Status {
        current: CURRENT,
        latest: latest.to_string(),
        available,
        important: release.obligatoria && available,
        url: if MSIX { STORE_UPDATES.to_owned() } else { url },
        installer,
    })
}

fn cache() -> std::path::PathBuf {
    data_dir().join("updates-v2.json")
}

fn status(bytes: &[u8]) -> Result<Status> {
    parse(
        bytes,
        std::env::consts::OS,
        std::env::consts::ARCH,
        installer(),
    )
}

pub fn cached() -> Option<Status> {
    let file = fs::File::open(cache()).ok()?;
    if file.metadata().ok()?.modified().ok()?.elapsed().ok()? >= TTL {
        return None;
    }
    let mut bytes = Vec::new();
    file.take(LIMIT).read_to_end(&mut bytes).ok()?;
    status(&bytes).ok()
}

#[cfg(target_os = "android")]
fn fetch() -> Result<Vec<u8>> {
    Ok(crate::platform_call("updateCatalog", serde_json::json!([API, LIMIT]))?.into_bytes())
}

#[cfg(not(target_os = "android"))]
fn fetch() -> Result<Vec<u8>> {
    let client = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(6))
        .https_only(true)
        .build()?;
    let mut bytes = Vec::new();
    client
        .get(API)
        .send()?
        .error_for_status()?
        .take(LIMIT + 1)
        .read_to_end(&mut bytes)?;
    Ok(bytes)
}

pub fn check(force: bool) -> Result<Status> {
    if !force {
        if let Some(info) = cached() {
            return Ok(info);
        }
    }
    let bytes = fetch()?;
    ensure!(bytes.len() as u64 <= LIMIT, "Catálogo demasiado grande");
    let info = status(&bytes)?;
    let dir = data_dir();
    if fs::create_dir_all(&dir).is_ok() {
        let tmp = dir.join(format!("updates-{}.tmp", uuid::Uuid::new_v4()));
        if fs::write(&tmp, bytes)
            .and_then(|_| fs::rename(&tmp, cache()))
            .is_err()
        {
            let _ = fs::remove_file(tmp);
        }
    }
    Ok(info)
}

#[tauri::command]
pub async fn check_updates(force: bool) -> crate::Reply<Option<Status>> {
    if !force && std::env::var_os("ASTROSSH_NO_UPDATE_CHECK").is_some() {
        return Ok(None);
    }
    tauri::async_runtime::spawn_blocking(move || check(force))
        .await
        .map_err(crate::err)?
        .map(Some)
        .map_err(crate::err)
}

#[tauri::command]
pub async fn open_download(version: String) -> crate::Reply<()> {
    #[cfg(windows)]
    if MSIX {
        std::process::Command::new("explorer.exe")
            .arg(STORE_UPDATES)
            .spawn()
            .map_err(crate::err)?;
        return Ok(());
    }
    let info = check_updates(true).await?.ok_or("Sin catálogo")?;
    if !info.available || info.latest != version {
        return Err("Comprueba de nuevo la versión.".into());
    }
    #[cfg(target_os = "android")]
    crate::platform_call("openRelease", serde_json::json!([info.url])).map_err(crate::err)?;
    #[cfg(target_os = "ios")]
    return crate::ios_documents::open_url(info.url).await;
    #[cfg(desktop)]
    let browser = if cfg!(windows) {
        "explorer.exe"
    } else if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    };
    #[cfg(desktop)]
    std::process::Command::new(browser)
        .arg(info.url)
        .spawn()
        .map_err(crate::err)?;
    #[cfg(not(target_os = "ios"))]
    Ok(())
}

#[cfg(windows)]
#[tauri::command]
pub async fn install_update(app: tauri::AppHandle, version: String) -> crate::Reply<()> {
    use tauri::{Manager, State};
    use tauri_plugin_updater::UpdaterExt;
    static INSTALL: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let _guard = INSTALL.try_lock().map_err(|_| "Actualización en curso")?;
    let idle = || -> crate::Reply<()> {
        let sessions: State<crate::ssh::Sessions> = app.state();
        if !sessions.0.lock().map_err(crate::err)?.is_empty()
            || app.state::<crate::transfers::Jobs>().busy()
        {
            return Err(
                "Cierra las conexiones y termina las transferencias antes de actualizar.".into(),
            );
        }
        Ok(())
    };
    idle()?;
    let info = check_updates(true).await?.ok_or("Sin catálogo")?;
    if !info.available || version != info.latest {
        return Err("Comprueba de nuevo la versión.".into());
    }
    let kind = info.installer.ok_or("Usa la descarga manual")?;
    let arch = std::env::consts::ARCH;
    let endpoint = format!("{RELEASES}/download/v{version}/update-{arch}-{kind}.json");
    let updater = app
        .updater_builder()
        .endpoints(vec![endpoint.parse().map_err(crate::err)?])
        .map_err(crate::err)?
        .timeout(Duration::from_secs(600))
        .build()
        .map_err(crate::err)?;
    let update = updater
        .check()
        .await
        .map_err(crate::err)?
        .ok_or("Sin actualización firmada")?;
    if update.version != version || update.download_url.as_str() != info.url {
        return Err("El paquete no coincide con Astriom.".into());
    }
    let bytes = update
        .download(|_, _| {}, || {})
        .await
        .map_err(crate::err)?;
    idle()?;
    update.install(bytes).map_err(crate::err)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn sample() -> serde_json::Value {
        serde_json::json!({"Aplicacion":"com.josprox.astrossh","Canal":"release","Version":"v99.10.0","Obligatoria":true,
            "Plataformas":{"windows-x86_64":{"msi":{"url":format!("{RELEASES}/download/v99.10.0/AstroSSH-v99.10.0-windows-x64-store.msi")}}}})
    }
    fn test_parse(c: &serde_json::Value) -> Result<Status> {
        parse(&serde_json::to_vec(c)?, "windows", "x86_64", Some("msi"))
    }
    #[test]
    fn stable_channel_is_independent_of_beta_priority() {
        let mut stable = sample();
        stable["Etiqueta"] = "estable".into();
        let mut nested = stable.clone();
        nested.as_object_mut().unwrap().remove("Aplicacion");
        let mut beta = serde_json::json!({
            "Version":"v100.0.0", "Canal":"prerelease", "Etiqueta":"beta",
            "Obligatoria":false, "Plataformas":{"android-universal":{"apk":{}}}
        });
        let mut root = beta.clone();
        root["Aplicacion"] = stable["Aplicacion"].clone();
        assert!(test_parse(&root).is_err());
        for entries in [
            serde_json::json!([beta, nested]),
            serde_json::json!([nested, beta]),
        ] {
            root["Canales"] = entries;
            let chosen = test_parse(&root).unwrap();
            assert_eq!(chosen.latest, "99.10.0");
            assert_eq!(chosen.url, test_parse(&stable).unwrap().url);
            assert!(chosen.important && chosen.available);
            assert!(
                !parse(
                    &serde_json::to_vec(&root).unwrap(),
                    "android",
                    "aarch64",
                    None
                )
                .unwrap()
                .available
            );
        }
        beta["Canal"] = "release".into();
        beta["Aplicacion"] = "com.josprox.emusic".into();
        assert!(test_parse(&beta).is_err());
    }

    #[test]
    fn mobile_and_desktop_notifications() {
        let mut c = sample();
        let apk = format!(
            "{RELEASES}/download/v99.10.0/AstroSSH-v99.10.0-android-app-universal-release.apk"
        );
        for (os, arch, key) in [
            ("android", "aarch64", "android-universal"),
            ("android", "x86_64", "android-universal"),
            ("ios", "aarch64", "ios-aarch64"),
            ("macos", "aarch64", "macos-aarch64"),
            ("macos", "x86_64", "macos-x86_64"),
            ("linux", "x86_64", "linux-x86_64"),
            ("windows", "aarch64", "windows-aarch64"),
        ] {
            c["Plataformas"][key] = serde_json::json!({"apk":{"url":apk}});
            let info = parse(&serde_json::to_vec(&c).unwrap(), os, arch, None).unwrap();
            assert!(info.available && info.important && info.installer.is_none());
            assert_eq!(info.url == apk, os == "android");
        }
    }
    #[test]
    fn selects_native_package_only() {
        let mut c = sample();
        let s = test_parse(&c).unwrap();
        assert!(s.available && s.important && s.installer == Some("msi"));
        assert!(
            !parse(&serde_json::to_vec(&c).unwrap(), "windows", "aarch64", None)
                .unwrap()
                .available
        );
        c["Plataformas"]["windows-x86_64"]["msi"]["url"] = "https://example.org/app.msi".into();
        assert!(test_parse(&c).unwrap().installer.is_none());
    }
    #[test]
    fn ignores_invalid_and_old_versions() {
        let mut c = sample();
        for v in [CURRENT, "0.0.1"] {
            c["Version"] = v.into();
            assert!(!test_parse(&c).unwrap().available);
        }
        for v in ["99.9.9-beta", "oops"] {
            c["Version"] = v.into();
            assert!(test_parse(&c).is_err());
        }
        c = sample();
        c["Canal"] = "beta".into();
        assert!(test_parse(&c).is_err());
    }
}
