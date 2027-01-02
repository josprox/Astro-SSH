<div align="center">
  <img src="logo.svg" width="104" height="104" alt="AstroSSH Logo" />
  <h1>AstroSSH</h1>
  <p><strong>Cliente SSH, terminal multitab y explorador SFTP moderno, rápido y local-first.</strong></p>
  <p>Una sola experiencia responsiva para <strong>Windows</strong>, <strong>macOS</strong>, <strong>Android</strong> e <strong>iOS</strong>.</p>
</div>

---

## ¿Qué es AstroSSH?

**AstroSSH** es un cliente SSH diseñado para ofrecer una interfaz elegante, rápida y coherente en cualquier tamaño de pantalla. Tus servidores, grupos, snippets, credenciales e historial viven **directamente en tu dispositivo**, sin cuentas obligatorias ni servidores intermedios.

## Características destacadas

- **Interfaz unificada y responsiva:** el mismo diseño profesional se adapta automáticamente desde monitores de escritorio hasta teléfonos móviles (con menú lateral desplegable, barra inferior en pantallas angostas y animaciones fluidas).
- **Personalización total:** selector rápido **Claro / Oscuro / Automático** en la barra superior y **6 paletas globales** para toda la aplicación (**Astro**, **Nebulosa**, **Océano**, **Aurora**, **Solar** y **Grafito**), además de múltiples temas y tipografías independientes para la terminal.
- **Terminal SSH multitab:** sesiones simultáneas con `xterm.js`, búsqueda en consola, barra de estado, historial y **snippets con variables** (`{{variable}}`) ejecutables en un clic.
- **Explorador SFTP de doble panel:** inspirado en flujos profesionales modernos, incluye migas de pan interactivas, selector rápido de sesiones/hosts, editor remoto con **CodeMirror** y cola de transferencias con velocidad y progreso.
- **Bóveda de identidades y claves SSH:** soporte para contraseñas, generación de claves **Ed25519** e importación de archivos **PPK 2/3, OpenSSH y PEM**.
- **Respaldos portátiles cifrados:** exporta e importa tu inventario en JSON, ZIP o formato **`.fsh` cifrado** (AES-256-GCM + Argon2id).
- **Acuerdos legales integrados:** consulta la licencia y las atribuciones de terceros dentro de **`Ajustes → Acuerdos legales`**.

## Plataformas soportadas

| Plataforma | Formatos |
| --- | --- |
| **Windows** (`x64`, `arm64`) | Instalador `.exe`, versión portable `.zip` y paquete `.msi` |
| **macOS** (`arm64`, `x64`) | `.dmg` y `.app.zip` |
| **Android** (`arm64`, `armv7`, `x86`, `x86_64`) | `.apk` y `.aab` |
| **iOS** (`arm64`) | `.ipa` |

## Tecnologías

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4, xterm.js, CodeMirror 6, Lucide Icons, Radix UI.
- **Backend nativo:** Tauri 2, Rust, `russh`, `russh-sftp`, SQLite (`rusqlite`), `tokio`, `aes-gcm`, `argon2`.

## Desarrollo local

```powershell
bun install
bun run tauri:dev
```

Comandos útiles:

```powershell
bun run build                 # Compila TypeScript y Vite
bun run test                  # Ejecuta la suite de pruebas (Vitest)
bun run version:sync 0.4.0    # Actualiza la versión en todo el proyecto
bun run tauri icon logo.svg   # Regenera los íconos para todas las plataformas
cargo build --manifest-path src-tauri/Cargo.toml --bin astrossh  # Compila el CLI
```

## CLI (`astrossh`)

AstroSSH incluye un binario nativo de línea de comandos (`astrossh`) que comparte el mismo inventario, bóveda cifrada y `known_hosts` que la aplicación de escritorio.

```bash
astrossh help                 # Muestra todos los comandos disponibles
astrossh help keygen          # Ayuda detallada de un comando específico
astrossh doctor               # Verifica instalación, PATH, base de datos y SSH
```

### Comandos disponibles

| Comando | Descripción |
| --- | --- |
| `astrossh help [comando]` | Muestra la ayuda general o de un comando específico. |
| `astrossh list` (`ls`) `[--json] [-f texto]` | Lista los servidores guardados en AstroSSH. |
| `astrossh connect <host\|user@ip>` | Abre una sesión SSH interactiva en la terminal. |
| `astrossh exec <host> "<comando>"` | Ejecuta un comando remoto y devuelve su código de salida. |
| `astrossh keygen -t ed25519\|rsa -f <ruta>` | Genera par de claves privada + `.pub` y muestra su huella SHA-256. |
| `astrossh key-convert <archivo> --to openssh\|pem` | Convierte claves privadas (PPK 2/3, OpenSSH, PEM). |
| `astrossh key-import <archivo> --name <alias>` | Importa una clave privada a la bóveda de AstroSSH. |
| `astrossh key-export <id\|alias>` | Imprime la clave pública OpenSSH de una identidad. |
| `astrossh cp <origen> <destino>` | Copia archivos/carpetas usando alias de AstroSSH (`scp`). |
| `astrossh sftp <host>` | Abre una sesión SFTP interactiva usando un alias guardado. |
| `astrossh tunnel <host> -L\|-R\|-D <regla>` | Abre túneles locales, remotos o SOCKS5. |
| `astrossh pair -o pair.fsh -p <clave>` | Genera un paquete cifrado `.fsh` para emparejar PC ↔ móvil. |
| `astrossh backup export\|import <archivo>` | Exporta o importa respaldos `.fsh`, `.json` o `.zip`. |
| `astrossh export-ssh-config [-o ~/.ssh/config]` | Exporta tus hosts a formato OpenSSH (VS Code Remote-SSH, Cursor). |
| `astrossh agent` | Muestra el estado del agente SSH activo del sistema. |
| `astrossh completions <powershell\|bash\|zsh\|fish>` | Genera autocompletado de comandos para tu shell. |
| `astrossh install-path` | Registra la carpeta de `astrossh` en el `PATH` del usuario. |
| `astrossh doctor` | Diagnóstico de binario, `PATH`, BD, identidades, huellas y `ssh`/`scp`. |

### Ejemplos rápidos

```bash
# Generar un par de claves Ed25519
astrossh keygen -t ed25519 -f ~/.ssh/id_astrossh -C "joss@astrossh"

# Listar servidores en JSON
astrossh list --json

# Conectar por alias guardado y copiar un archivo
astrossh connect CoolPrimary
astrossh cp ./dist.zip CoolPrimary:/opt/app/

# Exportar respaldo cifrado con claves privadas
astrossh backup export respaldo.fsh --password "clave-segura-123" --include-keys

# Exportar configuración OpenSSH
astrossh export-ssh-config -o ~/.ssh/config
```

### Autenticación desde la terminal

`connect` y `exec` usan la clave asignada al alias en la aplicación. Con `-i` puedes sustituirla para una sesión o conectar sin guardar el servidor.

```bash
astrossh connect CoolServices
astrossh connect usuario@servidor:1365 -i ~/private/servidor.ppk
astrossh connect usuario@servidor --password
astrossh connect usuario@servidor -i ~/private/id_ed25519 --password
astrossh exec CoolServices --password uptime
```

OpenSSH solicita la contraseña en la terminal, incluso para identidades de contraseña guardadas. Con clave y `--password`, prueba primero la clave y pide contraseña si el servidor la requiere o admite como alternativa. Para una PPK cifrada, puedes importarla en la app y asignarla al alias, o pasar su frase por entrada estándar con `--passphrase-stdin` desde un gestor de secretos.

Para las claves del almacén y las PPK, la CLI crea una copia OpenSSH sin cifrar con permisos restringidos al usuario. La elimina al finalizar normalmente. Un cierre forzado podría dejar el archivo en el directorio temporal.

### Agregar `astrossh` al `PATH`

- **Windows:** el instalador NSIS registra automáticamente `$INSTDIR` en el `PATH` del usuario. Para la versión portable, ejecuta `astrossh.exe install-path` o usa **`Ajustes → General → Instalar comando astrossh en PATH`**.
- **macOS:** ejecuta `astrossh install-path` o pulsa **`Instalar comando astrossh en PATH`** en Ajustes (crea enlace en `/opt/homebrew/bin` o `/usr/local/bin`).
- **Linux:** `.deb`/`.rpm` instalan en `/usr/bin/astrossh`; en `.AppImage`/portable usa `astrossh install-path` (enlace en `~/.local/bin/astrossh`).

## Licencia

Distribuido bajo la **[AstroSSH Source-Available Non-Redistribution License](LICENSE)**.  
Puedes **ver, estudiar, editar y modificar** el código para uso personal o interno. **No se permite redistribuir** el código ni compilaciones derivadas sin autorización escrita del autor.

Las bibliotecas de código abierto utilizadas conservan sus respectivas licencias originales; puedes revisarlas en **`Ajustes → Acuerdos legales`**.
