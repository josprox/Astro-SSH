# AstroSSH

**AstroSSH** es un cliente SSH, gestor de terminales y explorador SFTP multiplataforma diseñado con una interfaz responsiva unificada para **Windows, macOS, Android e iOS**. Los servidores, credenciales, snippets e historial se almacenan localmente en cada dispositivo sin cuentas obligatorias ni nube intermedia.

## Características principales

- **Diseño unificado y responsivo:** una sola interfaz adaptable desde escritorio hasta móvil (sin estilos separados por dispositivo), con menú lateral/drawer, dock inferior en pantallas angostas (`≤ 820px`) y animaciones suaves.
- **Temas para toda la app:** selector rápido **Claro / Oscuro / Automático** en la barra superior y **6 paletas globales** en `Ajustes → General` (**Astro**, **Nebulosa**, **Océano**, **Aurora**, **Solar** y **Grafito**).
- **Terminal SSH avanzada:** múltiples pestañas simultáneas, búsqueda en consola, snippets con variables (`{{nombre}}`), temas y tipografías configurables (xterm.js).
- **Explorador SFTP estilo Termius:** doble panel (navegador remoto + selector de sesiones/hosts), migas de pan interactivas, tabla con columnas, editor remoto CodeMirror con detección de conflictos y cola de transferencias.
- **Bóveda de identidades y claves:** contraseñas, generación Ed25519 e importación de PPK 2/3, OpenSSH y PEM.
- **Respaldos cifrados:** exportación e importación en JSON, ZIP y **`.fsh` cifrado** (AES-256-GCM + Argon2id).
- **Acuerdos legales integrados:** consulta la licencia de AstroSSH y las licencias de componentes de terceros desde `Ajustes → Acuerdos legales`.

## Desarrollo local

Requisitos: Bun, Rust estable y WebView2 (incluido en Windows 11).

```powershell
bun install
bun run tauri:dev
```

Comandos útiles:

```powershell
bun run build          # TypeScript + Vite build
bun run test           # Suite de pruebas (Vitest)
bun run tauri icon logo.svg   # Regenerar íconos para todas las plataformas
```

## Gestión rápida de versiones

La versión vive en un solo archivo: **`VERSION`**.

```powershell
bun run version:sync 0.4.0
```

Esto actualiza automáticamente `VERSION`, `package.json`, `src-tauri/tauri.conf.json` y `src-tauri/Cargo.toml`.

## Publicación y GitHub Actions

El workflow [`.github/workflows/manual-distribution.yml`](.github/workflows/manual-distribution.yml) permite lanzar compilaciones manuales y elegir:

- `create_release`: publicar o actualizar GitHub Release
- `release_type`: `draft`, `prerelease` o `published`
- `release_tag`: opcional (si se omite, lee `VERSION`)
- `validation_mode`: `standard`, `full` o `fast`
- Plataformas: **Windows** (`.exe` instalable, `.zip` portable y `.msi` para Microsoft Store), **macOS** (`.dmg`, `.app.zip`), **Android** (`.apk`, `.aab` multi-ABI) e **iOS** (`.ipa`).

Genera además `release-manifest.json` y `SHA256SUMS.txt` verificados con `sha256sum -c`.

## Firma local (sin subir secretos al repositorio)

Los scripts leen directamente de `C:\Users\joss\Documents\proyectos\` (configurable con `-CertDir` o `-KeystorePath`). **Nunca copies ni subas claves privadas ni contraseñas al repositorio.**

| Archivo | ¿Se usa? | Para qué |
| --- | --- | --- |
| `Josprox-Windows-Pruebas.pfx` | ✅ Windows local | Firma `.exe` y `.msi` con `signtool.exe` |
| `Josprox-Windows-Pruebas.password.xml` | ✅ Windows local | Contraseña cifrada DPAPI leída con `Import-Clixml` |
| `Josprox-Windows-Pruebas.cer` | ℹ️ Opcional | Certificado público para confiar/instalar en equipos de prueba |
| `jossestrada.keystore` | ✅ Android local | Firma `.apk` (`apksigner`) y `.aab` (`jarsigner`) |
| `keystore_base64.txt` | ℹ️ Solo GitHub Actions | Valor del secret `ANDROID_KEYSTORE_BASE64` |
| `jossestrada_certificate.pem` | ℹ️ Opcional | Certificado público (verificación / Play Console) |

Uso:

```powershell
# Firmar instaladores/ejecutables de Windows
./scripts/sign-windows.ps1 -Path "src-tauri/target/release/bundle/nsis/*.exe"

# Firmar APK o AAB de Android
./scripts/sign-android.ps1 -Path "entregas/AstroSSH-release.apk" -KeyAlias "tu-alias"
```

### Secrets recomendados en GitHub Actions (Android)

- `ANDROID_KEYSTORE_BASE64` (contenido de `keystore_base64.txt`)
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

## Licencia

Este proyecto se distribuye bajo la **[AstroSSH Source-Available Non-Redistribution License](LICENSE)**: puedes **ver, estudiar, editar y modificar** el código para uso personal o interno, pero **no se permite redistribuir** el código ni compilaciones derivadas sin autorización escrita del autor.

Los componentes de código abierto utilizados conservan sus respectivas licencias (MIT, Apache-2.0, BSD-3-Clause, ISC). Consulta el detalle dentro de la aplicación en **`Ajustes → Acuerdos legales`**.
