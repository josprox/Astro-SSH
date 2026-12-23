use crate::Reply;
use anyhow::{ensure, Result};
use rusqlite::{Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use uuid::Uuid;

pub struct Db(pub Mutex<Connection>);
macro_rules! model {
 ($name:ident {$($field:ident:$ty:ty),*}) => {
 #[derive(Default,Clone,Serialize,Deserialize,Debug)]
 #[serde(deny_unknown_fields)]
 pub struct $name {$(pub $field:$ty),*}
 };
}
model!(Host {
    id: String,
    name: String,
    address: String,
    port: u16,
    user: String,
    group: String,
    tags: String,
    description: String,
    os: String,
    color: String,
    icon: String,
    identity: String,
    favorite: bool,
    timeout: u32,
    keepalive: u32
});
model!(Identity {
    id: String,
    name: String,
    kind: String
});
model!(Snippet {
    id: String,
    name: String,
    category: String,
    command: String
});
model!(Settings {
    theme: String,
    font: u16,
    lines: u32,
    limit: u32,
    parallel: u8
});
model!(Data{hosts:Vec<Host>,groups:Vec<String>,identities:Vec<Identity>,snippets:Vec<Snippet>,settings:Settings});
pub fn init(c: Connection) -> Result<Db> {
    let version: i32 = c.query_row("pragma user_version", [], |r| r.get(0))?;
    ensure!(version <= 2, "Base de datos de versión posterior");
    if version < 1 {
        c.execute_batch(include_str!("../migrations/001.sql"))?;
    }
    if version < 2 {
        c.execute_batch(include_str!("../migrations/002.sql"))?;
    }
    Ok(Db(Mutex::new(c)))
}
pub fn load(c: &Connection) -> Result<Data> {
    let body: Option<String> = c
        .query_row("select body from workspace", [], |r| r.get(0))
        .optional()?;
    Ok(match body {
        Some(s) => serde_json::from_str(&s)?,
        None => Data {
            settings: Settings {
                theme: "system".into(),
                font: 14,
                lines: 5000,
                limit: 2,
                parallel: 3,
            },
            ..Default::default()
        },
    })
}
pub fn validate(d: &Data) -> Result<()> {
    let mut ids = std::collections::HashSet::new();
    for (id, name) in d
        .hosts
        .iter()
        .map(|h| (&h.id, &h.name))
        .chain(d.identities.iter().map(|i| (&i.id, &i.name)))
        .chain(d.snippets.iter().map(|s| (&s.id, &s.name)))
    {
        ensure!(
            Uuid::parse_str(id).is_ok()
                && ids.insert(id)
                && !name.trim().is_empty()
                && name.len() < 512,
            "Nombre o identificador inválido o repetido"
        );
    }
    for i in &d.identities {
        ensure!(
            matches!(i.kind.as_str(), "password" | "key"),
            "Tipo de identidad inválido"
        )
    }
    for h in &d.hosts {
        ensure!(
            !h.address.is_empty()
                && h.address
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || ".-_:".contains(c))
                && h.port > 0
                && !h.user.trim().is_empty()
                && !h.user.contains(char::is_control)
                && (1..=120).contains(&h.timeout)
                && h.keepalive <= 3600,
            "Destino, usuario, puerto o tiempos inválidos"
        );
        ensure!(
            h.identity.is_empty() || d.identities.iter().any(|i| i.id == h.identity),
            "Identidad ausente o todavía en uso"
        );
        ensure!(
            h.group.is_empty() || d.groups.contains(&h.group),
            "Grupo en uso o desconocido"
        );
    }
    let s = &d.settings;
    ensure!(
        (10..=32).contains(&s.font)
            && s.lines <= 100000
            && (1..=16).contains(&s.limit)
            && (1..=8).contains(&s.parallel)
            && matches!(s.theme.as_str(), "dark" | "light" | "system"),
        "Preferencias fuera de rango"
    );
    Ok(())
}
pub fn save(c: &Connection, d: &Data) -> Result<()> {
    validate(d)?;
    c.execute(
        "insert into workspace values(1,?) on conflict(id) do update set body=excluded.body",
        [serde_json::to_string(d)?],
    )?;
    Ok(())
}
pub fn record(c: &Connection, host: &str, event: &str) -> Result<i64> {
    c.execute("insert into history(host,event) values(?,?)", (host, event))?;
    Ok(c.last_insert_rowid())
}
#[tauri::command]
pub fn snapshot(db: tauri::State<Db>) -> Reply<serde_json::Value> {
    crate::reply(|| {
        let c = db.0.lock().unwrap();
        let mut q = c.prepare(
            "select host,event,started,ended,id from history order by id desc limit 500",
        )?;
        let history=q.query_map([],|r|Ok(serde_json::json!({"id":r.get::<_,i64>(4)?,"host":r.get::<_,String>(0)?,"event":r.get::<_,String>(1)?,"started":r.get::<_,i64>(2)?,"ended":r.get::<_,Option<i64>>(3)?})))?.collect::<rusqlite::Result<Vec<_>>>()?;
        let mut q = c.prepare("select endpoint,fingerprint from known")?;
        let known = q
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(serde_json::json!({"data":load(&c)?,"history":history,"known":known}))
    })
}
#[tauri::command]
pub fn update(db: tauri::State<Db>, mut data: Data) -> Reply<()> {
    crate::reply(|| {
        let c = db.0.lock().unwrap();
        ensure!(
            serde_json::to_value(&load(&c)?.identities)? == serde_json::to_value(&data.identities)?,
            "Las identidades cambiaron, actualiza el inventario"
        );
        let stored = load(&c)?;
        for h in &mut data.hosts {
            h.os = stored
                .hosts
                .iter()
                .find(|v| v.id == h.id && v.address == h.address && v.port == h.port)
                .map(|v| v.os.clone())
                .unwrap_or_default();
        }
        save(&c, &data)
    })
}
#[tauri::command]
pub fn forget(db: tauri::State<Db>, endpoint: String) -> Reply<()> {
    crate::reply(|| {
        db.0.lock()
            .unwrap()
            .execute("delete from known where endpoint=?", [endpoint])?;
        Ok(())
    })
}
#[test]
fn persistence() -> Result<()> {
    let db = init(Connection::open_in_memory()?)?;
    let c = db.0.lock().unwrap();
    let mut d = load(&c)?;
    d.groups.push("Producción".into());
    save(&c, &d)?;
    d.hosts.push(Host::default());
    assert!(save(&c, &d).is_err());
    assert_eq!(load(&c)?.groups, ["Producción"]);
    Ok(())
}

#[test]
fn migration_preserves_workspace() -> Result<()> {
    let c = Connection::open_in_memory()?;
    c.execute_batch(include_str!("../migrations/001.sql"))?;
    let mut d = load(&c)?;
    d.groups.push("existing".into());
    save(&c, &d)?;
    let db = init(c)?;
    let c = db.0.lock().unwrap();
    assert_eq!(load(&c)?.groups, ["existing"]);
    assert_eq!(
        c.query_row("pragma user_version", [], |r| r.get::<_, i32>(0))?,
        2
    );
    Ok(())
}
