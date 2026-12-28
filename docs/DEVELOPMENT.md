# Desarrollo

Consulta la [guía de distribución de Windows](DISTRIBUTION.md) para configurar firmas, actualizaciones y Microsoft Store.

Requisitos de desarrollo en Windows x64 validados en este entorno con Rust estable MSVC 1.99.1, Visual Studio 18 (C++, SDK de Windows), Bun 1.4.4 y WebView2. Node 24.21 estaba disponible para ejecutar las herramientas de JavaScript. Bun gestiona paquetes y scripts. Tauri CLI 2 se instala desde el lockfile.

```powershell
bun install --frozen-lockfile
bun run tauri:dev
```

Vite por sí solo carece del puente nativo. Su puerto de desarrollo en loopback es 1420. Si la caché de Bun mezcla versiones, usa `bun install --frozen-lockfile --force --backend copyfile --cache-dir .bun-local`.

## Verificación y empaquetado

```powershell
bun run lint
bun run test
bun run build
cargo test --manifest-path src-tauri/Cargo.toml
bun audit
bun run tauri:build --bundles nsis
```

El último comando descarga herramientas de empaquetado y WebView2 en la máquina de desarrollo. El binario con recursos integrados queda en src-tauri/target/release/ferrosh.exe y el instalador en bundle/nsis. Para generar solo el ejecutable usa `bun run tauri:build --no-bundle`. El build de Cargo sin Tauri puede usar la URL de desarrollo. Formatea con `bun run format` y `cargo fmt --manifest-path src-tauri/Cargo.toml`.

## Prueba adicional aislada

Solo para QA, Python con AsyncSSH. Necesita permiso para crear y borrar una entrada temporal con UUID en el almacén del sistema. El script usa un puerto aleatorio en 127.0.0.1, un directorio temporal, un secreto aleatorio y claves efímeras. No inicia un servicio persistente. También utiliza los vectores públicos de prueba de ssh-key 0.7.1 en el registro de Cargo para probar PPK RSA de 3072 bits con y sin frase y autenticar una sesión local. No reutilices esas claves fuera de la prueba.

```powershell
python -m venv .venv
.venv/Scripts/python -m pip install asyncssh==2.25.0
.venv/Scripts/python tests/loopback.py
```

Para validar manualmente en una VM limpia, instalar sin red, registrar un host de laboratorio, editarlo y reiniciar. Abrir dos sesiones con la misma identidad. Subir y descargar un archivo grande, comprobar su contenido, cancelar otro y verificar el destino. Editar un texto, simular cambios externos, cerrar las sesiones y exportar FSH. Restaurar en un perfil limpio, volver a verificar la huella y conectar. Probar el rechazo de clave cambiada y la negativa a borrar una identidad referenciada.

## Plataformas pendientes

macOS necesita Xcode y llavero de usuario. Linux requiere WebKitGTK 4.1, GTK y D-Bus con Secret Service. Revisar dependencias de compilación y paquetes en cada distribución. Validar x64 y ARM64 en máquinas nativas, incluidos permisos, rutas, teclados y llavero. Los iconos se regeneran con `bun run tauri icon logo.svg`.

## Comprobación de arranque

Ejecuta bun run test para comprobar la transición entre el indicador inicial, el inventario y los errores de carga. Con bun run tauri:dev comprueba que aparezca Servidores, abre Nuevo servidor y verifica que se muestre el panel derecho. Cierra la aplicación y ejecuta el binario de producción con Vite detenido. El arranque empaquetado carga los recursos locales incluidos por Tauri. La caché .bun-local y los árboles de compilación quedan fuera de la vigilancia de Vite.
