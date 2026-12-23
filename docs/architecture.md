# Arquitectura de MAST-web

## Visión general

MAST-web es una **aplicación de página única estática** pensada para GitHub Pages. No existe backend, API remota, cuentas ni telemetría. Todo el procesamiento ocurre en el navegador:

```
┌──────────────────────────────────────────────────────────────────────┐
│ Navegador                                                            │
│                                                                      │
│  React + TypeScript (hilo principal)                                 │
│  ├─ Editor de texto (CodeMirror 6 + StreamLanguage MAST)             │
│  ├─ Editor visual (formulario → generador de .txt MAST)              │
│  ├─ Visor de resultados (parser + tablas + salida en bruto)          │
│  ├─ Historial y preferencias (IndexedDB + localStorage)              │
│  └─ MastRunner (cliente del worker, timeout y cancelación)           │
│                │ postMessage({model, tool, options})                 │
│                ▼                                                     │
│  Web Worker dedicado (mast.worker.ts)                                │
│  ├─ fetch + WebAssembly.compile (módulo cacheado en el worker)       │
│  ├─ @bjorn3/browser_wasi_shim (WASI preview1)                        │
│  ├─ PreopenDirectory(".", { "model.txt": File(model) })              │
│  ├─ args: ["mast_analysis.wasm", tool, ...opciones, "model.txt"]     │
│  └─ captura stdout/stderr y código de salida                         │
│                │                                                     │
│                ▼                                                     │
│  mast_analysis.wasm  ← código Ada real de MAST 1.7.0.1               │
│                         (GNAT-LLVM 16.1.5, wasm32-wasip1,            │
│                          rts-wasm-wasi-eh, pila de 16 MiB)           │
│                                                                      │
│  Service Worker (sw.js generado en el build)                         │
│  └─ precache de HTML, JS/CSS, wasm, ejemplos e iconos                │
└──────────────────────────────────────────────────────────────────────┘
```

## Por qué el motor es el Ada real de MAST

El objetivo es que los resultados provengan del mismo código que la herramienta nativa, no de una reimplementación en TypeScript. El submódulo `third_party/mast` fija MAST en el commit `8267d1236136adce25557acfe4245dd5a70e697f`. El build:

1. copia el submódulo a `build/mast-src/` (nunca lo modifica);
2. copia `wasm/mast_analysis_wasm.gpr` y los stubs de `wasm/stubs/` en `build/mast-src/mast_analysis/`;
3. compila con GNAT-LLVM 16.1.5 y `gprbuild` 26.0.1 usando `--target=llvm --RTS=.../rts-wasm-wasi-eh`;
4. enlaza con `--sysroot=.../share/wasi-sysroot`, `-resource-dir=.../lib/clang/21` (donde el paquete Linux incluye `libclang_rt.builtins.a`) y `-Wl,-z,stack-size=16777216`.

La pila de 16 MiB es imprescindible: con la pila por defecto el parser de MAST falla en `fgetc`. El binario resultante pesa ~7,2 MB.

### Adaptaciones del código de MAST

Solo se sustituyen dos cuerpos Ada que usan construcciones no disponibles en el runtime WASI (`Ada.Numerics.Discrete_Random` y `select ... then abort`/`Ada.Numerics`):

- `Mast.Linear_Priority_Assignment_Tools.Simulated_Annealing` (`wasm/stubs/mast-linear_priority_assignment_tools.adb`)
- `Mast.Linear_Scheduling_Parameters_Assignment_Tools.HOSPA` (`wasm/stubs/mast-linear_scheduling_parameters_assignment_tools.adb`)

Los stubs lanzan `Program_Error` con un mensaje explícito si se invocan. Las herramientas asociadas no se ofrecen en la interfaz web. El resto del análisis (parser, `default`, `classic_rm`, `non_preemptive_rm`, `edf_monoprocessor`, `offset_based_approx`, `holistic`, etc.) es código MAST sin modificar.

La entrada XML de MAST (`mast_xml_convert`) requiere lanzar un proceso externo, algo que no es posible en el sandbox WASI; por eso la aplicación trabaja con el formato texto `.txt`.

## Flujo de una ejecución

1. La UI obtiene el texto del modelo: contenido del editor de texto o `.txt` generado por el editor visual (con validación previa del formulario).
2. Se construyen las opciones: `-v`, `-c`, `-s` según las casillas (solo si la herramienta no es `parse`). **Las opciones van antes del fichero de entrada** porque el parser de argumentos de `mast_analysis` interpreta el último argumento como fichero de entrada.
3. `MastRunner` crea (o reutiliza) el worker y envía `{id, wasmUrl, model, tool, options}`. El worker descarga y compila el `.wasm` una sola vez y lo cachea en memoria.
4. En el worker se crea un sistema de ficheros virtual nuevo por ejecución con `model.txt`, stdin vacío y `ConsoleStdout` para stdout/stderr. El entorno es `TZ=CET`. `wasi.start(instance)` devuelve el código de salida.
5. El worker devuelve `{exitCode, stdout, stderr, durationMs, error}`. La UI interpreta la salida con `parseMastOutput` y guarda la ejecución en IndexedDB.
6. Si el usuario cancela o vence el tiempo máximo, el hilo principal **termina el worker** (`worker.terminate()`) y resuelve la ejecución con estado `CANCELLED` o `TIMEOUT`. El siguiente análisis crea un worker nuevo.

Detalle importante: MAST devuelve código de salida `0` tanto para `DONE` como para `NOT-SCHEDULABLE`; el estado real se deduce de la línea `Final analysis status:` y de los mensajes de la salida. Los errores de restricción y de sintaxis sí devuelven código distinto de cero.

## Interpretación de resultados (`web/src/lib/mastOutput.ts`)

La salida de MAST tiene tres partes:

1. **Cabecera legible**: versión, fichero de entrada, mensajes de consistencia, avisos, restricciones no cumplidas, etc.
2. **Bloque de resultados** opcional con el formato propio de MAST (`Real_Time_Situation (...)`, `Transaction (...)`, `Processing_Resource (...)`).
3. **Línea final** `Final analysis status: ...`.

El parser:

- extrae la versión y el estado final; detecta `The system is schedulable` / `Timing requirements not met`;
- reconoce errores de sintaxis (`Error at line N Col: C...`) para mostrar línea y columna;
- reconoce `Restriction Not Met`, `Tool Failure exception` y errores internos;
- tokeniza el bloque de resultados con un pequeño parser recursivo de listas y registros `clave => valor` (números, cadenas, porcentajes, identificadores);
- clasifica los elementos en transacciones (`Timing_Result`, `Slack`, extras), recursos (`Utilization`, `Slack`, extras) y sistema (`Slack`, metadatos);
- si el bloque no se puede interpretar, activa `resultsParseFailed` y la UI mantiene la salida en bruto como respaldo.

La salida en bruto (`stdout`, `stderr`) se conserva siempre en el registro de ejecución y se puede copiar o descargar.

## Módulos web

| Fichero | Responsabilidad |
| --- | --- |
| `web/src/App.tsx` | Estado principal, preferencias, borrador, historial, acciones de ejecución/validación, vistas editor/historial |
| `web/src/components/Header.tsx`, `Footer.tsx` | Cabecera con navegación, estado de conexión y tema; pie con atribución |
| `web/src/components/TextEditor.tsx` | CodeMirror 6, lenguaje MAST por `StreamLanguage`, resaltado, drag & drop, abrir/descargar |
| `web/src/components/VisualEditor.tsx` | Formulario monoprocesador, tareas, utilización, vista previa y validación |
| `web/src/lib/mastModel.ts` | Tipos del modelo visual, validación, generador de `.txt` MAST, prioridades RM |
| `web/src/components/ResultsPanel.tsx` | Resumen estructurado, tablas, avisos, salida en bruto, copia/exportación |
| `web/src/components/HistoryPanel.tsx` | Ejecuciones y modelos guardados, exportar/importar historial |
| `web/src/lib/mastOutput.ts` | Parser de salida MAST y utilidades de formato |
| `web/src/lib/mastRunner.ts` | Cliente del worker: promesas por id, timeout, cancelación y terminación |
| `web/src/worker/mast.worker.ts` | Ejecución WASI/WASM con `@bjorn3/browser_wasi_shim` |
| `web/src/lib/storage.ts` | IndexedDB (`runs`, `models`) con respaldo en localStorage; preferencias y borrador |
| `web/src/lib/tools.ts` | Catálogo de herramientas, opciones y timeouts |
| `web/vite.config.ts` | Base `/MAST-web/`, plugin que genera `sw.js` con la lista exacta de artefactos y hash de versión |

## Persistencia

- **IndexedDB `mast-web` (versión 1)**:
  - `runs` (clave `id`): `createdAt`, `modelName`, `modelContent`, `tool`, `options`, `timeoutMs`, `kind` (`analysis`/`validate`), `outcome` (`exitCode`, `stdout`, `stderr`, `durationMs`, `error`, `failure`). Se conservan como máximo las 100 ejecuciones más recientes.
  - `models` (clave `id`): `name`, `content`, `source` (`texto`/`visual`/`ejemplo`), `createdAt`, `updatedAt`. El `id` se deriva del nombre normalizado para actualizar al re-guardar.
- **localStorage**: `mast-web.prefs` (herramienta, opciones, timeout, tema) y `mast-web.draft` (pestaña activa, nombre, texto y estado del editor visual), con debounce de 400 ms.
- Si IndexedDB falla o no está disponible, se usa localStorage como respaldo (`mast-web.fallback.*`).
- La importación de historial valida la estructura mínima y hace *upsert* por `id`; la exportación genera `{app:"MAST-web", version:1, exportedAt, runs, models}`.

## PWA y funcionamiento offline

No se usa un plugin de PWA externo: un plugin de Vite (`serviceWorkerPlugin`) recorre `web/dist` en `closeBundle`, calcula un hash corto con nombres y tamaños de todos los ficheros y escribe `dist/sw.js` con:

- `PRECACHE`: `./` y todos los ficheros del build (HTML, JS/CSS con hash, `mast_analysis.wasm`, `manifest.webmanifest`, iconos y los 8 ejemplos + `index.json`);
- `install`: `cache.addAll(PRECACHE)` + `skipWaiting()`;
- `activate`: borra cachés antiguas `mast-web-*` + `clients.claim()`;
- `fetch`: cache-first para recursos del mismo origen; navegación con red primero y fallback a `index.html` en caché; los aciertos de red se añaden a la caché en tiempo de ejecución.

El service worker se registra solo en producción (`import.meta.env.PROD`) con la ruta `${BASE_URL}sw.js`. El `manifest.webmanifest` define iconos de 192/512 px, uno *maskable*, `display: standalone` y `start_url: "./"`.

## Seguridad y privacidad

- El modelo y los resultados no salen del navegador; no hay `fetch` a dominios de terceros en ejecución (solo el propio servidor estático).
- El WASM se ejecuta en un Web Worker con WASI en memoria; no tiene acceso a red ni al sistema de ficheros real.
- `@bjorn3/browser_wasi_shim` se fija en la versión exacta `0.4.2` y se configura con `debug: false` para no volcar trazas de la librería en la consola.
- No hay secretos ni tokens en el repositorio; el workflow usa el `GITHUB_TOKEN` implícito.
