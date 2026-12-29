//! Fixed, read-only queries on a separate channel of an authenticated session.
use crate::{ssh::Sessions, Reply};
use russh::ChannelMsg;
use std::time::Duration;
use tokio::time::timeout;

const METRICS: &str = r#"
export LC_ALL=C
[ -r /proc/stat ] || exit 1
head -n 1 /proc/stat
awk '/^(MemTotal|MemAvailable):/ {print $1,$2}' /proc/meminfo
awk 'NR>2 {sub(/:/," "); if ($1!="lo") {rx+=$2; tx+=$10}} END {printf "net %.0f %.0f\n",rx,tx}' /proc/net/dev
df -Pk / | awk 'NR==2 {print "disk",$2,$3}'
awk '{print "time",$1}' /proc/uptime
"#;

const CONTAINERS: &str = r#"
export LC_ALL=C
for engine in docker podman pct qm; do
  if ! command -v "$engine" >/dev/null 2>&1; then
    echo "missing $engine"
    continue
  fi
  echo "begin $engine"
  if [ "$engine" = pct ] || [ "$engine" = qm ]; then
    "$engine" list </dev/null 2>&1
  elif [ "$engine" = docker ] && [ "$1" = once ]; then
    sudo -S -p '' -H docker ps -a --format '{{.ID}}|{{.Names}}|{{.Image}}|{{.Status}}' 2>&1
  elif [ "$engine" = docker ] && [ "$1" = sudo ]; then
    sudo -n -H docker ps -a --format '{{.ID}}|{{.Names}}|{{.Image}}|{{.Status}}' 2>&1
  else
    "$engine" ps -a --format '{{.ID}}|{{.Names}}|{{.Image}}|{{.Status}}' </dev/null 2>&1
  fi
  if [ "$?" = 0 ]; then echo "ok $engine"; else echo "error $engine"; fi
done
"#;

const MULTIPLEXERS: &str = r#"
export LC_ALL=C
for engine in tmux screen; do
  if ! command -v "$engine" >/dev/null 2>&1; then
    echo "missing $engine"
    continue
  fi
  echo "begin $engine"
  if [ "$engine" = tmux ]; then
    tmux -u list-sessions -F '#{session_id} #{session_attached} #{session_name}' 2>&1
  else
    screen -ls 2>&1
  fi
  if [ "$?" = 0 ]; then echo "ok $engine"; else echo "error $engine"; fi
done
"#;

#[derive(serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Query {
    Metrics,
    Containers,
    ContainersSudo,
    Multiplexers,
}

#[tauri::command]
pub async fn observe(
    s: tauri::State<'_, Sessions>,
    id: String,
    query: Query,
    password: Option<String>,
) -> Reply<String> {
    let password = password.map(zeroize::Zeroizing::new);
    let session = s.get(&id).map_err(crate::err)?;
    let elevated = matches!(query, Query::ContainersSudo);
    let (script, seconds, limit) = match query {
        Query::Metrics => (METRICS, 5, 8192),
        Query::Containers | Query::ContainersSudo => (CONTAINERS, 12, 512 * 1024),
        Query::Multiplexers => (MULTIPLEXERS, 6, 128 * 1024),
    };
    let mut command = format!("sh -c '{}'", script.replace('\'', "'\\''"));
    if let Some(secret) = &password {
        if !elevated || secret.is_empty() || secret.contains(['\r', '\n', '\0']) {
            return Err("Solicitud sudo inválida".into());
        }
        command.push_str(" astro once");
    } else if elevated {
        command.push_str(" astro sudo");
    }
    let mut channel = timeout(
        Duration::from_secs(4),
        session.handle.channel_open_session(),
    )
    .await
    .map_err(|_| "Tiempo agotado al abrir el canal SSH")?
    .map_err(crate::err)?;
    let result = timeout(Duration::from_secs(seconds), async {
        channel.exec(true, command).await.map_err(crate::err)?;
        // One explicit request only. Never put a password in argv or the interactive PTY.
        if let Some(secret) = &password {
            let input = zeroize::Zeroizing::new(format!("{}\n", secret.as_str()));
            channel.data(input.as_bytes()).await.map_err(crate::err)?;
            channel.eof().await.map_err(crate::err)?;
        }
        let mut output = Vec::new();
        while let Some(msg) = channel.wait().await {
            match msg {
                ChannelMsg::Data { data } => {
                    if output.len() + data.len() > limit {
                        return Err("La consulta superó el límite de datos".to_owned());
                    }
                    output.extend_from_slice(&data);
                }
                ChannelMsg::Failure => return Err("El servidor rechazó la consulta".to_owned()),
                ChannelMsg::Close | ChannelMsg::Eof => break,
                _ => {}
            }
        }
        Ok(String::from_utf8_lossy(&output).into_owned())
    })
    .await;
    let _ = timeout(Duration::from_secs(1), channel.close()).await;
    result.map_err(|_| "Tiempo de consulta agotado")?
}
