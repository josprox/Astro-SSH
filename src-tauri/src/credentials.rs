#[cfg(target_os = "android")]
use crate::documents as rfd;
#[cfg(target_os = "ios")]
use crate::ios_documents as rfd;
#[cfg(target_os = "android")]
use crate::keystore as keyring;
use crate::{storage::*, vault, Reply};
use anyhow::{ensure, Result};
use russh::keys::{
    decode_secret_key,
    ssh_key::{Algorithm, LineEnding, PrivateKey},
};
use std::{io::Read, sync::Mutex};
use uuid::Uuid;
use zeroize::Zeroizing;

pub fn entry(id: &str) -> Result<keyring::Entry> {
    Ok(keyring::Entry::new("app.ferrosh.desktop", id)?)
}
#[derive(Default)]
pub struct Selection(Mutex<Option<(String, Zeroizing<String>)>>);

pub fn inspect(pem: &str) -> Result<(&'static str, bool)> {
    let first = pem
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or_default();
    let format = if first.starts_with("PuTTY-User-Key-File-3:") {
        "PuTTY · PPK 3"
    } else if first.starts_with("PuTTY-User-Key-File-2:") {
        "PuTTY · PPK 2"
    } else if first == "-----BEGIN OPENSSH PRIVATE KEY-----" {
        "OpenSSH"
    } else if first.starts_with("-----BEGIN ") && first.ends_with("PRIVATE KEY-----") {
        "PEM"
    } else if first.starts_with("ssh-") || first.contains("PUBLIC KEY") {
        anyhow::bail!(
            "Elegiste una clave pública. Selecciona el archivo privado que le corresponde."
        )
    } else {
        anyhow::bail!(
            "Formato no reconocido. Selecciona una clave privada PuTTY (.ppk), OpenSSH o PEM."
        )
    };
    let locked = pem.lines().any(|l| {
        l.starts_with("Encryption: ") && l != "Encryption: none"
            || l.starts_with("Proc-Type: 4,ENCRYPTED")
            || l.starts_with("-----BEGIN ENCRYPTED PRIVATE KEY")
    }) || (format == "OpenSSH"
        && PrivateKey::from_openssh(pem).is_ok_and(|k| k.is_encrypted()));
    Ok((format, locked))
}
#[tauri::command]
pub async fn pick_key(selection: tauri::State<'_, Selection>) -> Reply<Option<serde_json::Value>> {
    #[cfg(target_os = "ios")]
    let selection_result = tokio::task::spawn_blocking(|| rfd::Document::pick(false, 65536))
        .await.map_err(crate::err)?.map_err(crate::err)?;
    #[cfg(not(target_os = "ios"))]
    let selection_result = rfd::AsyncFileDialog::new()
        .set_title("Seleccionar clave privada SSH")
        .pick_file()
        .await;
    let Some(handle) = selection_result else {
        return Ok(None);
    };
    let (token, text, info) = tokio::task::spawn_blocking(move || {
        crate::reply(|| {
            let path = handle.path();
            let mut bytes = Zeroizing::new(Vec::new());
            std::fs::File::open(path)?
                .take(65537)
                .read_to_end(&mut bytes)?;
            ensure!(
                bytes.len() <= 65536,
                "La clave supera 64 KiB. Selecciona solo el archivo de clave privada."
            );
            let text = std::str::from_utf8(&bytes)
                .map_err(|_| anyhow::anyhow!("El archivo no es una clave de texto válida."))?
                .trim_start_matches('\u{feff}');
            let text = Zeroizing::new(text.replace("\r\n", "\n"));
            let (format, locked) = inspect(&text)?;
            let token = Uuid::new_v4().to_string();
            let info = serde_json::json!({"token":token,"name":handle.file_name(),"format":format,"locked":locked});
            Ok((token, text, info))
        })
    })
    .await
    .map_err(crate::err)??;
    *crate::lock(&selection.0).map_err(crate::err)? = Some((token, text));
    Ok(Some(info))
}
#[tauri::command]
pub fn discard_key(selection: tauri::State<Selection>, token: String) {
    if let Ok(mut slot) = crate::lock(&selection.0) {
        if slot.as_ref().is_some_and(|(id, _)| id == &token) {
            *slot = None
        }
    }
}
pub fn key(raw: &str) -> Result<PrivateKey> {
    let (pass, pem) = raw
        .split_once('\n')
        .ok_or_else(|| anyhow::anyhow!("Clave inválida"))?;
    decode_secret_key(pem, (!pass.is_empty()).then_some(pass)).map_err(|_| {
        anyhow::anyhow!(
            "No se pudo abrir la clave. Comprueba la frase de acceso y el formato del archivo."
        )
    })
}
#[tauri::command]
pub async fn identity(
    db: tauri::State<'_, Db>,
    selection: tauri::State<'_, Selection>,
    token: Option<String>,
    host: Option<String>,
    mut item: Identity,
    action: String,
    password: String,
) -> Reply<String> {
    let pass = Zeroizing::new(password);
    crate::reply(|| {
        let mut d = load(&*crate::lock(&db.0)?)?;
        let old = d.identities.iter().find(|i| i.id == item.id).cloned();
        let mut public = String::new();
        let replacing = old.is_some() && action != "duplicate";
        let secret = match action.as_str() {
            "delete" => None,
            "duplicate" => {
                item.kind = old
                    .as_ref()
                    .ok_or_else(|| anyhow::anyhow!("Identidad desconocida"))?
                    .kind
                    .clone();
                let v = vault::read(&*crate::lock(&db.0)?, &item.id)?;
                item.id.clear();
                Some(v)
            }
            "generate" | "import" => {
                ensure!(!pass.contains('\n'), "Frase inválida");
                item.kind = "key".into();
                let pem = if action == "generate" {
                    let k = PrivateKey::random(&mut rand::rng(), Algorithm::Ed25519)?;
                    let k = if pass.is_empty() {
                        k
                    } else {
                        k.encrypt(&mut rand::rng(), pass.as_bytes())?
                    };
                    k.to_openssh(LineEnding::LF)?
                } else {
                    let slot = crate::lock(&selection.0)?;
                    let (_, pem) = slot
                        .as_ref()
                        .filter(|(id, _)| Some(id) == token.as_ref())
                        .ok_or_else(|| {
                            anyhow::anyhow!("Vuelve a seleccionar el archivo de clave.")
                        })?;
                    let (_, locked) = inspect(pem)?;
                    ensure!(
                        !locked || !pass.is_empty(),
                        "Esta clave requiere su frase de acceso."
                    );
                    pem.clone()
                };
                let v = Zeroizing::new(format!("{}\n{}", pass.as_str(), pem.as_str()));
                public = key(&v)?.public_key().to_openssh()?;
                Some(v)
            }
            "public" => {
                ensure!(old.is_some_and(|i| i.kind == "key"), "Clave desconocida");
                return Ok(key(&vault::read(&*crate::lock(&db.0)?, &item.id)?)?
                    .public_key()
                    .to_openssh()?);
            }
            "save" if !pass.is_empty() => {
                item.kind = "password".into();
                Some(pass)
            }
            "save" if old.is_some() => {
                item.kind = old.unwrap().kind;
                None
            }
            _ => anyhow::bail!("Falta la contraseña"),
        };
        let mut c = crate::lock(&db.0)?;
        d = load(&c)?;
        if item.id.is_empty() {
            item.id = Uuid::new_v4().to_string();
            d.identities.push(item.clone())
        } else {
            let pos = d
                .identities
                .iter()
                .position(|i| i.id == item.id)
                .ok_or_else(|| anyhow::anyhow!("Identidad desconocida"))?;
            if action == "delete" {
                d.identities.remove(pos);
            } else {
                d.identities[pos] = item.clone()
            }
        }
        if let Some(host_id) = host {
            let target = d
                .hosts
                .iter_mut()
                .find(|h| h.id == host_id)
                .ok_or_else(|| anyhow::anyhow!("El servidor ya no existe"))?;
            target.identity = item.id.clone();
        }
        validate(&d)?;
        let tx = c.transaction()?;
        save(&tx, &d)?;
        if action == "delete" {
            tx.execute("DELETE FROM sealed_credentials WHERE id=?", [&item.id])?;
            tx.commit()?;
            vault::forget(&item.id)?;
        } else if let Some(raw) = secret {
            vault::commit(tx, &[(&item.id, &raw)])?;
            if replacing {
                vault::remove_legacy(&item.id)?;
            }
        } else {
            tx.commit()?;
        }
        if let Some(id) = token {
            discard_key(selection, id)
        }
        Ok(public)
    })
}
#[test]
fn file_types() {
    assert!(inspect("ssh-ed25519 AAAA").is_err());
    assert!(
        inspect("PuTTY-User-Key-File-3: ssh-rsa\r\nEncryption: aes256-cbc\r\n")
            .unwrap()
            .1
    );
    assert!(
        !inspect("PuTTY-User-Key-File-2: ssh-rsa\nEncryption: none")
            .unwrap()
            .1
    )
}
