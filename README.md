# MAST-web

Aplicación web estática para **modelar, validar y analizar sistemas de tiempo real con MAST** (*Modelling and Analysis Suite for Real-Time Applications*) directamente en el navegador. El motor de análisis es el **código Ada real de MAST compilado a WebAssembly** con GNAT-LLVM: no hay backend, no hay API remota y el modelo nunca sale del equipo.

- **Aplicación publicada:** <https://rivasjm.github.io/MAST-web/>
- **Código fuente:** <https://github.com/rivasjm/MAST-web>
- **MAST original:** <https://github.com/istr-uc/MAST> (submódulo fijado en `8267d1236136adce25557acfe4245dd5a70e697f`)
- **Licencia:** GPL-3.0-or-later (`LICENSE` y `NOTICE`)

## Características

- **Editor de texto MAST** con resaltado de sintaxis básico (CodeMirror 6): pegar, abrir `.txt`, arrastrar y soltar, descargar, plantilla nueva y biblioteca de 8 ejemplos representativos de MAST.
- **Editor visual** para modelos monoprocesador sencillos: recurso `Regular_Processor`, planificador `Fixed_Priority` o `EDF`, y tareas periódicas con `T`, `C`, `D` y prioridad. Genera el `.txt` MAST válido, calcula la utilización, asigna prioridades RM, valida con `parse` y permite llevarlo al editor de texto libre.
- **Motor MAST en WebAssembly** ejecutado en un Web Worker con `@bjorn3/browser_wasi_shim` y un sistema de ficheros virtual en memoria. Herramientas disponibles:
  `parse`, `default`, `classic_rm`, `non_preemptive_rm`, `edf_monoprocessor`, `offset_based_approx` y `holistic`.
- **Opciones básicas**: `-v` (verbose), `-c` (ceilings), `-s` (slacks), y tiempo máximo configurable (10 s, 30 s, 60 s, 2 min). Las ejecuciones largas se pueden **cancelar** terminando el worker.
- **Resultados interpretados**: estado final (schedulable / no schedulable / error / restricción no cumplida / error de sintaxis con línea y columna / cancelado / tiempo agotado), slack del sistema, utilización por procesador, tabla de tiempos de respuesta y bloqueo por transacción, recursos y avisos. Siempre se conserva la **salida MAST en bruto** con copia y exportación `.txt` y `.json`.
- **Historial local**: ejecuciones y modelos guardados en IndexedDB (con respaldo en localStorage), preferencias y borrador. Exportación e importación del historial en JSON, y descarga de modelos `.txt`.
- **Sin conexión y PWA**: service worker generado en el build que precachea la aplicación, el `.wasm` y los ejemplos; funciona offline tras la primera carga. Sin telemetría ni peticiones a terceros.
- **Diseño responsive** con tema claro/oscuro/sistema y atención a la accesibilidad.

## Inicio rápido

```bash
git clone --recursive https://github.com/rivasjm/MAST-web.git
cd MAST-web

# 1) Toolchain (Linux x86_64; ver docs/build.md para detalles y macOS)
#    GNAT-LLVM 16.1.5 y gprbuild 26.0.1 fijados en wasm/toolchain.lock
export GNAT_LLVM_PREFIX=/ruta/a/gnat-llvm
export PATH="$GNAT_LLVM_PREFIX/bin:/ruta/a/gprbuild/bin:$PATH"

# 2) Compilar el motor Ada de MAST a WebAssembly y preparar ejemplos
./scripts/build-wasm.sh
node tests/parity/run-parity.mjs

# 3) Web
cd web
npm ci
npm test          # tests unitarios (Vitest)
npm run dev       # desarrollo en http://localhost:5173/MAST-web/
# producción:
npm run build
npm run preview
npm run test:e2e  # Playwright (Chromium)
```

El `.wasm` y los ejemplos copiados **no se versionan**: se generan con `scripts/build-wasm.sh` y `scripts/prepare-examples.mjs` (este último se ejecuta automáticamente en `predev`/`prebuild`).

## Uso

### 1. Cargar o escribir un modelo

- Escribe o pega MAST en **Editor de texto**, abre un `.txt` con **Abrir .txt** o arrástralo sobre el editor.
- En **Biblioteca de ejemplos** hay una selección de modelos de `third_party/mast/examples`: `e1`, `e2`, `caseva_example`, `edf_example`, `example_5_3_5_4`, `np_example1_mast`, `np_table_16` y `aperiodic_example`. Al cargar uno se muestran herramientas recomendadas.
- El **Editor visual** permite construir un modelo monoprocesador desde cero o editar la plantilla. Al cambiar a `EDF`, el campo de prioridad desaparece y se usan los plazos; **Prioridades RM** ordena por periodo (menor periodo = prioridad mayor, números más altos se ejecutan antes en MAST).

### 2. Elegir herramienta y opciones

| Herramienta | Uso | Restricciones típicas de MAST |
| --- | --- | --- |
| `parse` | Valida la sintaxis y muestra errores con línea/columna | — |
| `default` | Selección automática del análisis | La más permisiva; empieza por aquí |
| `classic_rm` | Rate Monotonic clásico | Requiere `Fixed_Priority` y transacciones simples |
| `non_preemptive_rm` | RM no preemptivo | Requiere `Fixed_Priority` |
| `edf_monoprocessor` | EDF monoprocesador | Requiere planificador `EDF` (`EDF_Only`) |
| `offset_based_approx` | Análisis offset-based aproximado | — |
| `holistic` | Análisis holístico | — |

Opciones: `-v` (salida detallada), `-c` (cálculo de techos) y `-s` (slacks y utilización). El tiempo máximo se aplica terminando el worker; **Cancelar** hace lo mismo a petición del usuario. La salida de error de MAST (restricciones no cumplidas, formato no reconocido, etc.) se muestra de forma destacada.

### 3. Leer los resultados

- **Resumen**: estado final, tarjetas de slack del sistema, utilización, número de transacciones y peor tiempo de respuesta; tablas por transacción (peor/mejor respuesta, jitter, bloqueo, suspensiones) y por recurso (utilización y slack).
- **Salida MAST en bruto**: stdout/stderr completos, con copia al portapapeles y descarga `.txt` o `.json`.
- Los valores `1.000E+100` de MAST (sin cota) se muestran como `∞`; el detalle queda en el título y en la salida en bruto.
- Si un modelo supera una restricción de la herramienta, se muestra el mensaje de MAST (por ejemplo `Classic Rate Monotonic Analysis Restrictions not met: Fixed_Priority_Only`).

### 4. Historial, importación y exportación

- Cada validación o análisis se guarda en IndexedDB junto con el modelo y la salida; los modelos se guardan además en la lista de **Modelos guardados**. El borrador y las preferencias viven en localStorage.
- **Historial** permite abrir una ejecución (restaura modelo y resultados), abrir un modelo, eliminar entradas, exportar todo a JSON e importar un JSON exportado previamente (por ejemplo en otro navegador).
- El historial y los datos locales se borran si se limpian los datos del sitio en el navegador. No hay sincronización ni backend.

### 5. Uso sin conexión

Tras la primera carga con red, el service worker precachea el HTML, JS/CSS, el `.wasm`, los ejemplos y los iconos. A partir de ahí la aplicación funciona sin conexión (incluido el análisis). El indicador de cabecera muestra «Sin conexión» cuando el navegador pierde la red.

## Arquitectura

```
Navegador (GitHub Pages, /MAST-web/)
├─ React + TypeScript + CodeMirror (web/src)
│   ├─ Editor de texto / editor visual / resultados / historial
│   └─ IndexedDB (runs, models) + localStorage (prefs, borrador)
├─ Web Worker (web/src/worker/mast.worker.ts)
│   ├─ @bjorn3/browser_wasi_shim (WASI preview1 en memoria)
│   ├─ FS virtual: model.txt → mast_analysis.wasm <tool> [opciones] model.txt
│   └─ captura de stdout/stderr y código de salida
├─ public/mast_analysis.wasm  ← MAST Ada compilado con GNAT-LLVM (no versionado)
└─ Service Worker + manifest (PWA offline)
```

El binario se construye a partir de las fuentes del submódulo sin tocarlo: `scripts/prepare-mast.sh` copia `third_party/mast` a `build/mast-src`, aplica `wasm/mast_analysis_wasm.gpr` y los stubs de `wasm/stubs/`, y `scripts/build-wasm.sh` invoca `gprbuild` con GNAT-LLVM (`--target=llvm`, `wasm32-wasip1`, runtime `rts-wasm-wasi-eh`, pila de 16 MiB). El resultado se copia a `build/wasm/` y `web/public/`.

Más detalle: [docs/architecture.md](docs/architecture.md), [docs/build.md](docs/build.md) y [docs/limitations.md](docs/limitations.md).

## Pruebas

- **Paridad WASM vs MAST nativo**: 56 casos (8 modelos × 7 herramientas) en `tests/parity/`. Los golden tests de `tests/parity/golden/` se generaron con el binario nativo de MAST 1.7.0.1 y se comparan con la ejecución del `.wasm` bajo Node/WASI (`node:wasi`), normalizando únicamente `Generation_Profile`, `Generation_Date` y `Generation_Tool`. Ambos usan el fichero copiado como `model.txt`. Comando: `node tests/parity/run-parity.mjs`. Regeneración: `MAST_REF_BIN=/ruta/mast_analysis node tests/parity/update-goldens.mjs`.
- **Unitarias (Vitest)**: generador del editor visual, validaciones, parser de resultados de MAST y utilidades.
- **E2E (Playwright + Chromium)**: ejemplos, `classic_rm` y `default`, exportación, restricciones, error de sintaxis, editor visual (FP y EDF), historial e importación, cancelación de una ejecución larga, offline con service worker y diseño móvil sin desbordamiento.

## CI y GitHub Pages

`.github/workflows/ci.yml` se ejecuta en `ubuntu-24.04` en cada push a `main`, pull request y manualmente:

1. checkout con submódulos y verificación del commit fijado de MAST;
2. descarga con URL y SHA256 fijados de GNAT-LLVM 16.1.5 y gprbuild 26.0.1 (`wasm/toolchain.lock`);
3. `scripts/build-wasm.sh`, paridad, tests unitarios, build de Vite con service worker y E2E;
4. en push a `main`, descarga el artefacto y despliega en GitHub Pages con `actions/configure-pages`, `actions/upload-pages-artifact` y `actions/deploy-pages` (permisos `contents: read`, `pages: write`, `id-token: write`, environment `github-pages`).

El repositorio no contiene binarios generados ni `node_modules`.

## Estructura del repositorio

```
web/                     Aplicación Vite + React + TypeScript
  src/                   UI, worker, parser, almacenamiento y estilos
  public/                Manifest, iconos y (generados) wasm y ejemplos
  e2e/                   Pruebas Playwright
  playwright.config.ts
wasm/
  mast_analysis_wasm.gpr Proyecto GPR para wasm32-wasip1
  stubs/                 Stubs de herramientas no soportadas por WASI
  toolchain.lock         URLs y SHA256 fijados (GNAT-LLVM, gprbuild, MAST)
scripts/
  prepare-mast.sh        Copia MAST y aplica gpr/stubs sin tocar el submódulo
  build-wasm.sh          Compila y copia mast_analysis.wasm
  prepare-examples.mjs   Copia 8 ejemplos e índice a web/public/examples
third_party/mast/        Submódulo de MAST en commit fijado
tests/parity/            Runner Node/WASI, golden tests y casos
docs/                    architecture.md, build.md, limitations.md, STATUS.md
.github/workflows/ci.yml
LICENSE NOTICE README.md
```

## Limitaciones principales

- Solo formato **texto** `.txt` (la conversión XML de MAST necesita lanzar un proceso externo y no funciona en WASM).
- No se exponen las herramientas de asignación de prioridades/parámetros que requieren `select ... then abort` (`annealing`, `hospa`, etc.); sus cuerpos se sustituyen por stubs que fallan explícitamente. Otras herramientas del binario no están validadas en la UI.
- El editor visual cubre **un procesador, planificador FP o EDF y tareas periódicas simples** (sin recursos compartidos, offsets, servidores jerárquicos ni sistemas distribuidos). Para el resto, usar el editor de texto.
- El parser de resultados está orientado a la salida de MAST 1.7.0.1; si no reconoce un bloque, mantiene la salida en bruto como respaldo.
- Los E2E de CI se ejecutan en Chromium; el funcionamiento offline requiere una primera carga con red y un contexto seguro (HTTPS o localhost).

Consulta [docs/limitations.md](docs/limitations.md) para el detalle completo.

## Licencia y atribución

MAST-web se distribuye bajo **GPL-3.0-or-later**. Incluye y ejecuta código compilado derivado de MAST (Universidad de Cantabria), también bajo GPL. Los detalles de atribución, el commit exacto, las adaptaciones para WebAssembly y las licencias de terceros están en [`NOTICE`](NOTICE). El código fuente de MAST y los scripts para reproducir el binario están en este mismo repositorio y en <https://github.com/istr-uc/MAST>.
