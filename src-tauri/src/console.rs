use crate::{storage::Host, Reply};
use serde::Deserialize;

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Engine {
    Docker,
    Podman,
    Pct,
    Qm,
    Tmux,
    Screen,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Destination {
    engine: Engine,
    id: String,
    address: String,
    user: String,
    port: u16,
    #[serde(default)]
    sudo: bool,
}

impl Destination {
    pub fn command(&self, host: &Host) -> Reply<String> {
        if self.address != host.address || self.port != host.port || self.user != host.user {
            return Err(
                "El destino SSH cambió. Vuelve a abrir el servidor y actualiza la lista.".into(),
            );
        }
        let cmd = command(&self.engine, &self.id)?;
        if self.sudo {
            if !matches!(self.engine, Engine::Docker) {
                return Err("Solo se permite sudo en Docker".into());
            }
            return Ok(format!("sudo -H {cmd}"));
        }
        Ok(cmd)
    }
}

// Only identifiers are interpolated. Display names and remote metadata never reach the shell.
fn command(engine: &Engine, id: &str) -> Reply<String> {
    let number = |s: &str| !s.is_empty() && s.len() <= 10 && s.bytes().all(|b| b.is_ascii_digit());
    let positive = number(id) && !id.starts_with('0');
    Ok(match engine {
        Engine::Docker | Engine::Podman
            if (12..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_hexdigit()) =>
        {
            let runtime = if matches!(engine, Engine::Docker) {
                "docker"
            } else {
                "podman"
            };
            format!("{runtime} exec -it -e TERM=xterm-256color {id} /bin/sh")
        }
        Engine::Pct if positive => format!("pct enter {id}"),
        Engine::Qm if positive => format!("qm terminal {id}"),
        Engine::Tmux if id.strip_prefix('$').is_some_and(number) => {
            format!("tmux -u attach-session -t '{id}'")
        }
        Engine::Screen if positive => format!("screen -U -x {id}."),
        _ => return Err("Identificador de consola inválido".into()),
    })
}

#[cfg(test)]
mod tests {
    use super::{command, Destination, Engine::*, Host};

    #[test]
    fn interactive_commands() {
        for engine in [Docker, Podman] {
            assert!(command(&engine, "deadbeef1234")
                .unwrap()
                .ends_with("deadbeef1234 /bin/sh"));
        }
        assert_eq!(command(&Pct, "103").unwrap(), "pct enter 103");
        assert_eq!(command(&Qm, "250").unwrap(), "qm terminal 250");
        assert_eq!(
            command(&Tmux, "$0").unwrap(),
            "tmux -u attach-session -t '$0'"
        );
        assert_eq!(command(&Screen, "42").unwrap(), "screen -U -x 42.");
    }

    #[test]
    fn invalid_destinations() {
        for id in [
            "",
            "-1",
            "10;id",
            "12\n",
            "1 2",
            "$1'",
            "0",
            "abc",
            "12345678901",
        ] {
            for engine in [Docker, Podman, Pct, Qm, Tmux, Screen] {
                assert!(command(&engine, id).is_err());
            }
        }
        let target = Destination {
            engine: Pct,
            id: "100".into(),
            address: "node".into(),
            user: "ana".into(),
            port: 22,
            sudo: false,
        };
        assert!(target.command(&Host::default()).is_err());
    }
}
