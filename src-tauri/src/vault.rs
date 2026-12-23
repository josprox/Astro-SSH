#[cfg(target_os = "android")]
use crate::keystore as keyring;
// Envelope encryption. Each identity has its own key in the OS keyring.
// Old password entries are still readable until explicitly updated.
use crate::credentials::entry;
use aes_gcm::{
    aead::{rand_core::RngCore, Aead, OsRng, Payload},
    Aes256Gcm, KeyInit, Nonce,
};
use anyhow::{Context, Result};
use rusqlite::{Connection, OptionalExtension, Transaction};
use zeroize::Zeroizing;

fn wrapping(id: &str) -> Result<keyring::Entry> {
    entry(&format!("sealed-{id}"))
}
fn cipher(raw: &[u8]) -> Result<Aes256Gcm> {
    Aes256Gcm::new_from_slice(raw).map_err(|_| anyhow::anyhow!("Clave del llavero dañada"))
}
fn existing(id: &str) -> Result<Aes256Gcm> {
    let bytes = Zeroizing::new(wrapping(id)?.get_secret().context(
        "No se pudo abrir la identidad. Desbloquea el llavero o restaura tu copia cifrada.",
    )?);
    cipher(&bytes)
}
fn open(c: &Aes256Gcm, id: &str, nonce: &[u8], body: &[u8]) -> Result<Zeroizing<String>> {
    anyhow::ensure!(nonce.len() == 12, "Registro de identidad incompleto");
    let clear = Zeroizing::new(
        c.decrypt(
            Nonce::from_slice(nonce),
            Payload {
                msg: body,
                aad: id.as_bytes(),
            },
        )
        .map_err(|_| {
            anyhow::anyhow!("No se pudo verificar la identidad. Restaura la copia cifrada.")
        })?,
    );
    Ok(Zeroizing::new(std::str::from_utf8(&clear)?.to_owned()))
}
pub fn read(db: &Connection, id: &str) -> Result<Zeroizing<String>> {
    let row = db
        .query_row(
            "SELECT nonce,ciphertext FROM sealed_credentials WHERE id=?",
            [id],
            |r| Ok((r.get::<_, Vec<u8>>(0)?, r.get::<_, Vec<u8>>(1)?)),
        )
        .optional()?;
    match row {
        Some((nonce, body)) => open(&existing(id)?, id, &nonce, &body),
        None => Ok(Zeroizing::new(entry(id)?.get_password().context(
            "Falta el secreto de esta identidad. Impórtalo de nuevo o revisa el llavero.",
        )?)),
    }
}
fn remove(e: keyring::Entry) -> Result<()> {
    match e.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.into()),
    }
}
pub fn forget(id: &str) -> Result<()> {
    remove(wrapping(id)?)?;
    remove(entry(id)?)
}
/// Install new keys only after validation. Roll back new keyring entries if SQL fails.
pub fn commit(tx: Transaction<'_>, changes: &[(&str, &str)]) -> Result<()> {
    let mut created = vec![];
    let result = (|| -> Result<()> {
        for &(id, value) in changes {
            let present = tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM sealed_credentials WHERE id=?)",
                [id],
                |r| r.get::<_, bool>(0),
            )?;
            let c = if present {
                existing(id)?
            } else {
                let mut key = Zeroizing::new([0u8; 32]);
                OsRng.fill_bytes(&mut *key);
                wrapping(id)?.set_secret(&*key).context(
                    "No se pudo guardar la clave de protección en el llavero del sistema.",
                )?;
                created.push(id);
                cipher(&*key)?
            };
            let mut nonce = [0; 12];
            OsRng.fill_bytes(&mut nonce);
            let body = c
                .encrypt(
                    Nonce::from_slice(&nonce),
                    Payload {
                        msg: value.as_bytes(),
                        aad: id.as_bytes(),
                    },
                )
                .map_err(|_| anyhow::anyhow!("No se pudo cifrar la identidad"))?;
            tx.execute(
                "INSERT OR REPLACE INTO sealed_credentials VALUES(?,?,?)",
                (id, &nonce[..], body),
            )?;
        }
        tx.commit()?;
        Ok(())
    })();
    if result.is_err() {
        for id in created {
            remove(wrapping(id)?)?
        }
    }
    result
}
#[test]
fn binding_and_integrity() -> Result<()> {
    let c = cipher(&[1; 32])?;
    let nonce = [2; 12];
    let mut body = c
        .encrypt(
            Nonce::from_slice(&nonce),
            Payload {
                msg: b"test",
                aad: b"id",
            },
        )
        .unwrap();
    assert_eq!(open(&c, "id", &nonce, &body)?.as_str(), "test");
    assert!(open(&c, "other", &nonce, &body).is_err());
    body[0] ^= 1;
    assert!(open(&c, "id", &nonce, &body).is_err());
    Ok(())
}

pub fn remove_legacy(id: &str) -> Result<()> {
    remove(entry(id)?)
}
