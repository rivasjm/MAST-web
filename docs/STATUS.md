# Estado de MAST-web

Actualizado: 2026-12-23 (hito de integración continua y Pages)

## Hitos

- [x] Repositorio público `rivasjm/MAST-web` creado y rama `main` publicada.
- [x] Submódulo `third_party/mast` fijado al commit `8267d1236136adce25557acfe4245dd5a70e697f`.
- [x] Toolchain fijado con URL y SHA256 en `wasm/toolchain.lock` y en `.github/workflows/ci.yml` (GNAT-LLVM 16.1.5 y gprbuild 26.0.1).
- [x] Build WASM verificado localmente con el GNAT-LLVM del spike en macOS: `mast_analysis.wasm` (~7,2 MB) generado con `scripts/build-wasm.sh` y stubs aplicados sin modificar el submódulo.
- [x] Paridad local: 56/56 casos (8 modelos × 7 herramientas) correctos frente a golden tests de MAST nativo 1.7.0.1, normalizando solo `Generation_Profile`, `Generation_Date` y `Generation_Tool`.
- [x] Aplicación web completa (Vite + React + TypeScript + CodeMirror): editor de texto, editor visual monoprocesador FP/EDF, biblioteca de 8 ejemplos, 7 herramientas, opciones `-v`/`-c`/`-s`, resultados estructurados + salida en bruto, exportación `.txt`/`.json`, historial y modelos en IndexedDB, importación/exportación de historial, service worker offline, PWA básica y tema claro/oscuro.
- [x] Tests unitarios locales: 15/15 (Vitest).
- [x] Tests E2E locales: 7/7 en Chromium (Playwright), incluidos cancelación, offline con service worker y viewport móvil.
- [x] GitHub Pages habilitado por API con `build_type=workflow` (HTTP 200 en `POST /repos/rivasjm/MAST-web/pages`).
- [ ] Workflow de CI en GitHub Actions en verde (en curso tras el push de este commit).
- [ ] Despliegue de Pages verificado en `https://rivasjm.github.io/MAST-web/` (en curso tras el push de este commit).

## En curso

- Ejecución del workflow `.github/workflows/ci.yml` en `push` a `main`: compilación WASM en `ubuntu-24.04` con GNAT-LLVM/gprbuild de las releases fijadas, paridad, tests unitarios, build de producción, E2E y job `deploy`.

## Siguiente

1. Revisar el resultado del workflow y corregir si falla algún paso en Linux.
2. Verificar que `https://rivasjm.github.io/MAST-web/` sirve la aplicación, el `.wasm` y los ejemplos con el prefijo `/MAST-web/`.
3. Actualizar este documento con el run ID, el commit desplegado y la URL verificada.
4. Si aparece algún fallo específico de Linux en el build WASM, dejarlo documentado en `docs/limitations.md`/`docs/build.md` y corregir los scripts.

## Comandos de verificación

```bash
# Build WASM (local; ver docs/build.md para toolchain)
GNAT_LLVM_PREFIX=/ruta/gnat-llvm ./scripts/build-wasm.sh

# Paridad WASM vs MAST nativo (56 casos)
node tests/parity/run-parity.mjs

# Web: unitarias, build, E2E
cd web
npm test
npm run build
npx playwright test
```

Comprobaciones remotas:

```bash
gh run list --repo rivasjm/MAST-web --limit 5
gh run watch --repo rivasjm/MAST-web
gh api repos/rivasjm/MAST-web/pages
curl -sI https://rivasjm.github.io/MAST-web/
```

## URL de Pages

- URL: <https://rivasjm.github.io/MAST-web/>
- Estado: Pages habilitado con `build_type=workflow`; pendiente de verificar el primer despliegue desde el workflow.

## Bloqueos

- Ninguno de credenciales: `gh` está autenticado con scopes `repo` y `workflow`, SSH funciona y la API de Pages aceptó la configuración.
- Pendiente de confirmar el build WASM en Linux x86_64 dentro de GitHub Actions (localmente se validó con GNAT-LLVM para macOS del spike; el paquete Linux fijado incluye `llvm-gcc`, `rts-wasm-wasi-eh`, sysroot y `libclang_rt.builtins.a` en `lib/clang/21`, y `scripts/build-wasm.sh` los usa con `GNAT_LLVM_PREFIX`).
