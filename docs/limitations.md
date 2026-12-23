# Limitaciones conocidas y alcance del MVP

Este documento recoge de forma explícita qué cubre MAST-web y qué queda fuera, para evitar expectativas incorrectas.

## Formato de entrada

- **Solo texto MAST (`.txt`)**. La entrada XML de MAST requiere lanzar el programa externo `mast_xml_convert` mediante un *spawn*, algo que no está disponible en el entorno WASI de un navegador. La aplicación muestra un error claro si el contenido no es texto MAST válido.
- El editor de texto acepta modelos MAST completos (cualquier construcción que entienda el parser de MAST 1.7.0.1). El límite práctico de tamaño para abrir ficheros desde la UI es 5 MB.
- El nombre del fichero de entrada que ve MAST es siempre `model.txt` (dentro del sistema de ficheros virtual); la línea `Parsing input file: model.txt` de la salida refleja ese nombre.

## Herramientas de análisis

Se exponen y validan estas herramientas: `parse`, `default`, `classic_rm`, `non_preemptive_rm`, `edf_monoprocessor`, `offset_based_approx` y `holistic`.

- **No se exponen** las herramientas de asignación de prioridades/parámetros que usan `Ada.Numerics.Discrete_Random` o `select ... then abort` (`annealing`, `hospa`, y las técnicas que dependen del mismo cuerpo). El binario WASM incluye stubs que lanzan `Program_Error` con el mensaje «... is not available in the WebAssembly build»; la interfaz no ofrece `-t annealing`/`hospa`.
- El binario conserva otras herramientas del CLI de MAST (`offset_based`, `offset_based_slanted`, `offset_based_approx_w_pr`, `offset_based_brute_force`, `varying_priorities`, `non_preemptive_regions`, `edf_within_priorities`), pero **no están expuestas ni cubiertas por los golden tests** en este MVP.
- Las restricciones propias de cada herramienta se muestran tal cual las devuelve MAST (por ejemplo `Fixed_Priority_Only`, `EDF_Only`, `Simple_Transactions_Only`). No se intenta «arreglar» automáticamente el modelo para cumplirlas.
- Opciones de línea de comandos expuestas en la UI: `-v`, `-c`, `-s`. No se exponen `-l`/`-local`, `-t`, `-a`, `-d`, `-os`, `-f`, `-gsd`, `-ds`, salida a fichero, etc.
- El tiempo máximo de ejecución se fija en 10 s, 30 s, 60 s o 2 min; al superarlo se termina el worker (no hay cancelación cooperativa dentro de MAST). La cancelación manual también termina el worker.

## Editor visual

El editor visual no pretende cubrir toda la gramática de MAST; es un generador de modelos monoprocesador sencillos:

- Un único `Regular_Processor` y un `Primary_Scheduler` con política `Fixed_Priority` o `EDF`.
- Tareas periódicas simples: cada tarea genera una transacción `regular` con un evento periódico, una operación `Simple` (`Worst_Case_Execution_Time = C`), un `Scheduling_Server` `Regular` y un `Event_Handler` `Activity`.
- En `Fixed_Priority` se usa `Fixed_Priority_Policy` con la prioridad indicada y `Preassigned => YES`; en `EDF` se usa `EDF_Policy` con `Deadline = D` y `Preassigned => NO`. Los límites de prioridad del modelo generado son 1..1000.
- No se modelan recursos compartidos, secciones críticas, offsets/fases distintas de cero, jitter, tareas esporádicas o aperiódicas, servidores no regulares (esporádicos, de polling, etc.), operaciones compuestas, redes, procesadores múltiples ni sistemas distribuidos.
- Validaciones del formulario: identificadores `[A-Za-z][A-Za-z0-9_]*`, unicidad de nombres e identificadores derivados (`<tarea>_server`, `<tarea>_op`, `e_<tarea>`, `o_<tarea>`), números positivos, `D <= T` y prioridad entera 1..1000. Se avisa si `C > D` o si la utilización total `Σ C/T` supera el 100 %.
- El modelo generado incluye una cabecera de comentario con la fecha `Model_Date` del día de generación. No hay importación inversa de un `.txt` arbitrario al formulario visual: al abrir un modelo se usa el editor de texto.

## Motor WebAssembly y runtime

- El `.wasm` está compilado para `wasm32-wasip1` con el runtime `rts-wasm-wasi-eh` (excepciones nativas de WebAssembly) y una pila de 16 MiB. Requiere un navegador moderno con soporte de WebAssembly y excepciones WASM; las pruebas E2E de CI se ejecutan únicamente en **Chromium**. Firefox y WebKit no se validan en CI (aunque deberían funcionar en versiones recientes).
- El binario pesa ~7,2 MB sin comprimir; el service worker lo precachea. La primera carga en frío necesita descargarlo.
- Todo el procesamiento ocurre en un único hilo (WASM); la UI no se bloquea porque se ejecuta en un Web Worker, pero no hay paralelismo dentro de MAST.
- Los stubs de `Simulated_Annealing` y `HOSPA` son la única alteración funcional respecto al código nativo. `HOSPA` también se usa internamente en algunas técnicas de asignación de prioridades, por lo que esas técnicas no están disponibles.
- El parser de MAST escribe `mast_parser.lis` en el FS virtual; la UI no lo muestra (los errores de sintaxis se muestran con línea/columna y mensaje).

## Resultados y paridad

- La paridad se ha comprobado en 56 casos (8 modelos × 7 herramientas) comparando con el binario nativo de MAST 1.7.0.1 y normalizando solo `Generation_Profile`, `Generation_Date` y `Generation_Tool`. No se afirma paridad para otros modelos o herramientas no incluidas en la matriz.
- El parser de resultados de la UI reconoce el formato de MAST 1.7.0.1 (`Real_Time_Situation`, `Transaction`, `Processing_Resource`, `Timing_Result`, `Slack`, `Utilization` y campos extra sencillos). Si MAST cambia el formato o aparecen bloques no contemplados, la UI marca «No se pudo interpretar la salida estructurada» y deja la salida en bruto disponible.
- Los valores `1.000E+100` (sin cota) se muestran como `∞`; los cálculos de «peor tiempo de respuesta» los tratan como no acotados.
- No se dibujan gráficas (diagramas de Gantt, curvas de respuesta, etc.); la visualización es tabular y de tarjetas.
- Los resultados mostrados corresponden a la herramienta y opciones seleccionadas; cambiar el modelo en el editor no invalida los resultados ya mostrados (el panel indica el modelo y la herramienta de la ejecución).

## Almacenamiento y offline

- El historial (máximo 100 ejecuciones) y los modelos guardados viven en IndexedDB del navegador; las preferencias y el borrador en localStorage. Si el navegador bloquea IndexedDB se usa localStorage como respaldo, con menor capacidad.
- No hay sincronización entre pestañas ni entre dispositivos. Limpiar los datos del sitio borra el historial local; para conservarlo hay que exportar el JSON.
- Los modelos se guardan automáticamente al validar/ejecutar y al pulsar Guardar, con un identificador derivado del nombre: dos modelos con el mismo nombre se sobrescriben. El borrador se autoguarda con un retardo de 400 ms.
- El modo offline funciona **después de la primera carga completa con red** y en un contexto seguro (HTTPS o localhost), porque el service worker debe instalarse y precachear todos los artefactos (incluido el `.wasm`). En navegación privada o con almacenamiento bloqueado el service worker puede no persistir.
- Si se publica una nueva versión, la caché usa un hash de los ficheros del build; la pestaña abierta puede seguir usando la versión anterior hasta recargar/cerrar.
- La PWA es instalable básicamente (manifest e iconos), sin características nativas adicionales.

## Accesibilidad y diseño

- La interfaz usa HTML semántico, etiquetas visibles, `aria-label` en controles relevantes, foco visible y contraste alto en temas claro y oscuro. No se ha auditado formalmente con un lector de pantalla.
- El editor CodeMirror es contenido editable con etiqueta ARIA; el resto de formularios usan controles nativos.
- Se respeta `prefers-reduced-motion` para animaciones.

## Licencia

- MAST-web es GPL-3.0-or-later. El binario generado es código compilado derivado de MAST (GPL) y se distribuye junto con el código fuente y los scripts de build en este repositorio; véase `NOTICE`.
- Las dependencias npm tienen sus propias licencias (MIT/Apache-2.0); no se modifican.
