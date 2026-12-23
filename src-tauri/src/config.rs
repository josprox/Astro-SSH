use crate::storage::Host;
use anyhow::{ensure, Result};
use uuid::Uuid;
pub fn parse(text: &str) -> Result<Vec<Host>> {
    let mut list: Vec<Host> = vec![];
    let mut current = None;
    for raw in text.lines() {
        let line = raw.split('#').next().unwrap_or("").trim();
        if line.is_empty() {
            continue;
        }
        let (key, rest) = line
            .split_once([' ', '\t', '='])
            .ok_or_else(|| anyhow::anyhow!("Directiva sin valor"))?;
        let value = rest.trim().trim_start_matches('=').trim().trim_matches('"');
        match key.to_lowercase().as_str() {
            "host" => {
                ensure!(
                    value.split_whitespace().count() == 1 && !value.contains(['*', '?', '!']),
                    "Solo se admiten alias literales individuales"
                );
                list.push(Host {
                    id: Uuid::new_v4().to_string(),
                    name: value.into(),
                    address: value.into(),
                    port: 22,
                    timeout: 20,
                    keepalive: 30,
                    icon: "server".into(),
                    color: "#49c4ac".into(),
                    ..Default::default()
                });
                current = list.last_mut()
            }
            "match" | "include" | "proxycommand" => {
                anyhow::bail!("Match, Include y ProxyCommand requieren revisión manual")
            }
            _ => {
                let h = current
                    .as_deref_mut()
                    .ok_or_else(|| anyhow::anyhow!("Falta bloque Host explícito"))?;
                match key.to_lowercase().as_str() {
                    "hostname" => h.address = value.into(),
                    "user" => h.user = value.into(),
                    "port" => h.port = value.parse()?,
                    "serveraliveinterval" => h.keepalive = value.parse()?,
                    "proxyjump" if value != "none" => {
                        anyhow::bail!("ProxyJump requiere un salto que FerroSH aún no admite")
                    }
                    "proxyjump" => (),
                    "identityfile" | "forwardagent" | "serveralivecountmax" => h
                        .description
                        .push_str(&format!("Pendiente de revisión: {key} {value}. ")),
                    _ => anyhow::bail!("Directiva no admitida: {key}"),
                }
            }
        }
    }
    ensure!(
        !list.is_empty() && list.iter().all(|h| !h.user.is_empty()),
        "Cada Host debe incluir User"
    );
    Ok(list)
}
#[test]
fn plain() {
    let h = parse("Host app\n HostName localhost\n Port 2222\n User test\n IdentityFile ~/.ssh/id")
        .unwrap();
    assert_eq!(h[0].port, 2222);
    assert!(h[0].identity.is_empty());
    assert!(parse("Host *\n User admin").is_err());
}
