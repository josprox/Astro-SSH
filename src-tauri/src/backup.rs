#[cfg(target_os = "android")]
use crate::documents as rfd;
#[cfg(target_os = "ios")]
use crate::ios_documents as rfd;
use crate::{storage::*, vault, Reply};
use aes_gcm::{
    aead::{rand_core::RngCore, Aead, OsRng},
    Aes256Gcm, KeyInit, Nonce,
};
use anyhow::{ensure, Result};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    io::{Cursor, Read, Write},
    sync::Mutex,
};
use uuid::Uuid;
use zeroize::{Zeroize, Zeroizing};
const MAGIC: &[u8] = b"FERROSH1";
const MAX: u64 = 16 * 1024 * 1024;
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Package {
    version: u32,
    data: Data,
    #[serde(default, skip_serializing_if = "HashMap::is_empty")]
    secrets: HashMap<String, String>,
}
impl Drop for Package {
    fn drop(&mut self) {
        for v in self.secrets.values_mut() {
            v.zeroize()
        }
    }
}
#[derive(Default)]
pub struct Pending(Mutex<Option<Package>>);
fn cipher(pass: &str, salt: &[u8]) -> Result<Aes256Gcm> {
    let mut key = Zeroizing::new([0; 32]);
    let params = argon2::Params::new(65536, 3, 1, None)
        .map_err(crate::err)
        .map_err(anyhow::Error::msg)?;
    argon2::Argon2::new(argon2::Algorithm::Argon2id, argon2::Version::V0x13, params)
        .hash_password_into(pass.as_bytes(), salt, &mut *key)
        .map_err(|_| anyhow::anyhow!("Derivación fallida"))?;
    Ok(Aes256Gcm::new((&*key).into()))
}
fn seal(bytes: &[u8], pass: &str) -> Result<Vec<u8>> {
    ensure!(pass.chars().count() >= 12, "Usa 12 caracteres como mínimo");
    let mut header = [0; 36];
    header[..8].copy_from_slice(MAGIC);
    OsRng.fill_bytes(&mut header[8..]);
    let enc = cipher(pass, &header[8..24])?
        .encrypt(Nonce::from_slice(&header[24..]), bytes)
        .map_err(|_| anyhow::anyhow!("Error de cifrado"))?;
    Ok([header.to_vec(), enc].concat())
}
fn decode(bytes: &[u8], pass: &str) -> Result<Package> {
    let encrypted = bytes.starts_with(MAGIC);
    let plain = Zeroizing::new(if encrypted {
        ensure!(bytes.len() >= 52, "Archivo truncado");
        cipher(pass, &bytes[8..24])?
            .decrypt(Nonce::from_slice(&bytes[24..36]), &bytes[36..])
            .map_err(|_| anyhow::anyhow!("Contraseña incorrecta o copia alterada"))?
    } else if bytes.starts_with(b"PK") {
        let mut zip = zip::ZipArchive::new(Cursor::new(bytes))?;
        let mut buf = vec![];
        zip.by_name("ferrosh.json")?
            .take(MAX + 1)
            .read_to_end(&mut buf)?;
        buf
    } else {
        bytes.to_vec()
    });
    ensure!(plain.len() as u64 <= MAX, "Copia demasiado grande");
    let pkg: Package = serde_json::from_slice(&plain)?;
    ensure!(
        pkg.version == 1 && (encrypted || pkg.secrets.is_empty()),
        "Versión desconocida o secretos sin cifrar"
    );
    validate(&pkg.data)?;
    Ok(pkg)
}
#[tauri::command]
pub async fn export(
    db: tauri::State<'_, Db>,
    format: String,
    password: String,
    keys: bool,
    hosts: Vec<String>,
) -> Reply<()> {
    let pass = Zeroizing::new(password);
    crate::reply(|| {
        let mut data = load(&db.0.lock().unwrap())?;
        data.hosts.retain(|h| hosts.contains(&h.id));
        let mut p = Package {
            version: 1,
            data,
            secrets: HashMap::new(),
        };
        if format == "fsh" {
            for i in &p.data.identities {
                if i.kind == "password" || keys {
                    p.secrets.insert(
                        i.id.clone(),
                        vault::read(&db.0.lock().unwrap(), &i.id)?.to_string(),
                    );
                }
            }
        }
        let json = Zeroizing::new(serde_json::to_vec_pretty(&p)?);
        let out = match format.as_str() {
            "json" => json.to_vec(),
            "zip" => {
                let mut w = zip::ZipWriter::new(Cursor::new(vec![]));
                w.start_file("ferrosh.json", zip::write::SimpleFileOptions::default())?;
                w.write_all(&json)?;
                w.finish()?.into_inner()
            }
            "fsh" => seal(&json, &pass)?,
            _ => anyhow::bail!("Formato inválido"),
        };
        ensure!(out.len() as u64 <= MAX, "Copia demasiado grande");
        if let Some(path) = rfd::FileDialog::new()
            .set_file_name(format!("ferrosh.{format}"))
            .save_file()
        {
            let mut f = std::fs::OpenOptions::new()
                .create_new(true)
                .write(true)
                .open(&path)?;
            f.write_all(&out)?;
            f.sync_all()?;
            #[cfg(target_os = "android")]
            path.commit()?;
        } else {
            anyhow::bail!("Cancelada")
        }
        Ok(())
    })
}
#[tauri::command]
pub async fn preview(
    state: tauri::State<'_, Pending>,
    openssh: bool,
    password: String,
) -> Reply<serde_json::Value> {
    let pass = Zeroizing::new(password);
    crate::reply(|| {
        let path = rfd::FileDialog::new()
            .pick_file()
            .ok_or_else(|| anyhow::anyhow!("Cancelada"))?;
        let mut bytes = vec![];
        std::fs::File::open(path)?
            .take(MAX + 1)
            .read_to_end(&mut bytes)?;
        ensure!(bytes.len() as u64 <= MAX, "Copia demasiado grande");
        let p = if openssh {
            let mut data = load(
                &init(rusqlite::Connection::open_in_memory()?)?
                    .0
                    .lock()
                    .unwrap(),
            )?;
            data.hosts = crate::config::parse(std::str::from_utf8(&bytes)?)?;
            validate(&data)?;
            Package {
                version: 1,
                data,
                secrets: HashMap::new(),
            }
        } else {
            decode(&bytes, &pass)?
        };
        let view = serde_json::json!({"data":p.data,"count":p.secrets.len()});
        *state.0.lock().unwrap() = Some(p);
        Ok(view)
    })
}
#[tauri::command]
pub fn restore(
    state: tauri::State<Pending>,
    db: tauri::State<Db>,
    hosts: Option<Vec<String>>,
    settings: bool,
    extras: bool,
) -> Reply<()> {
    crate::reply(|| {
        let mut guard = state.0.lock().unwrap();
        let Some(ids) = hosts else {
            *guard = None;
            return Ok(());
        };
        let p = guard
            .as_ref()
            .ok_or_else(|| anyhow::anyhow!("Abre la copia de nuevo"))?;
        let c = db.0.lock().unwrap();
        let mut d = load(&c)?;
        let mut map = HashMap::new();
        let fresh = || Uuid::new_v4().to_string();
        if settings {
            d.settings = p.data.settings.clone()
        }
        if extras {
            for mut s in p.data.snippets.clone() {
                s.id = fresh();
                d.snippets.push(s)
            }
            for g in &p.data.groups {
                if !d.groups.contains(g) {
                    d.groups.push(g.clone())
                }
            }
        }
        for mut i in p.data.identities.clone() {
            if !extras
                && !p
                    .data
                    .hosts
                    .iter()
                    .any(|h| ids.contains(&h.id) && h.identity == i.id)
            {
                continue;
            }
            let id = fresh();
            map.insert(i.id.clone(), id.clone());
            i.id = id;
            if d.identities.iter().any(|v| v.name == i.name) {
                i.name.push_str(" (copia)")
            }
            d.identities.push(i)
        }
        for mut h in p.data.hosts.clone() {
            if ids.contains(&h.id) {
                if !h.group.is_empty() && !d.groups.contains(&h.group) {
                    d.groups.push(h.group.clone())
                }
                if d.hosts.iter().any(|v| v.name == h.name || v.id == h.id) {
                    h.name.push_str(" (copia)")
                }
                h.id = fresh();
                if !h.identity.is_empty() {
                    h.identity = map[&h.identity].clone()
                }
                d.hosts.push(h)
            }
        }
        let tx = c.unchecked_transaction()?;
        save(&tx, &d)?;
        let changes = map
            .iter()
            .filter_map(|(old, new)| p.secrets.get(old).map(|v| (new.as_str(), v.as_str())))
            .collect::<Vec<_>>();
        vault::commit(tx, &changes)?;
        *guard = None;
        Ok(())
    })
}
#[test]
fn roundtrip() -> Result<()> {
    let db = init(rusqlite::Connection::open_in_memory()?)?;
    let p = Package {
        version: 1,
        data: load(&db.0.lock().unwrap())?,
        secrets: HashMap::from([("id".into(), "dummy".into())]),
    };
    let raw = serde_json::to_vec(&p)?;
    assert!(decode(&raw, "").is_err());
    let mut b = seal(&raw, "testing-only")?;
    assert_eq!(decode(&b, "testing-only")?.secrets["id"], "dummy");
    b[45] ^= 1;
    assert!(decode(&b, "testing-only").is_err());
    Ok(())
}
