use crate::{
    err,
    ssh::{Live, Sessions},
    Reply,
};
use anyhow::{ensure, Result};
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
    time::Duration,
};
use tauri::Emitter;
use tokio::{
    io::{copy_bidirectional, AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    sync::watch,
    time::timeout,
};
pub struct Route {
    pub target: String,
    pub port: u16,
    pub stop: watch::Sender<()>,
    probes: HashMap<u16, tokio::sync::oneshot::Sender<Reply<()>>>,
}
pub type Routes = Arc<Mutex<HashMap<(String, u16), Route>>>;
async fn socks(stream: &mut TcpStream) -> Result<Option<(String, u16)>> {
    ensure!(stream.read_u8().await? == 5, "Solo SOCKS5");
    let mut methods = vec![0; stream.read_u8().await? as usize];
    stream.read_exact(&mut methods).await?;
    ensure!(methods.contains(&0), "Método SOCKS incompatible");
    stream.write_all(&[5, 0]).await?;
    let mut header = [0; 4];
    if stream.read(&mut header[..1]).await? == 0 {
        return Ok(None);
    }
    stream.read_exact(&mut header[1..]).await?;
    ensure!(header[..3] == [5, 1, 0], "Solo SOCKS5 CONNECT");
    let host = match header[3] {
        1 => std::net::Ipv4Addr::from(stream.read_u32().await?).to_string(),
        4 => std::net::Ipv6Addr::from(stream.read_u128().await?).to_string(),
        3 => {
            let mut name = vec![0; stream.read_u8().await? as usize];
            stream.read_exact(&mut name).await?;
            String::from_utf8(name)?
        }
        _ => anyhow::bail!("Destino SOCKS inválido"),
    };
    Ok(Some((host, stream.read_u16().await?)))
}
async fn pipe(
    live: Arc<Live>,
    mut socket: TcpStream,
    dynamic: bool,
    target: String,
    port: u16,
) -> Result<()> {
    let src = socket.peer_addr()?;
    let (host, p) = if dynamic {
        match timeout(Duration::from_secs(20), socks(&mut socket)).await?? {
            Some(dest) => dest,
            None => return Ok(()),
        }
    } else {
        (target, port)
    };
    let ch = live
        .handle
        .channel_open_direct_tcpip(host, p.into(), "127.0.0.1", src.port().into())
        .await?;
    if dynamic {
        socket.write_all(&[5, 0, 0, 1, 127, 0, 0, 1, 0, 0]).await?
    }
    copy_bidirectional(&mut socket, &mut ch.into_stream()).await?;
    Ok(())
}
const LOOPBACK: &str = "127.0.0.1";
const LIMIT: Duration = Duration::from_secs(6);

fn validate(kind: &str, bind: u16, target: &str, port: u16) -> Reply<()> {
    if bind == 0 || port == 0 || !matches!(kind, "local" | "remote" | "dynamic") {
        return Err("Tipo de túnel o puerto inválido.".into());
    }
    if kind != "dynamic"
        && (target.is_empty()
            || target.len() > 253
            || !target
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b".-_".contains(&b))
                && target.parse::<std::net::Ipv6Addr>().is_err()
            || target
                .parse::<std::net::IpAddr>()
                .is_ok_and(|ip| ip.is_unspecified() || ip.is_multicast()))
    {
        return Err("Usa un nombre de equipo o una dirección IP válida, sin URL ni puerto.".into());
    }
    Ok(())
}

async fn local_target(target: &str, port: u16) -> Reply<()> {
    timeout(LIMIT, TcpStream::connect((target, port)))
        .await
        .map_err(|_| "Se agotó el tiempo al comprobar el destino desde tu equipo.")?
        .map_err(|e| format!("Tu equipo no pudo conectar con {target}:{port}. {e}"))?;
    Ok(())
}

async fn ssh_target(live: &Live, target: &str, port: u16) -> Reply<()> {
    let ch=timeout(LIMIT,live.handle.channel_open_direct_tcpip(target,u32::from(port),LOOPBACK,0)).await
 .map_err(|_|"Se agotó el tiempo al comprobar la conexión desde el servidor.")?
 .map_err(|e|format!("El servidor no pudo conectar con {target}:{port}. Comprueba el servicio y los permisos de reenvío SSH. {e}"))?;
    let _ = timeout(LIMIT, ch.close()).await;
    Ok(())
}

async fn check_socks(bind: u16) -> Result<()> {
    let mut socket = TcpStream::connect((LOOPBACK, bind)).await?;
    socket.write_all(&[5, 1, 0]).await?;
    let mut response = [0; 2];
    socket.read_exact(&mut response).await?;
    ensure!(response == [5, 0], "Respuesta SOCKS5 no válida");
    Ok(())
}

async fn handshake(bind: u16) -> Reply<()> {
    timeout(LIMIT, check_socks(bind))
        .await
        .map_err(|_| "El proxy SOCKS5 no respondió.")?
        .map_err(err)
}

async fn web(bind: u16, protocol: &str) -> Reply<(String, u16)> {
    if !matches!(protocol, "http" | "https") || bind == 0 {
        return Err("Protocolo web inválido.".into());
    }
    let url = format!("{protocol}://127.0.0.1:{bind}/");
    #[cfg(not(target_os = "android"))]
    let status = reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(LIMIT)
        .build().map_err(err)?
        .head(&url).send().await
        .map_err(|_| "Sin respuesta web válida. Comprueba el protocolo y, para HTTPS, el certificado de 127.0.0.1.")?
        .status().as_u16();
    #[cfg(target_os = "android")]
    let status = {
        let args = serde_json::json!([protocol, bind]);
        timeout(LIMIT, tokio::task::spawn_blocking(move || crate::platform_call("probeWeb", args)))
            .await.map_err(|_| "Tiempo de espera agotado.")?
            .map_err(err)?.map_err(|_| "Android no pudo comprobar la web. Revisa el protocolo y el certificado.")?
            .parse::<u16>().map_err(err)?
    };
    Ok((url, status))
}

#[tauri::command]
pub async fn check_tunnel(
    sessions: tauri::State<'_, Sessions>,
    id: String,
    kind: String,
    bind: u16,
    protocol: String,
    open: bool,
) -> Reply<String> {
    let live = sessions.get(&id).map_err(err)?;
    let key = (kind.clone(), bind);
    let (target, port, mut stop) = {
        let routes = crate::lock(&live.routes).map_err(err)?;
        let Some(route) = routes.get(&key) else {
            if !open && matches!(protocol.as_str(), "monitor" | "repair") {
                return Ok("missing".into());
            }
            return Err("El túnel ya no está activo.".into());
        };
        (route.target.clone(), route.port, route.stop.subscribe())
    };
    let active = stop.clone();
    let check = async {
        if !open && matches!(protocol.as_str(), "monitor" | "repair") {
            match kind.as_str() {
                "local" => test_forward(&live, bind).await?,
                "dynamic" => handshake(bind).await?,
                "remote" => {
                    local_target(&target, port).await?;
                    // Some servers permit reverse forwarding but forbid direct TCP
                    // channels. A denied probe is not evidence of a lost listener.
                    let channel = timeout(
                        LIMIT,
                        live.handle.channel_open_direct_tcpip(
                            LOOPBACK,
                            u32::from(bind),
                            LOOPBACK,
                            0,
                        ),
                    )
                    .await
                    .map_err(|_| "La escucha remota no respondió a tiempo.")?;
                    match channel {
                        Ok(ch) => {
                            let _ = timeout(LIMIT, ch.close()).await;
                        }
                        Err(russh::Error::ChannelOpenFailure(
                            russh::ChannelOpenFailure::ConnectFailed,
                        )) => {
                            if protocol == "repair" {
                                // Never cancel a working forward. Only re-request the
                                // exact loopback port following a second refusal.
                                timeout(LIMIT, live.handle.tcpip_forward(LOOPBACK, bind.into()))
                                    .await
                                    .map_err(|_| "Sin confirmación de la escucha remota.")?
                                    .map_err(|e| {
                                        format!("No se pudo reabrir el puerto remoto. {e}")
                                    })?;
                                ssh_target(&live, LOOPBACK, bind).await?;
                            } else {
                                return Err("El puerto remoto rechazó la conexión.".into());
                            }
                        }
                        Err(e) => {
                            return Err(format!("No se pudo verificar la escucha por SSH. {e}"))
                        }
                    }
                }
                _ => return Err("Tipo de túnel inválido.".into()),
            }
            return Ok("ok".into());
        }
        if protocol != "tcp" || open {
            if kind != "local" {
                return Err("Solo se pueden abrir webs de túneles locales.".into());
            }
            let (url, status) = web(bind, &protocol).await?;
            if open {
                if !matches!(active.has_changed(), Ok(false)) {
                    return Err("El túnel ya no está activo.".into());
                }
                #[cfg(target_os = "ios")]
                crate::ios_documents::open_url(url.clone()).await?;
                #[cfg(target_os = "android")]
                crate::platform_call("openRelease", serde_json::json!([url])).map_err(err)?;
                #[cfg(desktop)]
                {
                    let browser = if cfg!(windows) {
                        "explorer.exe"
                    } else if cfg!(target_os = "macos") {
                        "open"
                    } else {
                        "xdg-open"
                    };
                    std::process::Command::new(browser)
                        .arg(&url)
                        .spawn()
                        .map_err(err)?;
                }
            }
            return Ok(format!("{} {status} · {url}", protocol.to_uppercase()));
        }
        match kind.as_str() {
            "dynamic" => {
                handshake(bind).await?;
                Ok("SOCKS5 responde. No se probó ningún destino externo.".into())
            }
            "remote" => {
                local_target(&target, port).await?;
                ssh_target(&live, LOOPBACK, bind).await?;
                Ok("El destino local y la escucha remota aceptan TCP.".into())
            }
            "local" => {
                test_forward(&live, bind).await?;
                Ok("Conexión TCP establecida a través del túnel.".into())
            }
            _ => Err("Tipo de túnel inválido.".into()),
        }
    };
    tokio::select! {
        biased;
        _=stop.changed()=>Err("El túnel se cerró durante la prueba.".into()),
        result=check=>result
    }
}

// Match the locally generated probe to its accepted socket. TCP connect alone
// only confirms the listener, not the SSH channel to the destination.
async fn test_forward(live: &Live, bind: u16) -> Reply<()> {
    let socket = tokio::net::TcpSocket::new_v4().map_err(err)?;
    socket.bind(([127, 0, 0, 1], 0).into()).map_err(err)?;
    let source = socket.local_addr().map_err(err)?.port();
    let (tx, rx) = tokio::sync::oneshot::channel();
    let key = ("local".to_owned(), bind);
    {
        let mut routes = crate::lock(&live.routes).map_err(err)?;
        let route = routes.get_mut(&key).ok_or("Túnel cerrado.")?;
        route.probes.insert(source, tx);
    }
    let result = timeout(LIMIT, async {
        let _stream = socket
            .connect(([127, 0, 0, 1], bind).into())
            .await
            .map_err(err)?;
        rx.await
            .map_err(|_| "La prueba fue interrumpida.".to_owned())?
    })
    .await;
    if let Some(route) = crate::lock(&live.routes).map_err(err)?.get_mut(&key) {
        route.probes.remove(&source);
    }
    result.map_err(|_| "El destino no respondió a tiempo.")?
}

#[tauri::command]
pub async fn tunnel(
    app: tauri::AppHandle,
    sessions: tauri::State<'_, Sessions>,
    id: String,
    kind: String,
    bind: u16,
    target: String,
    port: u16,
    start: bool,
) -> Reply<()> {
    let live = sessions.get(&id).map_err(err)?;
    let key = (kind.clone(), bind);
    if bind == 0 || port == 0 || !matches!(kind.as_str(), "local" | "remote" | "dynamic") {
        return Err("Túnel inválido".into());
    }
    if !start {
        if kind == "remote" {
            live.handle
                .cancel_tcpip_forward("127.0.0.1", bind.into())
                .await
                .map_err(err)?
        }
        crate::lock(&live.routes).map_err(err)?.remove(&key);
        return Ok(());
    }
    validate(&kind, bind, &target, port)?;
    if kind == "local" {
        ssh_target(&live, &target, port).await?;
    }
    if kind == "remote" {
        local_target(&target, port).await?;
    }
    if sessions.get(&id).is_err() {
        return Err("Sesión cerrada durante la comprobación.".into());
    }
    let (stop, mut rx) = watch::channel(());
    let route = Route {
        target: target.clone(),
        port,
        stop,
        probes: HashMap::new(),
    };
    {
        let mut routes = crate::lock(&live.routes).map_err(err)?;
        if routes.contains_key(&key) {
            return Err("Túnel existente".into());
        }
        routes.insert(key.clone(), route);
    }
    if kind == "remote" {
        let request = timeout(LIMIT, live.handle.tcpip_forward(LOOPBACK, bind.into())).await;
        if !matches!(request, Ok(Ok(_))) {
            if request.is_err() {
                // The server may have accepted the request before the timeout.
                let _ = timeout(
                    LIMIT,
                    live.handle.cancel_tcpip_forward(LOOPBACK, bind.into()),
                )
                .await;
            }
            if let Ok(mut routes) = crate::lock(&live.routes) {
                routes.remove(&key);
            }
            return Err(format!("No se confirmó la escucha en 127.0.0.1:{bind}. Comprueba el puerto y los permisos de SSH."));
        }
    } else {
        let listener = match TcpListener::bind(("127.0.0.1", bind)).await {
            Ok(l) => l,
            Err(e) => {
                if let Ok(mut routes) = crate::lock(&live.routes) {
                    routes.remove(&key);
                }
                return Err(format!(
                    "No se pudo reservar 127.0.0.1:{bind} en tu equipo. {e}"
                ));
            }
        };
        let dynamic = kind == "dynamic";
        let owner = live.clone();
        let key_for_task = key.clone();
        tokio::spawn(async move {
            loop {
                let result =
                    tokio::select! {biased;_=rx.changed()=>break,result=listener.accept()=>result};
                let (socket, peer) = match result {
                    Ok(v) => v,
                    Err(e) => {
                        if let Ok(mut routes) = crate::lock(&owner.routes) {
                            routes.remove(&key_for_task);
                        }
                        let _ = app.emit("tunnel-ended", (&id, &kind, bind, e.to_string()));
                        break;
                    }
                };
                if !peer.ip().is_loopback() {
                    continue;
                }
                let probe = crate::lock(&owner.routes).ok().and_then(|mut routes| {
                    routes.get_mut(&key_for_task)?.probes.remove(&peer.port())
                });
                let mut cancel = rx.clone();
                let app = app.clone();
                let session = owner.clone();
                let host = target.clone();
                tokio::spawn(async move {
                    let work = async {
                        if let Some(done) = probe {
                            let result = ssh_target(&session, &host, port).await;
                            let _ = done.send(result);
                            return Ok(());
                        }
                        pipe(session, socket, dynamic, host, port).await
                    };
                    tokio::select! {_=cancel.changed()=>(),res=work=>if let Err(e)=res{let _=app.emit("tunnel-error",e.to_string());}}
                });
            }
        });
        if dynamic {
            if let Err(e) = handshake(bind).await {
                crate::lock(&live.routes).map_err(err)?.remove(&key);
                return Err(e);
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reject_invalid_targets() {
        for host in [
            "",
            "0.0.0.0",
            "::",
            "http://example.com",
            "x:123",
            "a b",
            "host\n",
        ] {
            assert!(validate("local", 8000, host, 80).is_err());
        }
        assert!(validate("local", 0, "localhost", 22).is_err());
        assert!(validate("remote", 7000, "::1", 80).is_ok());
        assert!(validate("dynamic", 1080, "", 1).is_ok());
    }

    #[tokio::test]
    async fn check_open_closed_and_occupied_ports() {
        let listener = TcpListener::bind((LOOPBACK, 0)).await.unwrap();
        let port = listener.local_addr().unwrap().port();
        assert!(local_target(LOOPBACK, port).await.is_ok());
        assert!(TcpListener::bind((LOOPBACK, port)).await.is_err());
        drop(listener);
        assert!(local_target(LOOPBACK, port).await.is_err());
    }

    #[tokio::test]
    async fn proxy_negotiate_without_destination() {
        let listener = TcpListener::bind((LOOPBACK, 0)).await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = async {
            let (mut socket, _) = listener.accept().await.unwrap();
            assert!(socks(&mut socket).await.unwrap().is_none());
        };
        let (result, _) = tokio::join!(handshake(port), server);
        assert!(result.is_ok());
    }

    #[cfg(desktop)]
    #[tokio::test]
    async fn web_checks_only_loopback_without_following_redirects() {
        let listener = TcpListener::bind((LOOPBACK, 0)).await.unwrap();
        let port = listener.local_addr().unwrap().port();
        assert!(web(port, "file").await.is_err());
        let server = async {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut buf = [0u8; 2048];
            let len = socket.read(&mut buf).await.unwrap();
            assert!(buf[..len].starts_with(b"HEAD / HTTP/"));
            socket
                .write_all(b"HTTP/1.1 302 Found\r\nLocation: /other\r\nContent-Length: 0\r\n\r\n")
                .await
                .unwrap();
        };
        let (response, _) = tokio::join!(web(port, "http"), server);
        assert_eq!(
            response.unwrap(),
            (format!("http://127.0.0.1:{port}/"), 302)
        );
    }
}
