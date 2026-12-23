# Estado por fase

0 · Entorno auditado y diseño documentado. Ver ARCHITECTURE.md.


1 · Base implementada en Windows x64. React y Vite compilan, SQLite aplica 001.sql y Tauri aloja la interfaz. Falta probar máquinas limpias y otras arquitecturas.
2 · CRUD, favoritos, etiquetas, grupos simples y llavero implementados. Verificados formularios y persistencia y uso de una contraseña temporal del Administrador de credenciales. Pendiente validar claves de distintos formatos y tamaños, agente y los almacenes de macOS y Linux.
3 · Prueba real con dos sesiones simultáneas, huella inicial, rechazo de clave cambiada, autenticación y PTY. Pendiente validar sesiones prolongadas, señales, reconexiones bajo pérdidas y métodos interactivos adicionales. El servidor Python puede registrar WinError 10054 al cerrar conexiones rechazadas.
4 · Verificados listado, creación exclusiva, escritura, lectura, edición atómica, conflicto, copia, renombrado y borrado por SFTP. Probado flujo sintético de 64 MiB y cancelación en Rust. Pendientes pruebas de los diálogos de subida y descarga, árboles grandes, archivos especiales, rendimiento y pausa reanudable. Las métricas de directorio son por archivo. El reintento inicia otra selección.
5 · Copias implementadas con creación exclusiva. Pruebas de cifrado, alteración, rechazo de secretos en JSON y selección de duplicados en la interfaz. Falta un ciclo de restauración integral con llavero real en un perfil limpio.
6 · Snippets, historial limitado a los 500 últimos eventos, búsqueda local, túneles en loopback y OpenSSH parcial. Sin pruebas integrales de túneles, ProxyJump, importación avanzada de directivas ni búsqueda de contenido de sesiones.
7 · Pasaron cinco pruebas unitarias Rust, una integración separada con AsyncSSH y cuatro de React con el IPC simulado solo en pruebas. Bun audit revisó 307 paquetes. El filtro local tests/advisories.py cotejó versiones de Cargo.lock con el catálogo RustSec y señaló tres dependencias sin mantenimiento (zbus_names, zvariant y zvariant_derive) tras actualizar ZIP y SQLite. No equivale a cargo audit, que no estaba instalado. Pendiente auditoría independiente, actualización firmada, pruebas de carga y revisión de advertencias de estilo. No usar todavía como única copia de credenciales.
8 · Objetivo de esta entrega Windows x64 con NSIS y WebView2 sin conexión. Pendientes firma, instalación en VM sin red, verificación ARM64, Linux y macOS. No se ha distribuido nada.

## Validación pendiente de producto

Subgrupos, notificaciones del sistema, actualización automática verificada, historial opcional de terminal, tratamiento específico de archivos de configuración y protección ante cierre forzado del editor requieren trabajo adicional. La primera versión está destinada a pruebas locales.
Verificación local de entrega · Compilación optimizada y NSIS x64 completados con ZIP 9.10.1 y libsqlite3-sys 0.41.0. Arranque directo del ejecutable confirmado visualmente. Inicio muestra el inventario vacío, navegación y acciones. Instalador de 298,32 MiB generado, sin ejecutar.
