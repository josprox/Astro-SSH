# Funciones de Lux en AstroSSH

Comparación de la copia local de Lux con AstroSSH 0.3.4. Revisé la documentación de uso, los módulos del proyecto y la implementación de las funciones elegidas. La copia de Lux no es una dependencia de compilación. El código nuevo usa React, xterm.js y los comandos Tauri existentes. No hace falta instalar el motor de Lux.

## Probar las funciones incorporadas

1. En una ventana de más de 820 px, abre dos o más terminales SSH. El mosaico se activa automáticamente. **Automático** permite elegir cuadrícula, columnas, filas o una terminal principal a la izquierda. Con tres sesiones, el ajuste automático ocupa las tres zonas sin dejar huecos. Haz doble clic en el título para ampliar una terminal y pulsa **Mosaico** para regresar. Con más de cuatro sesiones, elige otra pestaña para ver el grupo que la contiene.
2. Marca las sesiones en la barra del mosaico. Escribe un comando de una línea, por ejemplo `uptime`, pulsa **Enviar** y revisa los destinos. Se indica PROD según las etiquetas, el grupo o el nombre. Comprueba qué programa recibe la entrada en cada terminal. El envío añade Enter y su resultado indica entrega al canal, sin verificar la salida del comando. La escritura normal, el pegado y los snippets siguen siendo individuales.
3. Abre un archivo de texto en SFTP, modifícalo y guárdalo. **Versiones anteriores** recupera el texto en el editor. Pulsa Guardar para escribirlo en el servidor. Si confirmas un conflicto se conserva la versión remota reemplazada. El historial se separa por sesión y ruta, con 20 versiones por archivo y un presupuesto global estimado de 32 MiB de texto. Se descarta al cerrar la sesión o desmontar el explorador. No se guarda en disco ni se incluye en respaldos. JavaScript no garantiza el borrado inmediato en memoria.
4. En **Ajustes → Copias e importación**, selecciona un CSV o TSV UTF-8 de hasta 2 MiB. Se admiten coma, punto y coma y tabulador. Revisa el listado antes de añadirlo. Dirección, usuario y puerto identifican duplicados. Las identidades se asignan después desde AstroSSH.

```csv
nombre,host,usuario,puerto,grupo,etiquetas,protocolo
Web,web.example.org,ana,22,Servicios,prod,ssh
Archivos,files.example.org,ana,2222,Servicios,qa,sftp
```

## Máquinas y comandos

Pulsa **Todas** en la barra lateral o encima del mosaico. La vista reúne todas las pestañas de terminal abiertas, incluidas las que están fuera del grupo visible. Las pestañas SFTP y los servidores guardados sin conexión quedan fuera. Si hay varias terminales en el mismo host, cada una recibe los comandos por separado y muestra las métricas del mismo servidor.

La vista actualiza CPU, RAM, disco y red cada tres segundos en servidores Linux compatibles. El gráfico registra el último minuto mientras está abierta. Puedes pausar las consultas y abrir una terminal desde la flecha de su tarjeta. Solo las terminales conectadas se pueden seleccionar para enviar comandos. **Volver** o Escape regresa al mosaico con el borrador y conserva únicamente los destinos visibles. El botón de ampliar junto a la X de cada panel lateral permite utilizar todo el espacio de las terminales.

## Segunda etapa

En una terminal SSH conectada, abre **Sesión** para consultar CPU, memoria, disco raíz y tráfico de red agregado sin la interfaz de bucle local. El monitor toma una muestra cada tres segundos mientras el panel está activo. CPU y velocidades necesitan dos muestras. Requiere un servidor Linux con `/proc`, `MemAvailable`, `awk` y `df`.

El panel **Contenedores** consulta Docker, Podman, LXC y las máquinas virtuales del nodo Proxmox cada 20 segundos. Incluye recursos detenidos y distingue motores ausentes, listas vacías y consultas fallidas. Usa los contextos y permisos del usuario remoto.

Ambas vistas permiten pausar y actualizar. Al ocultar la ventana, cambiar de sesión o cerrar el panel se detiene el muestreo. Una consulta en curso puede terminar en segundo plano. El backend acepta dos consultas predefinidas en canales independientes de la sesión SSH, con límites de duración y salida. No requiere instalar un agente.

Para que los archivos sigan a la terminal, activa **Sesión → Seguir directorio en SFTP**, ejecuta `cd` y abre **Archivos SFTP** desde esa terminal. AstroSSH acepta avisos OSC 7 con ruta absoluta y autoridad vacía o coincidente con el destino. Si el shell no los emite, **Activar avisos en Bash** ofrece añadir una función a `PROMPT_COMMAND` de Bash 5.1 o superior, previa confirmación. Úsalo solo en el prompt original. No modifica archivos de inicio. Desmarcar el seguimiento detiene la navegación y cerrar la sesión elimina el ajuste temporal de Bash.

El seguimiento se limita a la sesión y a la dirección terminal → SFTP. La ruta recibida se usa para listar carpetas, nunca para ejecutar comandos. Un editor abierto conserva su contenido. Al cerrarlo se puede aplicar el último directorio recibido. Las rutas pueden diferir si el servidor restringe SFTP a otra raíz.

## Tercera etapa

- En **Contenedores**, pulsa **Abrir terminal** junto a un contenedor activo. Docker y Podman requieren que la imagen tenga `/bin/sh`. LXC usa `pct enter` con los permisos disponibles en el nodo.
- En **Proxmox VM**, el listado de `qm list` corresponde al nodo SSH conectado. **Abrir consola serie** usa `qm terminal` y requiere una VM activa con puerto serie y consola configurados. No se modifica la VM.
- En **tmux y screen**, pulsa **Retomar sesión**. La lista se actualiza cada diez segundos. Se usan los sockets predeterminados del usuario SSH. Para desconectarte sin finalizar la sesión, en la configuración predeterminada pulsa Ctrl+B y luego D en tmux, o Ctrl+A y luego D en screen.
- Cada destino abre una pestaña con su propia conexión SSH y PTY. Volver a elegirlo activa la pestaña existente. Si el recurso cambió, vuelve a consultar la lista desde la terminal original. Cerrar la pestaña no detiene el contenedor ni la VM.
- SFTP, el inventario y las métricas siguen asociados al host SSH. El seguimiento de directorio queda deshabilitado en estas consolas. Los comandos escritos y los snippets sí se envían al destino de la pestaña.

## Docker, reconexión y uso de la terminal

El panel se abre desde **Docker / VM**. Si aparece **Permiso denegado**, el canal independiente de inventario no tiene acceso al servicio. Un `sudo -i` en la terminal solo cambia ese shell. Selecciona **Usar sudo para Docker** para consultar el inventario con los permisos de sudo disponibles en el servidor. Este ajuste se aplica a Docker en esa pestaña y a las consolas que abras desde ese listado. No modifica grupos, permisos ni configuración del servidor.

Primero se prueba sin pedir contraseña. Si el servidor la requiere, puedes autorizar una consulta única. La contraseña se envía por la entrada estándar del canal SSH, sin guardarla. La consulta queda en pausa. Reanudar vuelve al modo sin contraseña. Una consola nueva puede solicitar autenticación en su propio terminal. Si el servidor exige una TTY para sudo o deniega el comando, la consulta puede seguir bloqueada.

La reconexión automática está siempre activa ante una caída de transporte. El primer intento empieza a los tres segundos y la espera aumenta hasta treinta segundos. Se conserva el destino, sin recuperar el estado interno del shell ni reenviar comandos. Una salida normal, un rechazo de autenticación o un cambio de huella no provocan reconexiones continuas.

Usa la barra lateral para cambiar de panel y el botón de concentración junto a SFTP para ampliar la terminal. El buscador de contenedores filtra nombres, imágenes, identificadores y estados.

## Comparación y trabajo pendiente

| Área | Lux | AstroSSH y siguiente paso |
| --- | --- | --- |
| Inventario | Carpetas, favoritos, etiquetas, búsqueda, inventario de texto | Grupos, favoritos, etiquetas y búsqueda disponibles. Evaluar jerarquía y vista de diferencias antes de sincronizar inventarios. |
| Migración | OpenSSH, CSV, PuTTY, WinSCP, MobaXterm, SecureCRT, mRemoteNG, RDCMan, RDM y Ansible | OpenSSH parcial y respaldos propios. Se añadió CSV/TSV. Faltan adaptadores para los demás formatos, con archivos de prueba sin secretos. |
| Terminal | Ghostty, arrastre y división, hasta 16 paneles, difusión de teclado | xterm.js con búsqueda, snippets y controles móviles. Mosaico de hasta cuatro y envío explícito. Pendientes distribución manual y atajos configurables. |
| SSH | Saltos, certificados, agente, túneles y SOCKS | Conservar verificación de huellas, bóveda y túneles locales, remotos y dinámicos. ProxyJump importado queda como descripción. Implementar verificación por salto y revisar compatibilidad de certificados y agentes. |
| Archivos | Sigue el directorio, acceso mediante sudo, apertura desde shell, copias .bak | Doble panel, cola y seguimiento opcional OSC 7. Pendientes elevación de permisos y apertura desde el shell. |
| Edición | Versiones en memoria y teclas Vim o nano | CodeMirror y control de conflictos con versiones temporales. Faltan mapas de teclado y copia opcional en servidor. |
| Monitorización | CPU, RAM, red, discos, disponibilidad | Monitor de Linux en el panel de sesión. Pendientes otros sistemas, más puntos de montaje y disponibilidad. |
| Sesiones remotas | Docker, Podman, Proxmox, tmux, screen, herdr | Consolas Docker, Podman y LXC, VM del nodo Proxmox, tmux y screen. Pendientes inventario de clúster y herdr. |
| Terminal local | PowerShell, cmd, Git Bash y WSL | Requiere PTY nativa de escritorio y distinguir sesiones locales de SSH en la interfaz. |
| Escritorio remoto | VNC por SSH, RDP y X11 en Windows | Requieren transporte, renderizado y gestión de teclado y ratón propios. Priorizar VNC por túnel SSH y mantener las funciones por plataforma separadas. |
| Apariencia | Temas Ghostty, fondos, desenfoque, transparencia | Paletas globales y de terminal, fuentes y cursor. Pendiente traductor de paletas y fondos opcionales. |
| Seguridad y preferencias | Protección de producción, confirmación de pegado, bloqueo de bóveda, registro y restauración de pestañas | Existen avisos para snippets y reconexión opcional. Se añadió confirmación de envío múltiple. Revisar por separado pegado multilínea, cierre de producción y bloqueo por inactividad. |
| Distribución | Actualizador, localización inglesa y china, Linux preliminar | Conservar actualizaciones y flujos de escritorio y móvil de AstroSSH. Evaluar localización y Linux con pruebas específicas. |

## Referencias para mantenimiento

En Lux, revisar `crates/app/src/together.rs`, `versions.rs`, `crates/core/src/import/table.rs`, `crates/ssh/src` y las guías de `docs/wiki`. En AstroSSH, los cambios principales están en `src/Mosaic.tsx`, `src/versions.ts`, `src/CsvImport.tsx`, `src/Terminal.tsx`, `src/Explorer.tsx` y `src/main.tsx`. Las pruebas de regresión están en `src/lux.test.tsx`.

Antes de publicar, probar con dos servidores de desarrollo, un cierre durante el envío, un conflicto real de escritura SFTP y una ventana estrecha. La suite de interfaz simula el transporte SSH.
