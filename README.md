# Arc Shortcuts

Extensión propia y editable para alternar entre las dos últimas pestañas de la ventana actual de Chrome. Pulsas una vez: A → B. Vuelves a pulsar, soltando las teclas entre pulsaciones: B → A. Las pestañas pueden estar en cualquier posición de la barra.

## Los dos atajos

| Función | Configuración |
| --- | --- |
| Contraer o expandir la barra lateral | Command + S, mediante un atajo de aplicaciones de macOS para Google Chrome y el comando `Collapse Vertical Tabs`. El comando Guardar sigue disponible en el menú Archivo. |
| Alternar las dos últimas pestañas | La extensión incluye Control + Q en Mac (Alt + Q en Windows/Linux) como atajo estándar. También funciona al pulsar su icono. |
| Usar exactamente Control + Tab | Requiere una asignación adicional en Chrome. No está configurada solo por descargar este proyecto. Véase la sección avanzada. |

## Instalar y editar

1. En el perfil de Chrome donde quieras usarla, abre el administrador de Extensiones desde el menú de Chrome.
2. Activa el modo de desarrollador y elige **Cargar descomprimida**.
3. Selecciona la carpeta `extension` de este proyecto. Así puedes editar sus archivos directamente.
4. Abre dos pestañas, visita A y luego B, y prueba Control + Q dos veces. Cada pulsación completa debe alternar entre ellas. Si ese atajo ya pertenece a otra extensión, asígnale uno libre en Atajos de teclado.
5. Repite la instalación en tu otro perfil. Cada perfil mantiene su propio estado.

Después de editar `extension/`, ejecuta las comprobaciones y pulsa Recargar en la tarjeta de Arc Shortcuts del administrador de Extensiones. No necesitas instalar dependencias. Al recargar se borra la memoria temporal de la extensión.

```sh
npm test
npm run check
npm run package
```

El paquete genera `dist/arc-shortcuts/` y `dist/arc-shortcuts-0.1.0.zip`. Son copias del mismo código de `extension/`. También se incluye un archivo de hashes. Si eliges cargar la copia de `dist/`, debes volver a generar el paquete después de cada edición.

## Asignar exactamente Control + Tab

Chrome no admite `Tab` en las teclas estándar del manifiesto de una extensión. Añadir `MacCtrl+Tab` al JSON impediría cargarla. Por eso el paquete incluye un atajo válido y mantiene este ajuste separado.

La página **Opciones** de Arc Shortcuts muestra el atajo que Chrome tiene registrado y un texto de configuración avanzado con el ID real de esa instalación. Ese texto invoca `chrome.developerPrivate.updateExtensionCommand` únicamente para el comando `toggle-last-tab` de Arc Shortcuts. La extensión **no ejecuta** el texto ni usa esa API privada.

Si se decide hacer esa asignación, las instrucciones están en Opciones → **Usar exactamente Control + Tab**. Es un paso manual en las herramientas para desarrolladores de la página de atajos de extensiones. Usa una función interna que puede cambiar con una actualización de Chrome. Si Chrome la rechaza o muestra una advertencia de seguridad, conserva Control + Q; no hace falta desactivar protecciones.

La configuración de Control + Tab solo se considera terminada después de demostrar A → B → A con las teclas reales en cada perfil. Las pruebas automáticas del proyecto verifican la alternancia, pero no prueban esa asignación privada ni la instalación en un perfil del usuario.

Referencias: [API de comandos de Chrome](https://developer.chrome.com/docs/extensions/reference/api/commands), [descripción pública del ajuste avanzado](https://fwextensions.github.io/QuicKey/ctrl-tab/).

## Qué guarda y qué puede hacer

- Pide únicamente el permiso `storage`.
- Guarda en `chrome.storage.session` dos identificadores numéricos de pestañas por ventana y un número de versión del formato. No guarda direcciones ni títulos.
- Usa identificadores, ventana, estado activo y fechas de último uso que Chrome expone sin el permiso `tabs`.
- No pide permisos de historial, marcadores, páginas, `activeTab`, `scripting` ni sitios. No lee el contenido de páginas ni ejecuta código dentro de ellas.
- No usa almacenamiento sincronizado, telemetría, bibliotecas externas, servidor, descargas de código ni conexiones de red. La política de contenido bloquea conexiones de red desde sus páginas.
- No mueve, fija, cierra, recarga ni navega pestañas. Solo cambia cuál está activa dentro de la ventana actual. El botón de Opciones abre la página interna de atajos únicamente cuando tú lo pulsas.
- No funciona en incógnito. Desactivarla, recargarla, actualizarla o cerrar Chrome borra su memoria de sesión.

Si todavía no tiene una pestaña anterior y Chrome no entrega datos de uso, no inventa una a partir de su posición. Visita dos pestañas para establecer el par. Si una se cierra o cambia de ventana, la siguiente pulsación reconstruye el par con las pestañas que siguen disponibles.

Al iniciar una sesión nueva, el primer par puede reconstruirse a partir de las fechas de uso de las pestañas abiertas. Chrome no garantiza el orden histórico cuando esas fechas faltan o coinciden. Tras visitar dos pestañas, la extensión conserva el par observado.

## Archivos

- `extension/mru.js`: estado de las dos últimas pestañas por ventana.
- `extension/controller.js`: eventos de Chrome, cola de comandos y almacenamiento temporal.
- `extension/background.js`: entrada del proceso de la extensión.
- `extension/options.*` y `extension/setup.js`: ajustes e instrucciones.
- `test/`: pruebas con una API de Chrome simulada que rechaza lecturas de datos sensibles.
- `scripts/`: validación y empaquetado.

No hay cuenta, publicación en la tienda ni conexión a otros servicios. El código queda bajo licencia MIT a nombre de Anthony Manotoa.

## Deshacer

Desactiva o elimina Arc Shortcuts desde Extensiones. Para recuperar Command + S como Guardar, elimina solamente la entrada **Google Chrome → Collapse Vertical Tabs** de Ajustes del Sistema → Teclado → Atajos de teclado → Atajos de aplicaciones.
