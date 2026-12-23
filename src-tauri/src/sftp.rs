use crate::{
    err,
    ssh::{Live, Sessions},
    storage::*,
    Reply,
};
use anyhow::{ensure, Result};
use russh_sftp::{
    client::SftpSession,
    protocol::{FileAttributes, OpenFlags as F},
};
use serde_json::{json, Value};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
impl Live {
    pub async fn fs(&self) -> Result<&SftpSession> {
        self.sftp
            .get_or_try_init(|| async {
                let ch = self.handle.channel_open_session().await?;
                ch.request_subsystem(true, "sftp").await?;
                let fs = SftpSession::new(ch.into_stream()).await?;
                fs.set_timeout(30);
                Ok(fs)
            })
            .await
    }
}
pub fn valid(p: &str) -> Result<()> {
    ensure!(
        p.starts_with('/')
            && !p.contains(['\0', '\\'])
            && !p.split('/').any(|n| matches!(n, ".." | ".")),
        "Ruta inválida"
    );
    Ok(())
}
pub fn child(p: &str, n: &str) -> Result<String> {
    ensure!(
        !n.is_empty() && !n.contains(['/', '\\', '\0']) && !matches!(n, "." | ".."),
        "Nombre de archivo inválido"
    );
    Ok(format!("{}/{}", p.trim_end_matches('/'), n))
}
pub async fn create(fs: &SftpSession, path: &str) -> Result<russh_sftp::client::fs::File> {
    Ok(fs
        .open_with_flags(path, F::WRITE | F::CREATE | F::EXCLUDE)
        .await?)
}
async fn read(fs: &SftpSession, p: &str, limit: u64) -> Result<String> {
    let mut buf = Vec::new();
    fs.open(p)
        .await?
        .take(limit + 1)
        .read_to_end(&mut buf)
        .await?;
    ensure!(
        buf.len() as u64 <= limit && !buf.contains(&0),
        "Archivo binario o demasiado grande"
    );
    Ok(String::from_utf8(buf)?)
}
#[derive(serde::Deserialize)]
pub struct Request {
    op: String,
    path: String,
    target: Option<String>,
    body: Option<String>,
    original: Option<String>,
}
#[tauri::command]
pub async fn remote(
    s: tauri::State<'_, Sessions>,
    db: tauri::State<'_, Db>,
    id: String,
    request: Request,
) -> Reply<Value> {
    let live = s.get(&id).map_err(err)?;
    let limit = load(&db.0.lock().unwrap()).map_err(err)?.settings.limit as u64 * 1048576;
    run(live.fs().await.map_err(err)?, request, limit)
        .await
        .map_err(err)
}
pub async fn run(fs: &SftpSession, r: Request, limit: u64) -> Result<Value> {
    let p = r.path.as_str();
    if p != "." {
        valid(p)?
    } else {
        ensure!(r.op == "list", "Ruta inválida")
    }
    let t = r.target.as_deref().unwrap_or("");
    if matches!(r.op.as_str(), "move" | "copy") {
        valid(t)?
    }
    ensure!(p != "/" || r.op == "list", "Operación sobre raíz denegada");
    match r.op.as_str() {
        "list" => {
            let path = fs.canonicalize(p).await?;
            valid(&path)?;
            let mut files = vec![];
            for f in fs.read_dir(path.as_str()).await? {
                let m = f.metadata();
                let n = f.file_name();
                let name = n.as_str();
                if matches!(name, "." | "..") {
                    continue;
                }
                files.push(json!({"path":child(&path,name)?,"name":name,"dir":m.is_dir(),"link":m.is_symlink(),"size":m.size,"uid":m.uid,"gid":m.gid,"mode":m.permissions.map(|v|format!("{:03o}",v&0o7777)),"time":m.mtime}));
            }
            return Ok(json!({"path":path,"files":files}));
        }
        "mkdir" => fs.create_dir(p).await?,
        "new" => create(fs, p).await?.shutdown().await?,
        "move" => {
            ensure!(!fs.try_exists(t).await?, "Destino ocupado");
            fs.rename(p, t).await?
        }
        "copy" => {
            let mut src = fs.open(p).await?;
            let mut out = create(fs, t).await?;
            tokio::io::copy(&mut src, &mut out).await?;
            out.shutdown().await?
        }
        "delete" => {
            if fs.symlink_metadata(p).await?.is_dir() {
                fs.remove_dir(p).await?
            } else {
                fs.remove_file(p).await?
            }
        }
        "chmod" => {
            let mode = u32::from_str_radix(t, 8)?;
            ensure!(mode <= 0o777, "Permisos inválidos");
            fs.set_metadata(
                p,
                FileAttributes {
                    permissions: Some(mode),
                    ..FileAttributes::empty()
                },
            )
            .await?
        }
        "read" => return Ok(json!(read(fs, p, limit).await?)),
        "save" => {
            let text = r.body.unwrap_or_default();
            ensure!(text.len() as u64 <= limit, "Excede el límite del editor");
            if let Some(previous) = r.original {
                ensure!(
                    fs.symlink_metadata(p).await?.is_regular(),
                    "Solo archivos regulares"
                );
                ensure!(read(fs, p, limit).await? == previous, "CONFLICT");
                let tmp = format!("{p}.{}.tmp", uuid::Uuid::new_v4());
                let mut f = create(fs, &tmp).await?;
                let result: Result<()> = async {
                    let mode = fs.metadata(p).await?.permissions.unwrap_or(0o600) & 0o777;
                    fs.set_metadata(
                        tmp.as_str(),
                        FileAttributes {
                            permissions: Some(mode),
                            ..FileAttributes::empty()
                        },
                    )
                    .await?;
                    f.write_all(text.as_bytes()).await?;
                    f.shutdown().await?;
                    ensure!(read(fs, p, limit).await? == previous, "CONFLICT");
                    ensure!(
                        fs.posix_rename(tmp.as_str(), p).await?,
                        "Servidor sin sustitución atómica. Usa Guardar como"
                    );
                    Ok(())
                }
                .await;
                if result.is_err() {
                    let _ = fs.remove_file(tmp.as_str()).await;
                }
                result?;
            } else {
                let mut f = create(fs, p).await?;
                f.write_all(text.as_bytes()).await?;
                f.shutdown().await?
            }
        }
        _ => anyhow::bail!("Operación desconocida"),
    };
    Ok(Value::Null)
}
#[test]
fn paths() {
    assert!(valid("/etc/../home").is_err());
    assert!(child("/", "a/b").is_err());
    assert_eq!(child("/", "a").unwrap(), "/a");
}
