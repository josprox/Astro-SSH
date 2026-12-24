use crate::{
    err,
    ssh::{Live, Sessions},
    Reply,
};
use anyhow::{ensure, Result};
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};
use tauri::Emitter;
use tokio::{
    io::{copy_bidirectional, AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    sync::watch,
};
pub struct Route {
    pub target: String,
    pub port: u16,
    pub stop: watch::Sender<()>,
}
pub type Routes = Arc<Mutex<HashMap<(String, u16), Route>>>;
async fn socks(stream: &mut TcpStream) -> Result<(String, u16)> {
    ensure!(stream.read_u8().await? == 5, "Solo SOCKS5");
    let mut methods = vec![0; stream.read_u8().await? as usize];
    stream.read_exact(&mut methods).await?;
    ensure!(methods.contains(&0), "Método SOCKS incompatible");
    stream.write_all(&[5, 0]).await?;
    let mut header = [0; 4];
    stream.read_exact(&mut header).await?;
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
    Ok((host, stream.read_u16().await?))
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
        socks(&mut socket).await?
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
    let (stop, mut rx) = watch::channel(());
    let route = Route {
        target: target.clone(),
        port,
        stop,
    };
    {
        let mut routes = crate::lock(&live.routes).map_err(err)?;
        if routes.contains_key(&key) {
            return Err("Túnel existente".into());
        }
        routes.insert(key.clone(), route);
    }
    if kind == "remote" {
        if let Err(e) = live.handle.tcpip_forward("127.0.0.1", bind.into()).await {
            if let Ok(mut routes) = crate::lock(&live.routes) {
                routes.remove(&key);
            }
            return Err(err(e));
        }
    } else {
        let listener = match TcpListener::bind(("127.0.0.1", bind)).await {
            Ok(l) => l,
            Err(e) => {
                if let Ok(mut routes) = crate::lock(&live.routes) {
                    routes.remove(&key);
                }
                return Err(err(e));
            }
        };
        tokio::spawn(async move {
            loop {
                tokio::select! {
                _=rx.changed()=>break,
                result=listener.accept()=>{
                let (socket,_)=match result{Ok(v)=>v,Err(e)=>{let _=app.emit("tunnel-error",e.to_string());break}};
                let mut cancel=rx.clone();let app=app.clone();
                let work=pipe(live.clone(),socket,kind=="dynamic",target.clone(),port);
                tokio::spawn(async move{tokio::select!{_=cancel.changed()=>(),res=work=>if let Err(e)=res{let _=app.emit("tunnel-error",e.to_string());}}});
                }
                }
            }
        });
    }
    Ok(())
}
