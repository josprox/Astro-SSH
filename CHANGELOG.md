# Registro de cambios

## 0.3.6 · Autenticación SSH, pestañas móviles e icono de Windows

- La CLI usa las llaves asignadas en la aplicación y admite claves PuTTY, OpenSSH y PEM en `connect` y `exec`. La opción `--password` permite solicitar la contraseña en la terminal.
- En pantallas táctiles se puede deslizar la barra de sesiones sin reordenarlas. La pestaña activa queda visible al cambiar de sesión.
- El paquete de Microsoft Store incluye iconos sin fondo de Windows en varios tamaños.
- Android usa el código de versión 7.

## 0.3.5 · Archivos, sesiones y túneles

- Selector de Archivos en iOS para claves SSH, copias y transferencias SFTP.
- Monitor de túneles con avisos, recuperación y revisión al volver del segundo plano.
- Mosaico de terminales, comandos para varias sesiones y panel de recursos.
- Corrección del arranque de Android y sincronización de la versión. Android usa el código 6.

## 0.3.4 · Actualizaciones y distribución

- Avisos de nuevas versiones desde Astriom v2 en Android, iOS, Windows, macOS, Linux y CLI.
- Comprobación manual desde Ajustes y con `astrossh update --check`.
- Instalación opcional de actualizaciones firmadas con Tauri en Windows MSI y EXE.
- ZIP de Windows con los dos ejecutables. Android usa el código de versión 5.

## Android 0.2.0 · Prueba móvil

- Biblioteca con búsqueda, perfiles locales y acceso rápido por SSH.
- Terminal táctil con Snippets, teclas de control, indicador de duración y reconexión.
- Seis temas, vista previa y tamaño de letra persistente.
- Prueba en emulador con contraseña. La autenticación con archivo sigue pendiente de validación.

## 0.3.3 · Diálogos integrados

- Formularios y confirmaciones de FerroSH para grupos, inventario, snippets, huellas, credenciales, copias y SFTP.
- Validación de grupos duplicados antes de guardar. Protección de cambios pendientes en el editor remoto al salir.

## 0.3.2 · Menús contextuales

- Menús de clic derecho en la biblioteca, navegación, pestañas, paneles, formularios y SFTP. Las operaciones de archivo usan la ruta sobre la que se abrió el menú.
- Snippets se abre por defecto al conectar y al reconectar.

## 0.3.1 · Acciones de sesión

- Ejecución directa de snippets desde el panel de la terminal y campos para variables.
- Menú contextual de la consola con navegación por teclado y acciones según el estado de la sesión.
- Resumen de cierre con duración, hora, reconexión y acceso a la salida en modo de lectura.

## 0.3.0 · Terminal y conexión

- Vista de progreso SSH con registro de etapas y reintento.
- Diez paletas ANSI con vista previa, familia de fuente, tamaño y cursor en vivo. Tema, familia y cursor se guardan en el almacenamiento local de la ventana.
- Panel plegable con detalles, historial por nombre de servidor, snippets y apariencia. Barra inferior con duración, dimensiones, búsqueda y acceso SFTP.

## 0.2.0 · Importación de claves y acceso a servidores

- Selección nativa de archivos desde Claves SSH, Identidades y el editor. Reconocimiento de PuTTY PPK 2 y 3, OpenSSH y PEM, nombre sugerido, sustitución de archivo y reintento de frase.
- Asignación de identidad durante la importación y gestión de servidores vinculados. Visualización y copia de la parte pública en un diálogo independiente.
- Cifrado local autenticado de secretos con clave individual en el llavero. La migración SQLite 002 conserva las referencias existentes. Usar el ejecutable actualizado después de abrir la base v2.
- Selector de conexión para SFTP y túneles, ajustes por secciones, corrección del resumen de transferencias y estado de sesión tras autenticar.

## 0.1.0 · compilación de evaluación para Windows x64

- Inicio del repositorio con Tauri 2, Rust, Vite, React, TypeScript estricto y Bun. Inventario SQLite v1 y preferencias locales.
- Servidores, identidades del sistema y gestión de huellas. Sesiones concurrentes con PTY, pestañas y terminal xterm.js.
- Directorios y operaciones SFTP, cola de transferencias, editor CodeMirror y detección de conflictos.
- Exportación JSON, ZIP y FSH, restauración selectiva y lector parcial de OpenSSH.
- Historial, snippets con confirmación, filtros y controles para túneles.
- Correcciones de compatibilidad con russh-sftp 4.0, caché de Bun y empaquetado del logotipo. Actualizados rusqlite a 0.44 y zip a 9.10.1 tras revisar avisos de RustSec.
- Instalador NSIS configurado para integrar WebView2 offline. Sin publicación ni firma.

Consulte [las pruebas y limitaciones](docs/ROADMAP.md) antes de usar con datos importantes.

## Interfaz de escritorio y arranque

- Inventario inicial, pestañas SSH y SFTP en la barra de ventana, búsqueda de destinos usuario@host y panel lateral de edición con vista previa.
- Detección de sistema operativo tras autenticar. Se prueban comandos fijos en canales independientes con límite de tiempo. Si el servidor deniega la consulta se conserva la información anterior para el mismo destino.
- Arranque con indicador, diagnóstico y enlace de reintento. Vite limita el rastreo a index.html y excluye las cachés y archivos de compilación de la vigilancia de cambios.
