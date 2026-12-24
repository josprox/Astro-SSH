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
        let directive = key.to_lowercase();
        match directive.as_str() {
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
            "match" | "include" => {
                if let Some(h) = current.as_deref_mut() {
                    h.description
                        .push_str(&format!("Pendiente de revisión: {key} {value}. "));
                }
            }
            _ => {
                let h = current
                    .as_deref_mut()
                    .ok_or_else(|| anyhow::anyhow!("Falta bloque Host explícito"))?;
                match directive.as_str() {
                    "hostname" => h.address = value.into(),
                    "user" => h.user = value.into(),
                    "port" => h.port = value.parse()?,
                    "serveraliveinterval" => h.keepalive = value.parse()?,
                    "proxyjump" if value != "none" => h
                        .description
                        .push_str(&format!("[ProxyJump: {value}] ")),
                    "proxyjump" => (),
                    "proxycommand" | "localforward" | "remoteforward" | "dynamicforward" => h
                        .description
                        .push_str(&format!("Pendiente de revisión ({key}): {value}. ")),
                    "identityfile" | "forwardagent" | "serveralivecountmax" => h
                        .description
                        .push_str(&format!("Pendiente de revisión: {key} {value}. ")),
                    _ => h
                        .description
                        .push_str(&format!("Directiva omitida: {key} {value}. ")),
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

#[test]
fn preserves_proxyjump_and_forwards() {
    let cfg = "\
Host api
  HostName 10.0.0.10
  User deploy
  Port 2200
  ProxyJump bastion.example.com
  LocalForward 5432 localhost:5432
  Include ~/.ssh/conf.d/*
  ServerAliveInterval 15
";
    let hosts = parse(cfg).unwrap();
    assert_eq!(hosts.len(), 1);
    assert_eq!(hosts[0].address, "10.0.0.10");
    assert_eq!(hosts[0].port, 2200);
    assert_eq!(hosts[0].keepalive, 15);
    assert!(hosts[0].description.contains("[ProxyJump: bastion.example.com]"));
    assert!(hosts[0].description.contains("LocalForward"));
    assert!(hosts[0].description.contains("Include"));
}
