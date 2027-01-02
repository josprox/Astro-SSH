use anyhow::{bail, ensure, Context, Result};
use clap::{CommandFactory, Parser, Subcommand, ValueEnum};
use clap_complete::{generate, Shell};
use ferrocore::{backup, cli_path, credentials, default_data_dir, storage, vault};
use russh::keys::{
    decode_secret_key,
    ssh_key::{Algorithm, HashAlg, LineEnding, PrivateKey},
};
use std::{
    collections::HashMap,
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
    process::{Command, Stdio},
};
use uuid::Uuid;
use zeroize::Zeroizing;

#[derive(Parser)]
#[command(
    name = "astrossh",
    version = env!("CARGO_PKG_VERSION"),
    about = "AstroSSH CLI — cliente SSH, generador de claves, SFTP, túneles y respaldos cifrados",
    long_about = "Herramienta de línea de comandos de AstroSSH. Reutiliza el mismo inventario y bóveda cifrada que la aplicación de escritorio.",
    propagate_version = true
)]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Clone, Copy, ValueEnum)]
enum KeyType {
    Ed25519,
    Rsa,
}

#[derive(Clone, Copy, ValueEnum)]
enum KeyFormat {
    Openssh,
    Pem,
}

#[derive(Subcommand)]
enum BackupAction {
    /// Exporta el inventario a .fsh (cifrado), .json o .zip
    Export {
        /// Ruta del archivo de salida (ej. respaldo.fsh)
        file: PathBuf,
        /// Contraseña para cifrado .fsh (mínimo 12 caracteres)
        #[arg(short, long)]
        password: Option<String>,
        /// Incluir claves privadas SSH en respaldos .fsh
        #[arg(long, default_value_t = true)]
        include_keys: bool,
    },
    /// Importa servidores desde un archivo .fsh, .json o .zip
    Import {
        /// Ruta del archivo de respaldo
        file: PathBuf,
        /// Contraseña para descifrar archivos .fsh
        #[arg(short, long)]
        password: Option<String>,
    },
}

#[derive(Subcommand)]
enum Commands {
    /// Consulta Astriom y muestra la descarga correspondiente
    Update {
        /// Solo comprueba la versión
        #[arg(long)]
        check: bool,
    },
    /// Lista servidores guardados en AstroSSH
    #[command(visible_alias = "ls")]
    List {
        /// Salida en formato JSON
        #[arg(long)]
        json: bool,
        /// Filtra por texto (nombre, dirección, usuario, grupo o tag)
        #[arg(short, long)]
        filter: Option<String>,
    },
    /// Abre una sesión SSH interactiva en esta terminal
    Connect {
        /// Alias guardado en AstroSSH o destino usuario@host[:puerto]
        target: String,
        #[command(flatten)]
        auth: SshAuth,
    },
    /// Ejecuta un comando remoto y devuelve su salida y código de salida
    Exec {
        /// Alias guardado en AstroSSH o destino usuario@host[:puerto]
        target: String,
        #[command(flatten)]
        auth: SshAuth,
        /// Comando remoto a ejecutar
        #[arg(required = true, trailing_var_arg = true)]
        cmd: Vec<String>,
    },
    /// Genera un par de claves SSH (privada + pública)
    Keygen {
        /// Algoritmo de la clave
        #[arg(short = 't', long = "type", value_enum, default_value_t = KeyType::Ed25519)]
        key_type: KeyType,
        /// Ruta del archivo de clave privada (la pública será <ruta>.pub)
        #[arg(short, long)]
        file: PathBuf,
        /// Frase de acceso opcional (passphrase)
        #[arg(short = 'N', long, default_value = "")]
        passphrase: String,
        /// Comentario para la clave pública
        #[arg(short = 'C', long, default_value = "astrossh")]
        comment: String,
        /// Sobrescribe archivos existentes
        #[arg(long)]
        force: bool,
    },
    /// Convierte claves privadas entre formatos (PPK 2/3, OpenSSH, PEM)
    KeyConvert {
        /// Archivo de clave privada de entrada
        input: PathBuf,
        /// Formato de salida
        #[arg(long, value_enum)]
        to: KeyFormat,
        /// Archivo de salida (si se omite, imprime en stdout)
        #[arg(short, long)]
        output: Option<PathBuf>,
        /// Frase de acceso si la clave está cifrada
        #[arg(short = 'N', long, default_value = "")]
        passphrase: String,
    },
    /// Importa una clave privada SSH a la bóveda de AstroSSH
    KeyImport {
        /// Archivo de clave privada (.ppk, OpenSSH o PEM)
        file: PathBuf,
        /// Nombre / alias para la identidad en AstroSSH
        #[arg(short, long)]
        name: String,
        /// Frase de acceso si la clave está cifrada
        #[arg(short = 'N', long, default_value = "")]
        passphrase: String,
    },
    /// Exporta la clave pública de una identidad guardada
    KeyExport {
        /// ID o nombre de la identidad
        identity: String,
    },
    /// Copia archivos entre local y remoto usando alias de AstroSSH (estilo scp)
    Cp {
        /// Origen (ruta local o host:/ruta/remota)
        src: String,
        /// Destino (ruta local o host:/ruta/remota)
        dst: String,
    },
    /// Abre una sesión SFTP interactiva usando un alias guardado
    Sftp {
        /// Alias guardado o usuario@host[:puerto]
        target: String,
    },
    /// Abre un túnel SSH (-L, -R o -D) usando un alias guardado
    Tunnel {
        /// Alias guardado o usuario@host[:puerto]
        target: String,
        /// Túnel local (ej. 5432:localhost:5432)
        #[arg(short = 'L', long)]
        local: Option<String>,
        /// Túnel remoto (ej. 8080:localhost:3000)
        #[arg(short = 'R', long)]
        remote: Option<String>,
        /// Proxy dinámico SOCKS5 (puerto local)
        #[arg(short = 'D', long)]
        dynamic: Option<u16>,
    },
    /// Prepara un paquete cifrado .fsh para emparejar PC y móvil
    Pair {
        /// Archivo de salida .fsh
        #[arg(short, long, default_value = "astrossh-pair.fsh")]
        output: PathBuf,
        /// Contraseña de cifrado (mínimo 12 caracteres)
        #[arg(short, long)]
        password: String,
    },
    /// Exporta o importa respaldos del inventario
    Backup {
        #[command(subcommand)]
        action: BackupAction,
    },
    /// Exporta los servidores de AstroSSH a formato OpenSSH (~/.ssh/config)
    ExportSshConfig {
        /// Ruta de salida (si se omite, imprime en stdout)
        #[arg(short, long)]
        output: Option<PathBuf>,
    },
    /// Verifica el agente SSH activo del sistema
    Agent,
    /// Genera script de autocompletado para tu shell
    Completions {
        /// Shell destino (powershell, bash, zsh, fish)
        #[arg(value_enum)]
        shell: Shell,
    },
    /// Registra la carpeta del binario astrossh en el PATH del usuario
    InstallPath,
    /// Diagnostica la instalación, base de datos, agente SSH y PATH
    Doctor,
}

fn db_path() -> PathBuf {
    let db = default_data_dir().join("ferrosh.sqlite");
    // Standalone binaries do not receive the Store package's AppData redirection.
    #[cfg(windows)]
    if matches!(db.try_exists(), Ok(false)) {
        if let Some(local) = std::env::var_os("LOCALAPPDATA") {
            let packaged = PathBuf::from(local)
                .join("Packages/JOSPROXMX.AstroSSHDesktop_hxjahgeqeqsrt")
                .join("LocalCache/Roaming/com.josprox.astrossh/ferrosh.sqlite");
            if packaged.is_file() {
                return packaged;
            }
        }
    }
    db
}

fn open_db() -> Result<storage::Db> {
    let p = db_path();
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent)?;
    }
    storage::init(rusqlite::Connection::open(p)?)
}

#[derive(clap::Args, Default)]
struct SshAuth {
    /// Archivo privado PuTTY (.ppk), OpenSSH o PEM
    #[arg(short = 'i', long, visible_alias = "private-key")]
    identity: Option<PathBuf>,
    /// Pedir contraseña del servidor, también después de la clave si se requiere
    #[arg(long)]
    password: bool,
    /// Leer una línea de stdin con la frase de acceso de la PPK cifrada
    #[arg(long, requires = "identity")]
    passphrase_stdin: bool,
}

struct Target {
    identity: Option<storage::Identity>,
    user: String,
    host: String,
    port: u16,
    keepalive: u32,
}

fn resolve_target(spec: &str) -> Result<Target> {
    if let Ok(db) = open_db() {
        if let Ok(data) = storage::load(&*ferrocore::lock(&db.0)?) {
            if let Some(h) = data
                .hosts
                .iter()
                .find(|h| h.name.eq_ignore_ascii_case(spec) || h.id == spec)
            {
                return Ok(Target {
                    user: h.user.clone(),
                    host: h.address.clone(),
                    port: h.port,
                    keepalive: h.keepalive,
                    identity: if h.identity.is_empty() {
                        None
                    } else {
                        Some(data.identities.iter().find(|i| i.id == h.identity)
                            .context("Falta la identidad del servidor")?.clone())
                    },
                });
            }
        }
    }
    let (user, rest) = if let Some((u, r)) = spec.split_once('@') {
        (u.to_string(), r)
    } else {
        let env_user = std::env::var("USER")
            .or_else(|_| std::env::var("USERNAME"))
            .unwrap_or_default();
        (env_user, spec)
    };
    let (host, port) = if let Some((h, p)) = rest.rsplit_once(':') {
        let parsed = p.parse::<u16>().context("Puerto inválido")?;
        (h.to_string(), parsed)
    } else {
        (rest.to_string(), 22)
    };
    Ok(Target {
        user,
        host,
        port,
        keepalive: 30,
        identity: None,
    })
}

fn format_ssh_destination(t: &Target) -> String {
    if t.user.is_empty() {
        t.host.clone()
    } else {
        format!("{}@{}", t.user, t.host)
    }
}

fn cmd_list(json: bool, filter: Option<String>) -> Result<()> {
    let db = open_db()?;
    let data = storage::load(&*ferrocore::lock(&db.0)?)?;
    let q = filter.unwrap_or_default().to_lowercase();
    let hosts: Vec<_> = data
        .hosts
        .iter()
        .filter(|h| {
            q.is_empty()
                || format!("{} {} {} {} {}", h.name, h.address, h.user, h.group, h.tags)
                    .to_lowercase()
                    .contains(&q)
        })
        .collect();
    if json {
        println!("{}", serde_json::to_string_pretty(&hosts)?);
        return Ok(());
    }
    if hosts.is_empty() {
        println!("No hay servidores guardados que coincidan.");
        return Ok(());
    }
    println!("{:<24} {:<30} {:<6} {}", "NOMBRE", "DESTINO", "PUERTO", "GRUPO");
    println!("{}", "-".repeat(76));
    for h in hosts {
        println!(
            "{:<24} {:<30} {:<6} {}",
            h.name,
            format!("{}@{}", h.user, h.address),
            h.port,
            if h.group.is_empty() { "-" } else { &h.group }
        );
    }
    Ok(())
}

fn cmd_keygen(
    key_type: KeyType,
    file: PathBuf,
    passphrase: String,
    comment: String,
    force: bool,
) -> Result<()> {
    let pub_path = PathBuf::from(format!("{}.pub", file.display()));
    ensure!(
        force || (!file.exists() && !pub_path.exists()),
        "El archivo {} o {} ya existe. Usa --force para sobrescribir.",
        file.display(),
        pub_path.display()
    );
    if let Some(parent) = file.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)?;
        }
    }
    let alg = match key_type {
        KeyType::Ed25519 => Algorithm::Ed25519,
        KeyType::Rsa => Algorithm::Rsa { hash: None },
    };
    let mut key = PrivateKey::random(&mut rand::rng(), alg)?;
    key.set_comment(comment);
    let fp = key.public_key().fingerprint(HashAlg::Sha256).to_string();
    let pub_text = key.public_key().to_openssh()?;
    let priv_key = if passphrase.is_empty() {
        key
    } else {
        key.encrypt(&mut rand::rng(), passphrase.as_bytes())?
    };
    let priv_text = priv_key.to_openssh(LineEnding::LF)?;
    fs::write(&file, priv_text.as_bytes())?;
    fs::write(&pub_path, format!("{pub_text}\n").as_bytes())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&file, fs::Permissions::from_mode(0o600));
    }
    println!("Clave privada: {}", file.display());
    println!("Clave pública: {}", pub_path.display());
    println!("Fingerprint:   {fp}");
    Ok(())
}

fn cmd_key_convert(
    input: PathBuf,
    to: KeyFormat,
    output: Option<PathBuf>,
    passphrase: String,
) -> Result<()> {
    let raw = Zeroizing::new(fs::read_to_string(&input)?);
    let pass = (!passphrase.is_empty()).then_some(passphrase.as_str());
    let key = decode_secret_key(&raw, pass)
        .context("No se pudo leer la clave privada. Verifica formato y frase de acceso.")?;
    let rendered = match to {
        KeyFormat::Openssh => key.to_openssh(LineEnding::LF)?,
        KeyFormat::Pem => Zeroizing::new(key.to_openssh(LineEnding::LF)?.to_string()),
    };
    if let Some(out_path) = output {
        fs::write(&out_path, rendered.as_bytes())?;
        println!("Clave convertida guardada en {}", out_path.display());
    } else {
        print!("{}", rendered.as_str());
        io::stdout().flush()?;
    }
    Ok(())
}

fn cmd_key_import(file: PathBuf, name: String, passphrase: String) -> Result<()> {
    let raw = Zeroizing::new(fs::read_to_string(&file)?.replace("\r\n", "\n"));
    let (fmt, locked) = credentials::inspect(&raw)?;
    ensure!(
        !locked || !passphrase.is_empty(),
        "Esta clave ({fmt}) requiere frase de acceso (-N)."
    );
    let combined = Zeroizing::new(format!("{passphrase}\n{}", raw.as_str()));
    let parsed = credentials::key(&combined)?;
    let fp = parsed.public_key().fingerprint(HashAlg::Sha256).to_string();

    let db = open_db()?;
    let mut c = ferrocore::lock(&db.0)?;
    let mut d = storage::load(&c)?;
    let id = Uuid::new_v4().to_string();
    d.identities.push(storage::Identity {
        id: id.clone(),
        name: name.clone(),
        kind: "key".into(),
    });
    storage::validate(&d)?;
    let tx = c.transaction()?;
    storage::save(&tx, &d)?;
    vault::commit(tx, &[(&id, &combined)])?;
    println!("Clave importada ({fmt}): {name}");
    println!("ID:          {id}");
    println!("Fingerprint: {fp}");
    Ok(())
}

fn cmd_key_export(identity: String) -> Result<()> {
    let db = open_db()?;
    let c = ferrocore::lock(&db.0)?;
    let d = storage::load(&c)?;
    let item = d
        .identities
        .iter()
        .find(|i| i.id == identity || i.name.eq_ignore_ascii_case(&identity))
        .ok_or_else(|| anyhow::anyhow!("Identidad no encontrada: {identity}"))?;
    ensure!(
        item.kind == "key",
        "La identidad «{}» no es una clave SSH.",
        item.name
    );
    let raw = vault::read(&c, &item.id)?;
    let pub_key = credentials::key(&raw)?.public_key().to_openssh()?;
    println!("{pub_key}");
    Ok(())
}

fn cmd_export_ssh_config(output: Option<PathBuf>) -> Result<()> {
    let db = open_db()?;
    let data = storage::load(&*ferrocore::lock(&db.0)?)?;
    let mut out = String::from("# Generado por astrossh export-ssh-config\n\n");
    for h in &data.hosts {
        let alias = h
            .name
            .split_whitespace()
            .collect::<Vec<_>>()
            .join("-")
            .to_lowercase();
        out.push_str(&format!("Host {alias}\n"));
        out.push_str(&format!("  HostName {}\n", h.address));
        out.push_str(&format!("  User {}\n", h.user));
        out.push_str(&format!("  Port {}\n", h.port));
        if h.keepalive > 0 {
            out.push_str(&format!("  ServerAliveInterval {}\n", h.keepalive));
        }
        out.push('\n');
    }
    if let Some(p) = output {
        if let Some(parent) = p.parent() {
            if !parent.as_os_str().is_empty() {
                fs::create_dir_all(parent)?;
            }
        }
        fs::write(&p, out)?;
        println!("Configuración OpenSSH exportada en {}", p.display());
    } else {
        print!("{out}");
    }
    Ok(())
}

fn export_backup_to(file: &Path, password: Option<String>, include_keys: bool) -> Result<()> {
    let ext = file
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("fsh")
        .to_lowercase();
    let db = open_db()?;
    let c = ferrocore::lock(&db.0)?;
    let data = storage::load(&c)?;
    let mut secrets = HashMap::new();
    if ext == "fsh" {
        for i in &data.identities {
            if i.kind == "password" || include_keys {
                if let Ok(sec) = vault::read(&c, &i.id) {
                    secrets.insert(i.id.clone(), sec.to_string());
                }
            }
        }
    }
    let secret_count = secrets.len();
    let pkg = backup::Package {
        version: 1,
        data,
        secrets,
    };
    let json = Zeroizing::new(serde_json::to_vec_pretty(&pkg)?);
    let out = match ext.as_str() {
        "json" => json.to_vec(),
        "zip" => {
            let mut w = zip::ZipWriter::new(std::io::Cursor::new(vec![]));
            w.start_file("astrossh.json", zip::write::SimpleFileOptions::default())?;
            w.write_all(&json)?;
            w.finish()?.into_inner()
        }
        "fsh" => {
            let pass = password.ok_or_else(|| {
                anyhow::anyhow!("Los respaldos .fsh requieren --password (mínimo 12 caracteres).")
            })?;
            backup::seal(&json, &pass)?
        }
        _ => bail!("Formato no soportado: .{ext} (usa .fsh, .json o .zip)"),
    };
    if let Some(parent) = file.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)?;
        }
    }
    fs::write(file, &out)?;
    println!(
        "Respaldo guardado en {} ({} bytes, {} secretos).",
        file.display(),
        out.len(),
        secret_count
    );
    Ok(())
}

fn import_backup_from(file: &Path, password: Option<String>) -> Result<()> {
    let bytes = fs::read(file)?;
    let pass = password.unwrap_or_default();
    let pkg = backup::decode(&bytes, &pass)?;
    println!(
        "Respaldo válido: {} servidores, {} identidades, {} secretos.",
        pkg.data.hosts.len(),
        pkg.data.identities.len(),
        pkg.secrets.len()
    );
    let db = open_db()?;
    let mut c = ferrocore::lock(&db.0)?;
    let mut current = storage::load(&c)?;
    let mut id_map = HashMap::new();
    for mut i in pkg.data.identities.clone() {
        let new_id = Uuid::new_v4().to_string();
        id_map.insert(i.id.clone(), new_id.clone());
        i.id = new_id;
        if current.identities.iter().any(|x| x.name == i.name) {
            i.name.push_str(" (copia)");
        }
        current.identities.push(i);
    }
    for mut h in pkg.data.hosts.clone() {
        if !h.group.is_empty() && !current.groups.contains(&h.group) {
            current.groups.push(h.group.clone());
        }
        if current.hosts.iter().any(|x| x.name == h.name || x.id == h.id) {
            h.name.push_str(" (copia)");
        }
        h.id = Uuid::new_v4().to_string();
        if !h.identity.is_empty() {
            if let Some(mapped) = id_map.get(&h.identity) {
                h.identity = mapped.clone();
            }
        }
        current.hosts.push(h);
    }
    storage::validate(&current)?;
    let tx = c.transaction()?;
    storage::save(&tx, &current)?;
    let changes: Vec<(&str, &str)> = id_map
        .iter()
        .filter_map(|(old, new)| pkg.secrets.get(old).map(|v| (new.as_str(), v.as_str())))
        .collect();
    vault::commit(tx, &changes)?;
    println!("Importación completada.");
    Ok(())
}

// OpenSSH needs a path. Restrict the empty file before writing any key material.
fn temporary_identity(key: &PrivateKey) -> Result<tempfile::TempPath> {
    let file = tempfile::NamedTempFile::new()?;
    #[cfg(windows)]
    {
        let sid = Command::new("powershell.exe")
            .args(["-NoProfile", "-NonInteractive", "-Command",
                "[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value"])
            .output()?;
        let user = std::str::from_utf8(&sid.stdout)?.trim();
        ensure!(sid.status.success() && user.starts_with("S-1-"), "SID no disponible");
        let acl = Command::new("icacls.exe").arg(file.path())
            .args(["/inheritance:r", "/grant:r", &format!("*{user}:F")])
            .output()?;
        ensure!(acl.status.success(), "No se pudo proteger la clave temporal");
    }
    let pem = key.to_openssh(LineEnding::LF)?;
    file.as_file().write_all(pem.as_bytes())?;
    Ok(file.into_temp_path())
}

fn configure_auth(cmd: &mut Command, auth: &SshAuth, saved: Option<&storage::Identity>)
    -> Result<Option<tempfile::TempPath>>
{
    let mut temporary = None;
    let mut password_only = false;
    if let Some(path) = &auth.identity {
        let raw = Zeroizing::new(fs::read_to_string(path)
            .with_context(|| format!("No se pudo leer {}", path.display()))?);
        if raw.starts_with("PuTTY-User-Key-File-") {
            let mut pass = Zeroizing::new(String::new());
            if auth.passphrase_stdin {
                io::stdin().read_line(&mut pass)?;
            }
            let phrase = pass.trim_end_matches(['\r', '\n']);
            ensure!(!credentials::inspect(&raw)?.1 || !phrase.is_empty(),
                "PPK cifrada. Usa --passphrase-stdin o importa la clave en la aplicación.");
            let key = decode_secret_key(&raw, (!phrase.is_empty()).then_some(phrase))
                .context("No se pudo abrir la PPK. Revisa la frase de acceso")?;
            temporary = Some(temporary_identity(&key)?);
        } else {
            ensure!(!auth.passphrase_stdin, "--passphrase-stdin solo admite PPK");
            cmd.arg("-i").arg(path);
        }
    } else if let Some(item) = saved {
        if item.kind == "password" {
            password_only = true;
        } else {
            let db = open_db()?;
            let raw = vault::read(&*ferrocore::lock(&db.0)?, &item.id)?;
            temporary = Some(temporary_identity(&credentials::key(&raw)?)?);
        }
    } else {
        password_only = auth.password;
    }
    if let Some(path) = &temporary {
        cmd.arg("-i").arg(path.as_os_str());
    }
    if temporary.is_some() || auth.identity.is_some() {
        cmd.args(["-o", "IdentitiesOnly=yes", "-o", "PubkeyAuthentication=yes"]);
    }
    if password_only || auth.password {
        cmd.args(["-o", "BatchMode=no", "-o", "PasswordAuthentication=yes",
            "-o", "KbdInteractiveAuthentication=yes", "-o", if password_only {
                "PreferredAuthentications=password,keyboard-interactive"
            } else {
                "PreferredAuthentications=publickey,password,keyboard-interactive"
            }]);
    }
    Ok(temporary)
}

fn run_ssh_interactive(target: &str, remote_cmd: Option<&str>, auth: SshAuth) -> Result<i32> {
    let t = resolve_target(target)?;
    let mut cmd = Command::new("ssh");
    cmd.arg("-p").arg(t.port.to_string());
    if t.keepalive > 0 {
        cmd.arg("-o")
            .arg(format!("ServerAliveInterval={}", t.keepalive));
    }
    let _identity = configure_auth(&mut cmd, &auth, t.identity.as_ref())?;
    cmd.arg("--").arg(format_ssh_destination(&t));
    if let Some(rc) = remote_cmd {
        cmd.arg(rc);
    }
    let status = cmd
        .stdin(Stdio::inherit())
        .stdout(Stdio::inherit())
        .stderr(Stdio::inherit())
        .status()
        .context("No se encontró el binario 'ssh' en PATH")?;
    Ok(status.code().unwrap_or(1))
}

fn expand_remote_spec(spec: &str) -> String {
    if let Some((alias, path)) = spec.split_once(':') {
        // Ignore Windows drive letters like C:\path
        if alias.len() == 1 && alias.chars().all(|c| c.is_ascii_alphabetic()) {
            return spec.to_string();
        }
        if let Ok(t) = resolve_target(alias) {
            return format!("{}:{path}", format_ssh_destination(&t));
        }
    }
    spec.to_string()
}

fn cmd_doctor() -> Result<()> {
    let exe = std::env::current_exe()?;
    let exe_dir = exe.parent().unwrap_or_else(|| Path::new("."));
    let in_path = cli_path::is_in_path(exe_dir);
    let db_file = db_path();
    let db_exists = db_file.exists();
    let (host_count, id_count, known_count) = if db_exists {
        let db = open_db()?;
        let c = ferrocore::lock(&db.0)?;
        let d = storage::load(&c)?;
        let k: i64 = c
            .query_row("select count(*) from known", [], |r| r.get(0))
            .unwrap_or(0);
        (d.hosts.len(), d.identities.len(), k as usize)
    } else {
        (0, 0, 0)
    };
    let has_ssh = Command::new("ssh")
        .arg("-V")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .is_ok();
    let has_scp = Command::new("scp")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .is_ok();
    let agent = std::env::var("SSH_AUTH_SOCK").ok();

    println!("AstroSSH CLI Doctor v{}", env!("CARGO_PKG_VERSION"));
    println!("{}", "-".repeat(52));
    println!("Binario:        {}", exe.display());
    println!(
        "En PATH:        {}",
        if in_path {
            "Sí"
        } else {
            "No (ejecuta: astrossh install-path)"
        }
    );
    println!(
        "Base de datos:  {} ({})",
        db_file.display(),
        if db_exists { "OK" } else { "se creará al abrir" }
    );
    println!("Servidores:     {host_count}");
    println!("Identidades:    {id_count}");
    println!("Huellas SSH:    {known_count}");
    println!("ssh disponible: {}", if has_ssh { "Sí" } else { "No" });
    println!("scp disponible: {}", if has_scp { "Sí" } else { "No" });
    println!(
        "SSH_AUTH_SOCK:  {}",
        agent.as_deref().unwrap_or("No configurado (Windows usa named pipe)")
    );
    Ok(())
}

fn notify_update() {
    use std::io::IsTerminal;
    if !io::stdout().is_terminal() || !io::stderr().is_terminal()
        || std::env::var_os("ASTROSSH_NO_UPDATE_CHECK").is_some() {
        return;
    }
    if let Some(info) = ferrocore::updates::cached() {
        if info.available {
            eprintln!("AstroSSH {} disponible. Ejecuta astrossh update para ver la descarga.", info.latest);
        }
    } else if let Ok(exe) = std::env::current_exe() {
        // A short-lived command must not wait for DNS or an HTTP timeout.
        let _ = Command::new(exe).args(["update", "--check"])
            .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn();
    }
}

fn main() -> Result<()> {
    let cli = Cli::parse();
    if !matches!(cli.command, Commands::Update { .. } | Commands::List {json:true, ..}
        | Commands::Completions { .. } | Commands::Exec { .. }) {
        notify_update();
    }
    match cli.command {
        Commands::Update { check } => {
            let info = ferrocore::updates::check(true)?;
            println!("Instalada {} · Estable {}", info.current, info.latest);
            if info.available {
                println!("Actualización disponible");
                if !check {
                    println!("{}", info.url);
                }
            } else {
                println!("Sin actualizaciones para esta plataforma.");
            }
            Ok(())
        }
        Commands::List { json, filter } => cmd_list(json, filter),
        Commands::Connect { target, auth } => {
            let code = run_ssh_interactive(&target, None, auth)?;
            std::process::exit(code);
        }
        Commands::Exec { target, cmd, auth } => {
            let joined = cmd.join(" ");
            let code = run_ssh_interactive(&target, Some(&joined), auth)?;
            std::process::exit(code);
        }
        Commands::Keygen {
            key_type,
            file,
            passphrase,
            comment,
            force,
        } => cmd_keygen(key_type, file, passphrase, comment, force),
        Commands::KeyConvert {
            input,
            to,
            output,
            passphrase,
        } => cmd_key_convert(input, to, output, passphrase),
        Commands::KeyImport {
            file,
            name,
            passphrase,
        } => cmd_key_import(file, name, passphrase),
        Commands::KeyExport { identity } => cmd_key_export(identity),
        Commands::Cp { src, dst } => {
            let status = Command::new("scp")
                .arg("-r")
                .arg(expand_remote_spec(&src))
                .arg(expand_remote_spec(&dst))
                .status()
                .context("No se encontró 'scp' en PATH")?;
            std::process::exit(status.code().unwrap_or(1));
        }
        Commands::Sftp { target } => {
            let t = resolve_target(&target)?;
            let status = Command::new("sftp")
                .arg("-P")
                .arg(t.port.to_string())
                .arg(format_ssh_destination(&t))
                .status()
                .context("No se encontró 'sftp' en PATH")?;
            std::process::exit(status.code().unwrap_or(1));
        }
        Commands::Tunnel {
            target,
            local,
            remote,
            dynamic,
        } => {
            let t = resolve_target(&target)?;
            let mut cmd = Command::new("ssh");
            cmd.arg("-N").arg("-p").arg(t.port.to_string());
            if let Some(l) = local {
                cmd.arg("-L").arg(l);
            }
            if let Some(r) = remote {
                cmd.arg("-R").arg(r);
            }
            if let Some(d) = dynamic {
                cmd.arg("-D").arg(d.to_string());
            }
            cmd.arg(format_ssh_destination(&t));
            let status = cmd.status().context("No se encontró 'ssh' en PATH")?;
            std::process::exit(status.code().unwrap_or(1));
        }
        Commands::Pair { output, password } => {
            export_backup_to(&output, Some(password), true)?;
            println!(
                "Copia {} lista para transferir a Android/iOS y abrir en Ajustes → Copias e importación.",
                output.display()
            );
            Ok(())
        }
        Commands::Backup { action } => match action {
            BackupAction::Export {
                file,
                password,
                include_keys,
            } => export_backup_to(&file, password, include_keys),
            BackupAction::Import { file, password } => import_backup_from(&file, password),
        },
        Commands::ExportSshConfig { output } => cmd_export_ssh_config(output),
        Commands::Agent => {
            #[cfg(target_os = "windows")]
            println!("Windows: AstroSSH usa el agente OpenSSH (\\\\.\\pipe\\openssh-ssh-agent).");
            #[cfg(not(target_os = "windows"))]
            println!(
                "SSH_AUTH_SOCK: {}",
                std::env::var("SSH_AUTH_SOCK").unwrap_or_else(|_| "No definido".into())
            );
            Ok(())
        }
        Commands::Completions { shell } => {
            let mut cmd = Cli::command();
            generate(shell, &mut cmd, "astrossh", &mut io::stdout());
            Ok(())
        }
        Commands::InstallPath => {
            let msg = cli_path::install_in_path(None)?;
            println!("{msg}");
            Ok(())
        }
        Commands::Doctor => cmd_doctor(),
    }
}

#[cfg(test)]
mod auth_tests {
    use super::*;

    #[test]
    fn password_without_key_skips_publickey() {
        let mut ssh = Command::new("ssh");
        let auth = SshAuth { password: true, ..Default::default() };
        let guard = configure_auth(&mut ssh, &auth, None).unwrap();
        assert!(guard.is_none());
        assert!(ssh.get_args().any(|a| a == "PreferredAuthentications=password,keyboard-interactive"));
    }

    #[test]
    fn explicit_key_and_password_work_together() {
        let file = tempfile::NamedTempFile::new().unwrap();
        let cli = Cli::try_parse_from([
            "astrossh", "connect", "user@host:1365", "--private-key",
            file.path().to_str().unwrap(), "--password",
        ]).unwrap();
        let Commands::Connect { auth, .. } = cli.command else { panic!() };
        let mut ssh = Command::new("ssh");
        let guard = configure_auth(&mut ssh, &auth, None).unwrap();
        assert!(guard.is_none());
        assert!(ssh.get_args().any(|a| a == file.path().as_os_str()));
        assert!(ssh.get_args().any(|a| a == "PreferredAuthentications=publickey,password,keyboard-interactive"));
    }

    #[test]
    fn temporary_key_is_readable_and_removed_on_drop() {
        let key = PrivateKey::random(&mut rand::rng(), Algorithm::Ed25519).unwrap();
        let guard = temporary_identity(&key).unwrap();
        let path = guard.to_path_buf();
        let decoded = PrivateKey::from_openssh(fs::read(&path).unwrap()).unwrap();
        assert_eq!(decoded.public_key(), key.public_key());
        drop(guard);
        assert!(!path.exists());
    }
}
