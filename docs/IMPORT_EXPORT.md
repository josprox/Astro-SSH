# Portabilidad v1

En Ajustes, selecciona servidores. Se incluyen todos los grupos, identidad y tipo de cada credencial, snippets y preferencias. No se exportan sesiones, huellas ni historial. Seleccionar un subconjunto de servidores no limita las identidades. Las notas y los comandos se incluyen tal como se escribieron.

* JSON guarda version=1 y data. ZIP contiene ferrosh.json. Ambos omiten los secretos del llavero.
* FSH contiene la cabecera ASCII FERROSH1, 16 bytes de salt, 12 de nonce y el texto cifrado con etiqueta de AES-256-GCM. Argon2id v19 deriva 32 bytes con 64 MiB, tres pasadas y paralelismo 1. Cada operación usa aleatoriedad del sistema. Contraseña mínima de 12 caracteres, sin recuperación. Incluye contraseñas y, con autorización explícita, claves privadas y sus frases.
* Tamaño máximo de entrada y JSON de 16 MiB. Se valida versión, esquema, identificadores y referencias. Las versiones desconocidas se rechazan. Las migraciones de SQLite están en src-tauri/migrations. La versión local 2 agrega almacenamiento cifrado y mantiene el formato de copias v1. Los binarios anteriores a 0.2.0 rechazan la base actualizada. Al incorporar un formato nuevo, conservar el lector v1 y migrar antes de validar.

La vista previa de restauración conserva secretos en Rust y muestra metadatos. Se desmarcan destinos repetidos. Las entradas seleccionadas reciben nuevos UUID y se reasignan dependencias. Las preferencias requieren selección explícita. Una identidad sin secreto deberá completarse en Identidades. La selección de extras agrega también snippets e identidades sin usar.

La importación OpenSSH acepta bloques Host literales con User, HostName, Port y ServerAliveInterval. IdentityFile, ForwardAgent y ServerAliveCountMax se anotan para revisión. ProxyJump activo, Match, Include, ProxyCommand, patrones y otras directivas incompatibles se rechazan. El parser es limitado y usa el último valor repetido. No ejecuta comandos ni lee automáticamente las claves referidas.
