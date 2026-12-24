use crate::{err, Reply};
use anyhow::{ensure, Result};
use serde::Serialize;
use std::{
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

#[derive(Serialize)]
pub struct LocalEntry {
    pub name: String,
    pub path: String,
    pub dir: bool,
    pub size: u64,
    pub time: u64,
}

#[derive(Serialize)]
pub struct LocalListing {
    pub path: String,
    pub parent: Option<String>,
    pub home: String,
    pub files: Vec<LocalEntry>,
}

fn default_home() -> PathBuf {
    #[cfg(target_os = "windows")]
    if let Some(p) = std::env::var_os("USERPROFILE") {
        return PathBuf::from(p);
    }
    if let Some(p) = std::env::var_os("HOME") {
        return PathBuf::from(p);
    }
    std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
}

fn read_dir_sync(target: Option<String>) -> Result<LocalListing> {
    let home = default_home();
    let dir = match target.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some("~") => home.clone(),
        Some(raw) if raw.starts_with("~/") || raw.starts_with("~\\") => home.join(&raw[2..]),
        Some(raw) => PathBuf::from(raw),
        None => home.clone(),
    };
    let canonical = if dir.exists() {
        std::fs::canonicalize(&dir).unwrap_or(dir)
    } else {
        anyhow::bail!("La carpeta local no existe: {}", dir.display());
    };
    // Strip Windows extended-length prefix \\?\ for cleaner display paths.
    let display_path = strip_verbatim(&canonical);
    let home_display = strip_verbatim(&home);
    ensure!(
        canonical.is_dir(),
        "La ruta local no es una carpeta: {}",
        display_path
    );
    let parent = canonical.parent().map(strip_verbatim);
    let mut files = Vec::new();
    for entry in std::fs::read_dir(&canonical)? {
        let Ok(entry) = entry else { continue };
        let name = entry.file_name().to_string_lossy().into_owned();
        let entry_path = entry.path();
        let Ok(meta) = std::fs::symlink_metadata(&entry_path) else {
            continue;
        };
        let dir = meta.is_dir();
        let size = if dir { 0 } else { meta.len() };
        let time = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);
        files.push(LocalEntry {
            name,
            path: strip_verbatim(&entry_path),
            dir,
            size,
            time,
        });
    }
    files.sort_by(|a, b| {
        b.dir
            .cmp(&a.dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(LocalListing {
        path: display_path,
        parent,
        home: home_display,
        files,
    })
}

fn strip_verbatim(path: &Path) -> String {
    let s = path.to_string_lossy();
    if let Some(rest) = s.strip_prefix(r"\\?\") {
        rest.to_string()
    } else {
        s.into_owned()
    }
}

#[tauri::command]
pub async fn local_list(path: Option<String>) -> Reply<LocalListing> {
    tokio::task::spawn_blocking(move || read_dir_sync(path))
        .await
        .map_err(err)?
        .map_err(err)
}

#[test]
fn lists_temp_dir() -> Result<()> {
    let res = read_dir_sync(Some(std::env::temp_dir().to_string_lossy().into_owned()))?;
    assert!(!res.path.is_empty());
    assert!(!res.home.is_empty());
    Ok(())
}
