# FerroSH | Decisiones y plan técnico

## Núcleo y componentes compartidos

- **Rust**. La biblioteca `src-tauri/src/lib.rs` inicia Tauri, registra una sola lista de comandos y administra SQLite, identidades, sesiones, transferencias y copias. El ejecutable de Windows llama a esa biblioteca. Android carga su variante cdylib mediante el punto de entrada móvil de Tauri.
- **Interfaz**. Vite compila una sola aplicación en `src`. Los controles reutilizables viven en `src/ui`. Las vistas componen esos controles y usan las mismas interfaces de `src/model.ts` y el transporte de Tauri en `src/runtime.ts`. Los estilos compartidos definen colores, estados y proporciones. `phone.css` adapta la distribución y el área táctil.
- **Servicios del sistema**. En Android, `android.rs`, `documents.rs` y `keystore.rs` enlazan el selector de documentos y el llavero con la actividad de Tauri. Los archivos de `mobile` son las fuentes de la integración. El directorio `src-tauri/gen` es generado. Windows usa rfd y keyring.
- **Evolución**. Para agregar una función, define su modelo y comando una vez, reutiliza los componentes del catálogo y prueba la vista con ratón, teclado y pantalla estrecha. Una función que requiere nuevas APIs del sistema necesita su correspondiente adaptador y pruebas en cada plataforma.


Auditoría inicial en Windows x64 MSVC con Visual Studio 18, Rust y Cargo 1.99.1, Bun 1.4.4. Directorio vacío. Sin cargo-tauri global ni sshd en PATH. Usar CLI local y servidor efímero de pruebas.

Una aplicación en raíz con módulos por responsabilidad evita publicar crates internos prematuramente. React mantiene selección, pestañas y formularios. El proceso Rust posee SQLite, secretos, transporte y diálogos de archivos. IPC tipado mediante serde. Una sola ventana local. Sin backend web.

1. Arranque con migración SQLite y carga del inventario. Validar build Vite, CLI y pruebas nativas.
2. Hosts con UUID, destino, usuario, grupo, etiquetas, identidad opcional y opciones. Identidades con UUID independiente como referencia del llavero. Preferencias, snippets e historial separados. Verificar referencias y duplicados antes de escribir.
3. [ssh2](https://docs.rs/ssh2/) integra SFTP pero añade libssh2 y bloqueo por sesión. Elegimos [russh](https://docs.rs/russh/) con Tokio y [russh-sftp](https://docs.rs/russh-sftp/) para multiplexar canales asíncronos. Verificar clave por host y puerto antes de autenticar. PTY por pestaña, salida binaria, limpieza al cerrar.
4. SFTP bajo demanda. Rutas remotas POSIX, selección local nativa, transferencias por bloques con límites y cancelación. Probar con ficheros temporales y controlar conflictos del editor.
5. Copias versionadas con importación previa en memoria y confirmación explícita. Probar corrupción y restauración. SQLite y llavero carecen de transacción común, evitar reemplazos destructivos.
6. Extender con snippets, búsqueda, historial, túneles y lectura limitada de OpenSSH.
7. Revisar dependencias, permisos, desconexión y pruebas de integración aisladas.
8. Verificar compilaciones y empaquetado por arquitectura antes de declarar soporte. No publicar.
