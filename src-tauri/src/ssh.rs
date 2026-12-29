use crate::{credentials, storage::*, Reply};
use anyhow::{ensure, Result};
use rusqlite::OptionalExtension;
use russh::{client, keys::*, ChannelMsg};
use russh_sftp::client::SftpSession;
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
    time::Duration,
};
use tauri::{Emitter, Manager};
use tokio::sync::{mpsc, OnceCell};

use crate::forward::Routes;
pub struct Verify {
    routes: Routes,
    expected: Option<String>,
    seen: Arc<Mutex<String>>,
}
impl client::Handler for Verify {
    type Error = russh::Error;
    async fn server_channel_open_forwarded_tcpip(
        &mut self,
        ch: russh::Channel<client::Msg>,
        address: &str,
        port: u32,
        origin: &str,
        _: u32,
        reply: client::ChannelOpenHandle,
        _: &mut client::Session,
    ) -> Result<(), Self::Error> {
        if address != "127.0.0.1" || port > 65535
            || !origin.parse::<std::net::IpAddr>().is_ok_and(|ip| ip.is_loopback()) {
            return Ok(());
        }
        let rule = self
            .routes
            .lock()
            .unwrap()
            .get(&("remote".into(), port as u16))
            .map(|r| (r.target.clone(), r.port, r.stop.subscribe()));
        if let Some((host, p, mut stop)) = rule {
            tokio::spawn(async move {
                tokio::select! {
                _=stop.changed()=>(),
                _=async move{if let Ok(mut socket)=tokio::net::TcpStream::connect((host,p)).await{reply.accept().await;let _=tokio::io::copy_bidirectional(&mut socket,&mut ch.into_stream()).await;}}=>()
                }
            });
        }
        Ok(())
    }
    async fn check_server_key(&mut self, k: &PublicKeyOrCertificate) -> Result<bool, Self::Error> {
        let fp = k
            .public_key()
            .fingerprint(ssh_key::HashAlg::Sha256)
            .to_string();
        *self.seen.lock().unwrap() = fp.clone();
        Ok(self.expected.as_ref() == Some(&fp))
    }
}
pub struct Live {
    pub routes: Routes,
    pub handle: client::Handle<Verify>,
    pub sftp: OnceCell<SftpSession>,
    input: mpsc::Sender<Action>,
    pub host: String,
}
enum Action {
    Bytes(String),
    Resize(u32, u32),
    Close,
}
#[derive(Default)]
pub struct Sessions(pub Mutex<HashMap<String, Arc<Live>>>);
impl Sessions {
    pub fn get(&self, id: &str) -> Result<Arc<Live>> {
        self.0
            .lock()
            .unwrap()
            .get(id)
            .cloned()
            .ok_or_else(|| anyhow::anyhow!("Sesión cerrada"))
    }
}
#[cfg(test)]
pub async fn login(
    db: &Db,
    h: &Host,
    accept: Option<String>,
) -> Result<(client::Handle<Verify>, Routes)> {
    login_with_progress(db, h, accept, || {}).await
}
async fn login_with_progress(
    db: &Db,
    h: &Host,
    accept: Option<String>,
    verified: impl Fn(),
) -> Result<(client::Handle<Verify>, Routes)> {
    let endpoint = format!("[{}]:{}", h.address.to_lowercase(), h.port);
    let known: Option<String> =
        db.0.lock()
            .unwrap()
            .query_row(
                "select fingerprint from known where endpoint=?",
                [&endpoint],
                |r| r.get(0),
            )
            .optional()?;
    let seen = Arc::new(Mutex::new(String::new()));
    let routes = Routes::default();
    let handler = Verify {
        routes: routes.clone(),
        expected: known.clone().or(accept.clone()),
        seen: seen.clone(),
    };
    let mut cfg = client::Config::default();
    cfg.keepalive_interval = (h.keepalive > 0).then(|| Duration::from_secs(h.keepalive.into()));
    let mut handle = match client::connect(Arc::new(cfg), (h.address.as_str(), h.port), handler)
        .await
    {
        Ok(v) => v,
        Err(e) => {
            let fp = seen.lock().unwrap().clone();
            if !fp.is_empty() && known.as_ref() != Some(&fp) {
                if let Some(prev) = known {
                    anyhow::bail!("¡Clave cambiada! {endpoint}\nAnterior {prev}\nRecibida {fp}\nConexión bloqueada. Verifica la clave por otro medio.")
                }
                anyhow::bail!("VERIFY|{endpoint}|{fp}")
            }
            return Err(e.into());
        }
    };
    {
        let c = db.0.lock().unwrap();
        let fp = seen.lock().unwrap().clone();
        ensure!(!fp.is_empty(), "Falta clave del servidor");
        if known.is_none() {
            ensure!(accept == Some(fp.clone()), "Falta aprobación");
            c.execute("insert or ignore into known values(?,?)", (&endpoint, &fp))?;
        }
        ensure!(
            c.query_row(
                "select fingerprint from known where endpoint=?",
                [&endpoint],
                |r| r.get::<_, String>(0)
            )? == fp,
            "Clave modificada"
        );
    }
    verified();
    let user = h.user.as_str();
    let ok = if h.identity.is_empty() {
        #[cfg(mobile)]
        anyhow::bail!("Selecciona una clave SSH o una contraseña. AstroSSH móvil requiere una identidad asignada.");
        #[cfg(desktop)]
        {
            #[cfg(windows)]
            let mut agent =
                agent::client::AgentClient::connect_named_pipe(r"\\.\pipe\openssh-ssh-agent")
                    .await?;
            #[cfg(unix)]
            let mut agent = agent::client::AgentClient::connect_env().await?;
            let mut success = false;
            let hash = handle.best_supported_rsa_hash().await?.flatten();
            for id in agent.request_identities().await? {
                if let agent::AgentIdentity::PublicKey { key, .. } = id {
                    if handle
                        .authenticate_publickey_with(user, key, hash, &mut agent)
                        .await?
                        .success()
                    {
                        success = true;
                        break;
                    }
                }
            }
            success
        }
    } else {
        let i = load(&db.0.lock().unwrap())?
            .identities
            .into_iter()
            .find(|i| i.id == h.identity)
            .ok_or_else(|| anyhow::anyhow!("Identidad ausente"))?;
        let secret = crate::vault::read(&db.0.lock().unwrap(), &i.id)?;
        if i.kind == "password" {
            handle
                .authenticate_password(user, secret.as_str())
                .await?
                .success()
        } else {
            let hash = handle.best_supported_rsa_hash().await?.flatten();
            handle
                .authenticate_publickey(
                    user,
                    PrivateKeyWithHashAlg::new(Arc::new(credentials::key(&secret)?), hash),
                )
                .await?
                .success()
        }
    };
    ensure!(ok, "Autenticación rechazada");
    Ok((handle, routes))
}
#[tauri::command]
pub async fn connect(
    app: tauri::AppHandle,
    db: tauri::State<'_, Db>,
    host: String,
    id: String,
    accept: Option<String>,
    test: bool,
    destination: Option<crate::console::Destination>,
) -> Reply<()> {
    let h = crate::reply(|| {
        load(&db.0.lock().unwrap())?
            .hosts
            .into_iter()
            .find(|h| h.id == host)
            .ok_or_else(|| anyhow::anyhow!("Servidor desconocido"))
    })?;
    let command = destination.as_ref().map(|d| d.command(&h)).transpose()?;
    let result = tokio::time::timeout(
        Duration::from_secs(h.timeout.into()),
        login_with_progress(&db, &h, accept, || {
            let _ = app.emit(&format!("stage-{id}"), 1);
        }),
    )
    .await
    .map_err(|_| "Tiempo de espera agotado")?;
    let (handle, routes) = result.map_err(|e| e.to_string())?;
    let _ = app.emit(&format!("stage-{id}"), 2);
    if let Some(os) = crate::platform::detect(&handle).await {
        crate::platform::remember(&db, &h, os).map_err(crate::err)?;
    }
    if test {
        handle
            .disconnect(russh::Disconnect::ByApplication, "", "en")
            .await
            .map_err(crate::err)?;
        return Ok(());
    }
    let _ = app.emit(&format!("stage-{id}"), 3);
    let mut ch = handle.channel_open_session().await.map_err(crate::err)?;
    ch.request_pty(true, "xterm-256color", 100, 30, 0, 0, &[])
        .await
        .map_err(crate::err)?;
    let interactive = command.is_some();
    if let Some(command) = command {
        ch.exec(true, command).await.map_err(crate::err)?;
    } else {
        ch.request_shell(true).await.map_err(crate::err)?;
    }
    let (input, mut rx) = mpsc::channel(256);
    let row = record(&db.0.lock().unwrap(), &h.name, "SSH").map_err(crate::err)?;
    app.state::<Sessions>().0.lock().unwrap().insert(
        id.clone(),
        Arc::new(Live {
            routes: routes.clone(),
            handle,
            input,
            sftp: OnceCell::new(),
            host: h.name,
        }),
    );
    tauri::async_runtime::spawn(async move {
        let mut exit_code = 0;
        let mut completed = false;
        let result:Result<()>=async{
 loop{tokio::select!{
 a=rx.recv()=>match a{Some(Action::Bytes(s))=>ch.data_bytes(s.into_bytes()).await?,Some(Action::Resize(w,h))=>ch.window_change(w,h,0,0).await?,_=>{ch.close().await?;break}},
 msg=ch.wait()=>match msg{
    Some(ChannelMsg::Data{data}|ChannelMsg::ExtendedData{data,..})=>app.emit(&format!("out-{id}"),data.to_vec())?,
    Some(ChannelMsg::Failure)=>anyhow::bail!("PTY o consola rechazada"),
    Some(ChannelMsg::ExitStatus { exit_status }) => {
        completed = true;
        if interactive { exit_code = exit_status; }
    },
    Some(ChannelMsg::ExitSignal { .. } | ChannelMsg::Eof) => completed = true,
    Some(ChannelMsg::Close)=>break,
    None if completed => break,
    None => anyhow::bail!("Conexión SSH perdida"),
    _=>()
 }
 }} ensure!(exit_code == 0, "La consola terminó con código {exit_code}. Revisa la salida de la terminal."); Ok(())}.await;
        if let Ok(mut r) = crate::lock(&routes) {
            r.clear();
        }
        if let Ok(mut s) = crate::lock(&app.state::<Sessions>().0) {
            s.remove(&id);
        }
        let end = crate::lock(&app.state::<Db>().0).and_then(|c| {
            c.execute("update history set ended=unixepoch() where id=?", [row])
                .map_err(anyhow::Error::from)
        });
        let _ = app.emit(
            &format!("end-{id}"),
            result
                .err()
                .map(crate::err)
                .or_else(|| end.err().map(crate::err)),
        );
    });
    Ok(())
}
#[tauri::command]
pub async fn input(
    s: tauri::State<'_, Sessions>,
    id: String,
    data: Option<String>,
    size: Option<(u32, u32)>,
) -> Reply<()> {
    let session = s.get(&id).map_err(crate::err)?;
    session
        .input
        .send(match (data, size) {
            (Some(v), _) => Action::Bytes(v),
            (_, Some((w, h))) => Action::Resize(w, h),
            _ => Action::Close,
        })
        .await
        .map_err(crate::err)
}
