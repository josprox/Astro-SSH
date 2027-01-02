# Publicar AstroSSH para Windows

## Publicación automática en GitHub

Al subir una etiqueta estable nueva como `v0.3.6`, Actions compila las cinco plataformas y publica la release. Una subida normal a `main` solo ejecuta CI. Usa una etiqueta únicamente cuando quieras publicar el commit. Antes de etiquetar, sincroniza `VERSION` y aumenta el `versionCode` de Android respecto al último APK publicado.

```powershell
git tag v0.3.6
git push origin v0.3.6
```

También puedes usar **Build manual distribution** con `create_release=true`, una versión nueva y `release_type=published`. En ese caso el workflow crea la etiqueta antes de compilar. El token interno de Actions evita que esa etiqueta inicie una segunda ejecución. Si una compilación falla, reintenta la misma ejecución. Si cambias el código, usa una versión nueva. Para compilar sin reservar una etiqueta utiliza `create_release=false`.

El flujo verifica que la etiqueta apunta al commit compilado y no mueve etiquetas existentes. Para la API de releases utiliza la rama predeterminada como referencia de metadatos. Así se evita el [error 403 relacionado con cambios en los workflows](https://docs.github.com/en/rest/releases/releases#create-a-release) si avanza la rama durante la compilación. El proceso conserva los borradores para reintentar cargas interrumpidas y rechaza cambios en versiones públicas.

Para comprobar permisos sin publicar una versión selecciona `release_type=verify`. Ejecuta las pruebas locales de etiquetas y crea, carga, edita y elimina un borrador temporal. No modifica el catálogo estable ni envía paquetes a Microsoft.

## Elegir canal

Para GitHub Releases deja desactivados `store_signing` y `update_store_draft`. Solo se necesitan las claves Tauri. Los MSI y EXE de este canal carecen de Authenticode. El sufijo histórico `-store.msi` se conserva por compatibilidad con Astriom y no garantiza la certificación.

Para el envío MSI/EXE de Partner Center activa `store_signing`. Exige un certificado de confianza. La opción de actualizar el borrador también activa esa comprobación. Para recibir la firma gratuita de Microsoft usa un envío MSIX distinto, que requiere otro empaquetado.

## Microsoft Store con firma gratuita

Al publicar un release estable `vX.Y.Z` que coincida con `VERSION`, GitHub compila el MSIX, lo adjunta al release y lo envía a certificación con publicación inmediata tras la aprobación. El flujo de distribución llama directamente a `store-msix.yml` porque los releases creados con `GITHUB_TOKEN` no disparan el evento `release.published`. El evento cubre las publicaciones manuales en GitHub. Se excluyen borradores, versiones preliminares y el modo explícito de borrador MSI.

Configura las variables de Actions `MS_STORE_PRODUCT_ID`, `MS_STORE_CLIENT_ID`, `MS_STORE_TENANT_ID` y el secreto `MS_STORE_CLIENT_SECRET`. El envío MSIX usa la API de Windows y no necesita el Seller ID del flujo MSI. En **Microsoft Store MSIX → Run workflow** sobre `main`, elige `check` para comprobar acceso sin hacer cambios o `build` para generar solo el paquete. La primera publicación debe completarse en Partner Center.

Si hay un envío pendiente o una versión igual o superior ya publicada, el flujo se detiene sin sobrescribirla. Tras resolver un bloqueo, reintenta únicamente el trabajo fallido desde Actions. Si el error ocurrió después de crear un envío, revisa primero su estado en Partner Center.

### Empaquetado y envío manual

1. La identidad de **AstroSSH Desktop** ya está configurada en `distribution/windows/AppxManifest.xml`. Usa la ficha MSIX de JOSPROX MX.
2. Abre [Actions → Microsoft Store MSIX](https://github.com/josprox/Astro-SSH/actions/workflows/store-msix.yml), selecciona **Run workflow** sobre la rama deseada y espera a que termine el trabajo `bundle`. El workflow usa la versión de `VERSION` y compila para x64 y ARM64 en Windows.
3. En la ficha MSIX verifica que el nombre de identidad es `JOSPROXMX.AstroSSHDesktop` y que coincide el editor configurado en el manifiesto.
4. Descarga el artefacto **AstroSSH-Microsoft-Store**, extrae el ZIP y sube el archivo `.msixbundle` a **Paquetes**. No hay que indicar URL, arquitectura neutral ni parámetros silenciosos. Windows selecciona el paquete apropiado. [Microsoft gestiona la firma tras la certificación](https://learn.microsoft.com/windows/apps/package-and-deploy/code-signing-options).
5. La versión visible en la aplicación es `0.3.6`. Para cumplir la numeración de la Store se suma uno al componente mayor y se reserva el último en cero, de modo que se envía `1.3.6.0`. Mantén esa correspondencia en publicaciones sucesivas.
6. En las notas de certificación explica el uso de `runFullTrust` para el cliente nativo de escritorio, las sesiones SSH/SFTP, los túneles y la CLI. El alias de ejecución `astrossh.exe` lo administra Windows. El cliente MSIX abre la biblioteca de actualizaciones de Microsoft Store. Los MSI y EXE de GitHub mantienen su propio canal.

El paquete requiere Windows 10 de escritorio 2004 o posterior con WebView2 Runtime disponible. Antes de publicar, prueba en una instalación limpia con WebView2, valida la CLI y el acceso a los datos e identidades. Para instalar el paquete localmente hace falta una firma de prueba de confianza en ese equipo. No instales ambas ediciones sobre el mismo inventario sin una copia de seguridad.

## Preparación única en GitHub para descargas directas

En **Settings → Secrets and variables → Actions** configura los valores de la tabla. Ejecuta el workflow de distribución solo sobre código de confianza. Conserva una copia segura de las claves fuera del repositorio.

| Tipo | Nombre | Valor |
| --- | --- | --- |
| Secret | `WINDOWS_PFX_BASE64` | PFX de firma de código con cadena de confianza pública, codificado en base64 |
| Secret | `WINDOWS_PFX_PASSWORD` | Contraseña del PFX |
| Variable | `ASTROSSH_UPDATER_PUBLIC_KEY` | Contenido completo del archivo .pub generado por Tauri |
| Secret | `TAURI_SIGNING_PRIVATE_KEY` | Contenido completo del archivo privado de Tauri |
| Secret | `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Contraseña de la clave de Tauri |

Si ya tienes un par de claves del actualizador, reutilízalo. Si es la primera vez, en PowerShell desde el repositorio ejecuta lo siguiente y elige una contraseña.

```powershell
bun install --frozen-lockfile
bun run tauri signer generate -w "$HOME/astrossh-updater.key"
```

La clave privada se guarda en `astrossh-updater.key` y la pública en `astrossh-updater.key.pub`. Perder la privada impide actualizar automáticamente clientes que ya confían en esa clave.

El script actual admite firma Authenticode mediante PFX importable en un runner efímero de Windows. Si el proveedor usa un HSM o firma en la nube, integra su comando de firma en `scripts/windows-release.ps1` antes de publicar. La firma de Tauri sigue siendo necesaria. El certificado autofirmado de pruebas de v0.3.3 no cumple el requisito de confianza de Microsoft.

## Primera publicación con MSI en Partner Center (activa `store_signing`)

1. Sube los cambios al repositorio. En **Actions → Build manual distribution → Run workflow** deja `release_tag` vacío para tomar `VERSION`. Activa `build_windows`. Para una prueba usa `create_release=false`. Descarga los artefactos de la ejecución.
2. En máquinas de prueba x64 y ARM64 verifica instalación sin red con `msiexec /i "paquete.msi" /qn /norestart`, apertura de la GUI, CLI, desinstalación y actualización sobre la versión anterior. Comprueba que la bóveda y el inventario se conservan. Verifica ambas firmas de Windows con `Get-AuthenticodeSignature` en instaladores y ejecutables instalados. Comprueba el archivo `astrossh-channel.txt` junto al ejecutable, con contenido `msi` o `exe`.
3. Ejecuta el workflow con `create_release=true`, `release_type=published`, `build_windows=true` y `update_store_draft=false`. Incluye los demás sistemas que vayas a distribuir en esa versión. Evita promocionar manualmente borradores de prueba, ya que omitirías los controles de publicación estable.
4. Copia las dos URL del resumen de Actions. Comprueba la descarga pública sin sesión y que [Astriom v2](https://astriom.org/api/v2/version/com.josprox.astrossh) devuelve la etiqueta, el canal release y ambos MSI. El catálogo se consulta en modo lectura. Los manifiestos firmados de actualización provienen de los archivos `update-{arquitectura}-{formato}.json` de la misma release.
5. En **Partner Center → Paquetes → Agregar paquete** registra un MSI por arquitectura con URL fija, x64 o arm64, e idioma español. Para MSI la Store usa `/qn`. Si pide un valor explícito, introduce `/qn`. Deja sin marcar la casilla de instalación sin modificadores. Guarda, valida los dos paquetes y revisa los resultados antes de enviar. Si el validador rechaza las redirecciones de GitHub, aloja copias idénticas bajo URL HTTPS versionadas en tu CDN y mantén desactivada la sincronización del borrador desde GitHub.
6. Utiliza una nueva versión para cualquier cambio de binarios. No reemplaces archivos enviados a Microsoft. La primera actualización desde 0.3.3 requiere instalación manual.

## Actualizaciones posteriores de Partner Center

Asocia una aplicación de Microsoft Entra a Partner Center con acceso al producto. Guarda `MS_STORE_TENANT_ID`, `MS_STORE_CLIENT_ID`, `MS_STORE_SELLER_ID` y `MS_STORE_PRODUCT_ID` como **Variables** de Actions. Guarda `MS_STORE_CLIENT_SECRET` como **Secret**. Usa el identificador de producto de Partner Center y el identificador de vendedor de la cuenta.

Con ambos MSI ya registrados y un borrador disponible, activa `update_store_draft` en la publicación estable. El script comprueba las dos descargas, modifica únicamente la URL de cada paquete y solicita su carga en el borrador. Revisa la validación y envía manualmente a certificación. Si una operación falla, revisa ambas URL en Partner Center antes de completar el borrador. La release de GitHub puede haberse publicado ya.

## Comportamiento del cliente

El cliente estable selecciona el registro completo con `Canal=release`. Si la raíz es una beta, busca la estable en `Canales` y toma de ella `Version`, `Obligatoria` y `Plataformas`. Las versiones numéricas marcadas como `prerelease` siguen siendo betas. Si no existe una estable, no se propone ninguna instalación.

- Android, iOS, escritorio y CLI utilizan una caché de seis horas. `ASTROSSH_NO_UPDATE_CHECK=1` desactiva consultas automáticas. Los comandos interactivos sin caché lanzan una consulta en segundo plano y muestran el aviso en el siguiente uso. `astrossh update --check` fuerza una consulta y `astrossh update` muestra la URL si hay una versión posterior.
- En **Ajustes → General** puedes buscar versiones e instalar las actualizaciones de Windows. La instalación automática es opcional, con 30 segundos para posponerla. Cierra conexiones, túneles y transferencias antes de instalar. El control de actividad abarca la instancia gráfica actual. Comprueba por separado otras instancias o procesos CLI.
- La instalación automática requiere un instalador Windows con marcador de formato y clave pública configurada. El ZIP portable y los demás escritorios muestran la página de descargas. Android abre el enlace al APK universal y en iOS se muestra el enlace a la release para copiarlo. El IPA sin firmar requiere firma y aprovisionamiento. La aplicación nunca ejecuta una URL arbitraria recibida del catálogo.
- Para validar la actualización completa prueba dos versiones consecutivas firmadas con la misma clave Tauri. Confirma que MSI actualiza MSI, EXE actualiza EXE y que una firma alterada impide instalar.

[Requisitos MSI/EXE](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msi/app-package-requirements) · [API de Partner Center](https://learn.microsoft.com/en-us/windows/apps/publish/store-submission-api) · [Actualizador Tauri](https://v2.tauri.app/plugin/updater/)
