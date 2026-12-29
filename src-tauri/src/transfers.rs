#[cfg(target_os = "android")]
use crate::documents as rfd;
#[cfg(target_os = "ios")]
use crate::ios_documents as rfd;
use crate::{err, sftp::*, ssh::Sessions, storage::*, Reply};
use anyhow::{ensure, Result};
use russh_sftp::client::SftpSession;
use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
};
use tauri::Emitter;
use tokio::{
    fs,
    io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt},
};
#[derive(Default)]
pub struct Jobs(Mutex<HashMap<String, Arc<AtomicBool>>>);
#[cfg(windows)]
impl Jobs {
    pub fn busy(&self) -> bool {
        self.0.lock().map_or(true, |jobs| !jobs.is_empty())
    }
}
#[tauri::command]
pub fn cancel(jobs: tauri::State<Jobs>, job: String) {
    if let Some(flag) = jobs.0.lock().unwrap().get(&job) {
        flag.store(true, Ordering::Relaxed)
    }
}
fn safe(n: &str) -> Result<()> {
    child("/", n)?;
    let stem = n.split('.').next().unwrap_or("").trim().to_uppercase();
    ensure!(
        !n.contains([':', '*', '?', '"', '<', '>', '|'])
            && !n.ends_with([' ', '.'])
            && !matches!(
                stem.as_str(),
                "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
            )
            && !(stem.len() == 4
                && (stem.starts_with("COM") || stem.starts_with("LPT"))
                && stem.ends_with(|c: char| c.is_ascii_digit())),
        "Nombre local no permitido: {n}"
    );
    Ok(())
}
async fn stream(
    mut src: impl AsyncRead + Unpin,
    mut dst: impl AsyncWrite + Unpin,
    flag: &AtomicBool,
    mut progress: impl FnMut(u64) -> Result<()>,
) -> Result<u64> {
    let mut buf = vec![0; 65536];
    let mut count = 0;
    loop {
        ensure!(!flag.load(Ordering::Relaxed), "Cancelada");
        let n = src.read(&mut buf).await?;
        if n == 0 {
            break;
        }
        dst.write_all(&buf[..n]).await?;
        count += n as u64;
        progress(count)?;
    }
    dst.shutdown().await?;
    Ok(count)
}
async fn copy(
    app: &tauri::AppHandle,
    job: &str,
    s: &SftpSession,
    remote: String,
    up: bool,
    dir: bool,
    flag: &AtomicBool,
) -> Result<()> {
    valid(&remote)?;
    #[cfg(not(target_os = "ios"))]
    let dialog = rfd::AsyncFileDialog::new();
    #[cfg(target_os = "ios")]
    let handle = if up {
        tokio::task::spawn_blocking(move || rfd::Document::pick(dir, u64::MAX))
            .await??
            .ok_or_else(|| anyhow::anyhow!("Cancelada"))?
    } else {
        let name = remote.rsplit('/').next().unwrap_or("");
        safe(name)?;
        rfd::Document::output(name)?
    };
    #[cfg(target_os = "android")]
    let handle = if dir {
        if !up {
            safe(remote.rsplit('/').next().unwrap_or(""))?;
        }
        dialog.pick_folder(up).await
    } else if up {
        dialog.pick_file().await
    } else {
        let name = remote.rsplit('/').next().unwrap_or("");
        safe(name)?;
        dialog.set_file_name(name).save_file().await
    }
    .ok_or_else(|| anyhow::anyhow!("Cancelada"))?;
    #[cfg(desktop)]
    let handle = if up && dir {
        dialog.pick_folder().await
    } else if up {
        dialog.pick_file().await
    } else {
        let name = remote.rsplit('/').next().unwrap_or("");
        safe(name)?;
        if dir {
            dialog.pick_folder().await
        } else {
            dialog.set_file_name(name).save_file().await
        }
    }
    .ok_or_else(|| anyhow::anyhow!("Cancelada"))?;
    let mut local = handle.path().to_owned();
    let mut path = remote.clone();
    if up {
        path = child(
            &remote,
            local
                .file_name()
                .and_then(|n| n.to_str())
                .ok_or_else(|| anyhow::anyhow!("Nombre inválido"))?,
        )?
    } else if dir && !cfg!(target_os = "ios") {
        local.push(remote.rsplit('/').next().unwrap_or(""))
    }
    let mut stack = vec![(local, path, dir)];
    while let Some((local, p, is_dir)) = stack.pop() {
        ensure!(!flag.load(Ordering::Relaxed), "Cancelada");
        let size = if up {
            let m = fs::symlink_metadata(&local).await?;
            ensure!(
                !m.is_symlink() && (m.is_dir() || m.is_file()),
                "Enlace local no permitido"
            );
            if is_dir {
                s.create_dir(p.as_str()).await?;
                let mut entries = fs::read_dir(&local).await?;
                while let Some(e) = entries.next_entry().await? {
                    let name = e
                        .file_name()
                        .into_string()
                        .map_err(|_| anyhow::anyhow!("Nombre inválido"))?;
                    stack.push((e.path(), child(&p, &name)?, e.file_type().await?.is_dir()))
                }
                continue;
            }
            m.len()
        } else {
            let m = s.symlink_metadata(p.as_str()).await?;
            ensure!(
                !m.is_symlink() && (m.is_dir() || m.is_regular()),
                "Enlace remoto no permitido"
            );
            if is_dir {
                fs::create_dir(&local).await?;
                for e in s.read_dir(p.as_str()).await? {
                    let n = e.file_name();
                    let name = n.as_str();
                    if matches!(name, "." | "..") {
                        continue;
                    }
                    safe(name)?;
                    stack.push((local.join(name), child(&p, name)?, e.metadata().is_dir()))
                }
                continue;
            }
            m.size
                .ok_or_else(|| anyhow::anyhow!("Falta tamaño remoto"))?
        };
        let mut last = 0;
        let mut progress = |done: u64| -> Result<()> {
            if done == 0 || done == size || done - last >= 262144 {
                app.emit(
                    &format!("progress-{job}"),
                    serde_json::json!({"local":local,"path":p,"size":size,"done":done}),
                )?;
                last = done
            }
            Ok(())
        };
        progress(0)?;
        if up {
            let src = fs::File::open(&local).await?;
            let dst = create(s, &p).await?;
            let result = stream(src, dst, flag, progress).await;
            if result.as_ref().ok() != Some(&size) {
                s.remove_file(p.as_str()).await?;
                result?;
                anyhow::bail!("Tamaño modificado")
            }
        } else {
            let src = s.open(p.as_str()).await?;
            let dst = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&local)
                .await?;
            let result = stream(src, dst, flag, progress).await;
            if result.as_ref().ok() != Some(&size) {
                fs::remove_file(&local).await?;
                result?;
                anyhow::bail!("Transferencia incompleta")
            }
        }
    }
    #[cfg(target_os = "android")]
    if !up {
        handle.commit()?;
    }
    #[cfg(target_os = "ios")]
    if !up {
        ensure!(!flag.load(Ordering::Relaxed), "Cancelada");
        tokio::task::spawn_blocking(move || handle.commit()).await??;
    }
    Ok(())
}
#[tauri::command]
pub async fn transfer(
    app: tauri::AppHandle,
    db: tauri::State<'_, Db>,
    sessions: tauri::State<'_, Sessions>,
    jobs: tauri::State<'_, Jobs>,
    id: String,
    job: String,
    path: String,
    up: bool,
    dir: bool,
) -> Reply<()> {
    let live = sessions.get(&id).map_err(err)?;
    let s = live.fs().await.map_err(err)?;
    let limit = load(&db.0.lock().unwrap()).map_err(err)?.settings.parallel;
    let flag = Arc::new(AtomicBool::new(false));
    {
        let mut map = jobs.0.lock().unwrap();
        if map.len() >= limit as usize {
            return Err("Límite simultáneo alcanzado".into());
        }
        map.insert(job.clone(), flag.clone());
    }
    let result = copy(&app, &job, s, path.clone(), up, dir, &flag).await;
    jobs.0.lock().unwrap().remove(&job);
    record(
        &db.0.lock().unwrap(),
        &live.host,
        &format!(
            "SFTP {} {} · {}",
            if up { "↑" } else { "↓" },
            path,
            if result.is_ok() {
                "Completada"
            } else if flag.load(Ordering::Relaxed) {
                "Cancelada"
            } else {
                "Fallida"
            }
        ),
    )
    .map_err(err)?;
    result.map_err(err)
}
#[tauri::command]
pub async fn local_transfer(
    app: tauri::AppHandle,
    db: tauri::State<'_, Db>,
    sessions: tauri::State<'_, Sessions>,
    jobs: tauri::State<'_, Jobs>,
    id: String,
    job: String,
    remote: String,
    local: String,
    up: bool,
    dir: bool,
) -> Reply<()> {
    let live = sessions.get(&id).map_err(err)?;
    let s = live.fs().await.map_err(err)?;
    let limit = load(&*crate::lock(&db.0).map_err(err)?)
        .map_err(err)?
        .settings
        .parallel;
    let flag = Arc::new(AtomicBool::new(false));
    {
        let mut map = crate::lock(&jobs.0).map_err(err)?;
        if map.len() >= limit as usize {
            return Err("Límite simultáneo alcanzado".into());
        }
        map.insert(job.clone(), flag.clone());
    }
    let result = copy_direct(&app, &job, s, remote.clone(), local, up, dir, &flag).await;
    if let Ok(mut map) = crate::lock(&jobs.0) {
        map.remove(&job);
    }
    let _ = crate::lock(&db.0).map(|c| {
        let _ = record(
            &c,
            &live.host,
            &format!(
                "SFTP {} {} · {}",
                if up { "↑" } else { "↓" },
                remote,
                if result.is_ok() {
                    "Completada"
                } else if flag.load(Ordering::Relaxed) {
                    "Cancelada"
                } else {
                    "Fallida"
                }
            ),
        );
    });
    result.map_err(err)
}

async fn copy_direct(
    app: &tauri::AppHandle,
    job: &str,
    s: &SftpSession,
    remote_base: String,
    local_base: String,
    up: bool,
    dir: bool,
    flag: &AtomicBool,
) -> Result<()> {
    valid(&remote_base)?;
    let mut local_path = std::path::PathBuf::from(&local_base);
    let mut remote_path = remote_base.clone();
    if up {
        let name = local_path
            .file_name()
            .and_then(|n| n.to_str())
            .ok_or_else(|| anyhow::anyhow!("Nombre local inválido"))?;
        remote_path = child(&remote_base, name)?;
    } else {
        let name = remote_path
            .rsplit('/')
            .next()
            .ok_or_else(|| anyhow::anyhow!("Nombre remoto inválido"))?;
        safe(name)?;
        local_path.push(name);
    }
    let mut stack = vec![(local_path, remote_path, dir)];
    while let Some((local, p, is_dir)) = stack.pop() {
        ensure!(!flag.load(Ordering::Relaxed), "Cancelada");
        let size = if up {
            let m = fs::symlink_metadata(&local).await?;
            ensure!(
                !m.is_symlink() && (m.is_dir() || m.is_file()),
                "Enlace local no permitido"
            );
            if is_dir {
                s.create_dir(p.as_str()).await?;
                let mut entries = fs::read_dir(&local).await?;
                while let Some(e) = entries.next_entry().await? {
                    let name = e
                        .file_name()
                        .into_string()
                        .map_err(|_| anyhow::anyhow!("Nombre inválido"))?;
                    stack.push((e.path(), child(&p, &name)?, e.file_type().await?.is_dir()))
                }
                continue;
            }
            m.len()
        } else {
            let m = s.symlink_metadata(p.as_str()).await?;
            ensure!(
                !m.is_symlink() && (m.is_dir() || m.is_regular()),
                "Enlace remoto no permitido"
            );
            if is_dir {
                fs::create_dir(&local).await?;
                for e in s.read_dir(p.as_str()).await? {
                    let n = e.file_name();
                    let name = n.as_str();
                    if matches!(name, "." | "..") {
                        continue;
                    }
                    safe(name)?;
                    stack.push((local.join(name), child(&p, name)?, e.metadata().is_dir()))
                }
                continue;
            }
            m.size
                .ok_or_else(|| anyhow::anyhow!("Falta tamaño remoto"))?
        };
        let mut last = 0;
        let mut progress = |done: u64| -> Result<()> {
            if done == 0 || done == size || done - last >= 262144 {
                app.emit(
                    &format!("progress-{job}"),
                    serde_json::json!({"local":local,"path":p,"size":size,"done":done}),
                )?;
                last = done
            }
            Ok(())
        };
        progress(0)?;
        if up {
            let src = fs::File::open(&local).await?;
            let dst = create(s, &p).await?;
            let result = stream(src, dst, flag, progress).await;
            if result.as_ref().ok() != Some(&size) {
                let _ = s.remove_file(p.as_str()).await;
                result?;
                anyhow::bail!("Tamaño modificado")
            }
        } else {
            let src = s.open(p.as_str()).await?;
            let dst = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&local)
                .await?;
            let result = stream(src, dst, flag, progress).await;
            if result.as_ref().ok() != Some(&size) {
                let _ = fs::remove_file(&local).await;
                result?;
                anyhow::bail!("Transferencia incompleta")
            }
        }
    }
    Ok(())
}

#[tokio::test]
async fn large() -> Result<()> {
    let f = AtomicBool::new(false);
    assert_eq!(
        stream(
            tokio::io::repeat(7).take(67108864),
            tokio::io::sink(),
            &f,
            |_| Ok(())
        )
        .await?,
        67108864
    );
    f.store(true, Ordering::Relaxed);
    assert!(
        stream(tokio::io::empty(), tokio::io::sink(), &f, |_| Ok(()))
            .await
            .is_err()
    );
    Ok(())
}
