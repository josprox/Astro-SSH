//! Read-only identification on an authenticated, independent SSH channel.
use crate::{
    ssh::Verify,
    storage::{load, save, Db, Host},
};
use anyhow::Result;
use russh::{client::Handle, ChannelMsg};
use std::time::Duration;

fn parse(output: &str) -> Option<String> {
    for line in output.lines().map(str::trim) {
        let name = if let Some(id) = line.strip_prefix("ID=") {
            let id = id.trim_matches(['"', '\'']);
            if id.is_empty()
                || id.len() > 40
                || !id
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
            {
                continue;
            }
            match id {
                "ubuntu" => "Ubuntu",
                "debian" => "Debian",
                "alpine" => "Alpine",
                "arch" => "Arch Linux",
                "fedora" => "Fedora",
                "centos" => "CentOS",
                "rhel" => "Red Hat",
                "rocky" => "Rocky Linux",
                "almalinux" => "AlmaLinux",
                "linuxmint" => "Linux Mint",
                "opensuse-leap" | "opensuse-tumbleweed" => "openSUSE",
                other => other,
            }
        } else {
            match line {
                "Linux" | "FreeBSD" | "OpenBSD" | "NetBSD" | "SunOS" | "AIX" => line,
                "Darwin" => "macOS",
                s if s.starts_with("Microsoft Windows [")
                    || s.starts_with("MINGW")
                    || s.starts_with("CYGWIN") =>
                {
                    "Windows"
                }
                _ => continue,
            }
        };
        return Some(name.to_owned());
    }
    None
}

pub async fn detect(handle: &Handle<Verify>) -> Option<String> {
    tokio::time::timeout(Duration::from_millis(2500), async {
        // Never interpolate host data or source shell fragments from os-release.
        for command in ["cat /etc/os-release", "uname -s", "cmd.exe /c ver"] {
            let mut channel = handle.channel_open_session().await.ok()?;
            channel.exec(true, command).await.ok()?;
            let mut output = Vec::new();
            while let Some(msg) = channel.wait().await {
                match msg {
                    ChannelMsg::Data { data } => {
                        if output.len() + data.len() > 16384 {
                            return None;
                        }
                        output.extend_from_slice(&data)
                    }
                    ChannelMsg::Eof | ChannelMsg::Close => break,
                    ChannelMsg::Failure => return None,
                    _ => (),
                }
            }
            if let Some(label) = parse(&String::from_utf8_lossy(&output)) {
                return Some(label);
            }
        }
        None
    })
    .await
    .ok()
    .flatten()
}
pub fn remember(db: &Db, host: &Host, label: String) -> Result<()> {
    let c = db.0.lock().unwrap();
    let mut data = load(&c)?;
    if let Some(current) = data
        .hosts
        .iter_mut()
        .find(|v| v.id == host.id && v.address == host.address && v.port == host.port)
    {
        if current.os != label {
            current.os = label;
            save(&c, &data)?
        }
    }
    Ok(())
}
#[test]
fn labels() {
    assert_eq!(
        parse("NAME=Ubuntu\nID=\"ubuntu\"\nID_LIKE=debian").as_deref(),
        Some("Ubuntu")
    );
    assert_eq!(parse("Darwin\r\n").as_deref(), Some("macOS"));
    assert_eq!(
        parse("Microsoft Windows [Version 10.0]").as_deref(),
        Some("Windows")
    );
    assert_eq!(parse("ID_LIKE=ubuntu\nID=bad/name\nerror"), None);
}
