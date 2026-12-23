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
```

## Licencia

Distribuido bajo la **[AstroSSH Source-Available Non-Redistribution License](LICENSE)**.  
Puedes **ver, estudiar, editar y modificar** el código para uso personal o interno. **No se permite redistribuir** el código ni compilaciones derivadas sin autorización escrita del autor.

Las bibliotecas de código abierto utilizadas conservan sus respectivas licencias originales; puedes revisarlas en **`Ajustes → Acuerdos legales`**.
