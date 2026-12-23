# Estado de MAST-web

Actualizado: 2026-12-23 (cierre y verificación del despliegue)

## Resumen

- **Repositorio:** <https://github.com/rivasjm/MAST-web> (público, rama `main`)
- **Aplicación desplegada:** <https://rivasjm.github.io/MAST-web/> (HTTP 200; GitHub Pages con `build_type=workflow`)
- **Último workflow verde verificado:** run [`51310864266`](https://github.com/rivasjm/MAST-web/actions/runs/51310864266), commit `293cd73`, jobs `ci` y `deploy` en éxito.
- **Motor:** MAST 1.7.0.1 (código Ada real) compilado a `wasm32-wasip1` con GNAT-LLVM 16.1.5 y gprbuild 26.0.1 en `ubuntu-24.04`; `mast_analysis.wasm` (~7,2 MB) servido con `Content-Type: application/wasm`.
- **Bloqueos:** ninguno.

## Hitos completados

- [x] Repositorio público `rivasjm/MAST-web` creado y `main` publicado.
- [x] Submódulo `third_party/mast` fijado en `8267d1236136adce25557acfe4245dd5a70e697f` (verificado en CI).
- [x] Toolchain fijado con URL y SHA256 en `wasm/toolchain.lock` y en `.github/workflows/ci.yml` (GNAT-LLVM 16.1.5 y gprbuild 26.0.1).
- [x] Build WASM verificado en macOS local (GNAT-LLVM del spike) y en CI Linux (`Compilar mast_analysis (Ada de MAST) a WebAssembly` en verde).
- [x] Paridad WASM vs MAST nativo: 56/56 casos (8 modelos × 7 herramientas), normalizando solo `Generation_Profile`, `Generation_Date` y `Generation_Tool`; goldens versionados en `tests/parity/golden/`.
- [x] Tests unitarios (Vitest): 15/15.
- [x] Tests E2E (Playwright, Chromium): 7/7 en local y en CI; cubren ejemplos, `classic_rm`, `default`, exportación, restricciones, error de sintaxis, editor visual FP/EDF, prioridades RM, historial, importación/exportación, cancelación con terminación del worker, offline con service worker y diseño móvil.
- [x] Aplicación web completa: editor de texto CodeMirror con resaltado MAST, editor visual monoprocesador, biblioteca de 8 ejemplos, 7 herramientas, opciones `-v`/`-c`/`-s`, tiempo máximo y cancelación, resultados estructurados + salida en bruto, exportación `.txt`/`.json`, historial y modelos en IndexedDB, preferencias/borrador en localStorage, importación/exportación de historial, PWA/service worker offline, temas claro/oscuro/sistema y diseño responsive.
- [x] Documentación en español: `README.md`, `docs/architecture.md`, `docs/build.md`, `docs/limitations.md`, `docs/STATUS.md`, `LICENSE` (GPL-3.0) y `NOTICE` con atribución a MAST/Universidad de Cantabria y aviso de código compilado derivado.
- [x] GitHub Pages habilitado por API con `build_type=workflow` (`POST /repos/rivasjm/MAST-web/pages`).
- [x] Despliegue verificado con `curl` (`/`, `/mast_analysis.wasm`, `/examples/index.json`, `/sw.js` HTTP 200) y con Playwright contra la URL pública.

## Verificación en la URL pública

Con Playwright (Chromium) contra `https://rivasjm.github.io/MAST-web/`:

- carga inicial sin errores de consola; cabecera «MAST 1.7.0.1 · WebAssembly» y «Local · offline listo»;
- ejemplo `caseva_example` + herramienta `classic_rm` → estado **Schedulable**, utilización 51.84 %, 5 transacciones y salida en bruto con `Final analysis status: DONE`;
- service worker controlando la página tras recarga; con el contexto en modo offline, recarga de la app, carga de `e1` y ejecución de `default` → **Schedulable**, indicador «Sin conexión» y sin errores.

## Comandos de verificación

```bash
# Local
GNAT_LLVM_PREFIX=/ruta/gnat-llvm ./scripts/build-wasm.sh
node tests/parity/run-parity.mjs
cd web && npm ci && npm test && npm run build && npx playwright test

# Remoto
gh run list --repo rivasjm/MAST-web --limit 5
gh api repos/rivasjm/MAST-web/pages
curl -sI https://rivasjm.github.io/MAST-web/
curl -sI https://rivasjm.github.io/MAST-web/mast_analysis.wasm
```

## Notas y limitaciones

- Limitaciones funcionales y de alcance detalladas en [docs/limitations.md](limitations.md): solo entrada `.txt`, stubs de `Simulated_Annealing`/HOSPA, editor visual monoprocesador sin recursos compartidos ni offsets, 7 herramientas expuestas, opciones básicas, Chromium como navegador validado en CI y offline tras primera carga.
- Cualquier push posterior a `main` vuelve a ejecutar CI y, si está verde, redespliega automáticamente en Pages.
