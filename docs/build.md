# Guía de build y pruebas

Todo el build de MAST-web es reproducible a partir de fuentes y toolchains fijados en `wasm/toolchain.lock`. Los artefactos generados (`build/`, `web/dist/`, `web/public/mast_analysis.wasm`, `web/public/examples/`) no se versionan.

## Toolchain fijado

| Componente | Versión | Origen | SHA256 |
| --- | --- | --- | --- |
| GNAT-LLVM | 16.1.5 | `https://github.com/ovenpasta/gnat-llvm/releases/download/v16.1.5/gnat_llvm-16.1.5-x86_64-linux.tar.gz` | `6d40dfb174377fd0e982a880e25834a57fb6b9678241aea31f153323909510cc` |
| gprbuild | 26.0.1 | `https://github.com/alire-project/GNAT-FSF-builds/releases/download/gprbuild-26.0.0-1/gprbuild-x86_64-linux-26.0.0-1.tar.gz` | `e3f27f2515ec04d963f6badade6595993b1c091ba15d1919a7c75aad1b7ed49b` |
| MAST | commit `8267d1236136adce25557acfe4245dd5a70e697f` | `https://github.com/istr-uc/MAST.git` (`third_party/mast`) | fijado por submódulo |
| Node.js | 24 en CI (mínimo 22.12) | `actions/setup-node` | — |

Los SHA256 de GNAT-LLVM proceden del `.sha256` y del `.toml` de la release `v16.1.5`. El paquete de GNAT-LLVM **ya incluye** el runtime `rts-wasm-wasi-eh`, el sysroot WASI y `lib/clang/21/lib/wasm32-unknown-wasip1/libclang_rt.builtins.a`; no hace falta descargar `wasi-sdk` por separado en Linux. gprbuild 26.0.1 se distribuye en la release `gprbuild-26.0.0-1` de `alire-project/GNAT-FSF-builds` (el asset se llama `gprbuild-x86_64-linux-26.0.0-1.tar.gz`). Los mismos valores están en el workflow `.github/workflows/ci.yml` y en `wasm/toolchain.lock`.

## Requisitos locales

- Linux x86_64 (ruta recomendada, idéntica a CI) o macOS con una instalación local de GNAT-LLVM 16.1.5 que incluya el runtime `wasm32/rts-wasm-wasi-eh`, el sysroot WASI y el compilador `llvm-gcc`.
- `gprbuild` 26.x (por ejemplo, el tarball fijado arriba en Linux).
- Node.js 22.12+ (recomendado 24) y npm.
- `git`, `curl`, `tar`, `sha256sum` (o `shasum -a 256` en macOS).

Variables de entorno reconocidas por `scripts/build-wasm.sh`:

| Variable | Descripción |
| --- | --- |
| `GNAT_LLVM_PREFIX` | Raíz de GNAT-LLVM (contiene `bin/llvm-gcc`, `lib/gnat-llvm/...`). Si no se define, se deduce de `llvm-gcc` en el `PATH`. |
| `GNAT_LLVM_RESOURCE_DIR` | Directorio de recursos de clang con `lib/wasm32-unknown-wasip1/libclang_rt.builtins.a`. Por defecto `$GNAT_LLVM_PREFIX/lib/clang/21` (layout del paquete Linux). En la instalación de macOS del spike se usó `~/mast-wasm-spike/wasi/resource`. |
| `GPRBUILD` | Ruta al ejecutable de gprbuild (por defecto `gprbuild` del `PATH`). |

## Preparación del toolchain (Linux x86_64)

```bash
export MAST_WEB_TOOLS="$HOME/.cache/mast-web-tools"
mkdir -p "$MAST_WEB_TOOLS"

# GNAT-LLVM 16.1.5
mkdir -p "$MAST_WEB_TOOLS/gnat-llvm"
curl -fsSL -o /tmp/gnat-llvm.tar.gz \
  https://github.com/ovenpasta/gnat-llvm/releases/download/v16.1.5/gnat_llvm-16.1.5-x86_64-linux.tar.gz
echo "6d40dfb174377fd0e982a880e25834a57fb6b9678241aea31f153323909510cc  /tmp/gnat-llvm.tar.gz" | sha256sum -c -
tar -xzf /tmp/gnat-llvm.tar.gz -C "$MAST_WEB_TOOLS/gnat-llvm" --strip-components=1

# gprbuild 26.0.1
mkdir -p "$MAST_WEB_TOOLS/gprbuild"
curl -fsSL -o /tmp/gprbuild.tar.gz \
  https://github.com/alire-project/GNAT-FSF-builds/releases/download/gprbuild-26.0.0-1/gprbuild-x86_64-linux-26.0.0-1.tar.gz
echo "e3f27f2515ec04d963f6badade6595993b1c091ba15d1919a7c75aad1b7ed49b  /tmp/gprbuild.tar.gz" | sha256sum -c -
tar -xzf /tmp/gprbuild.tar.gz -C "$MAST_WEB_TOOLS/gprbuild" --strip-components=1

export GNAT_LLVM_PREFIX="$MAST_WEB_TOOLS/gnat-llvm"
export GPRBUILD="$MAST_WEB_TOOLS/gprbuild/bin/gprbuild"
export PATH="$GNAT_LLVM_PREFIX/bin:$MAST_WEB_TOOLS/gprbuild/bin:$PATH"
```

En macOS, si GNAT-LLVM se compiló localmente (como en el spike), exporta `GNAT_LLVM_PREFIX` a esa instalación y, si no existe `$GNAT_LLVM_PREFIX/lib/clang/21`, define `GNAT_LLVM_RESOURCE_DIR` con un directorio que tenga `lib/wasm32-unknown-wasip1/libclang_rt.builtins.a` (el runtime `rts-wasm-wasi-eh` y el sysroot también deben estar presentes). El script `scripts/build-wasm.sh` no requiere cambios: todo se pasa al `.gpr` como variables externas.

## Compilar el motor WebAssembly

```bash
git clone --recursive https://github.com/rivasjm/MAST-web.git
cd MAST-web
./scripts/build-wasm.sh
```

Pasos que realiza:

1. `scripts/prepare-mast.sh` comprueba que `third_party/mast` está en el commit fijado (se puede omitir con `ALLOW_MAST_REV=1`), copia el submódulo a `build/mast-src/`, elimina su `.git` y copia `wasm/mast_analysis_wasm.gpr` y `wasm/stubs/*.adb` a `build/mast-src/mast_analysis/`.
2. Ejecuta:
   ```bash
   gprbuild -p -j0 -P build/mast-src/mast_analysis/mast_analysis_wasm.gpr \
     -XGNAT_LLVM_PREFIX="$GNAT_LLVM_PREFIX" \
     -XGNAT_LLVM_RESOURCE_DIR="$GNAT_LLVM_RESOURCE_DIR" \
     --target=llvm --RTS="$GNAT_LLVM_PREFIX/lib/gnat-llvm/wasm32/rts-wasm-wasi-eh"
   ```
3. Copia `build/mast-src/mast_analysis/bin_wasm/mast_analysis.wasm` a `build/wasm/mast_analysis.wasm` y `web/public/mast_analysis.wasm`.

El proyecto GPR usa `for Target use "llvm"`, `--target=wasm32-wasip1`, `-O1`, `-E` en el binder y `-Wl,-z,stack-size=16777216` en el enlazador. El aviso `clang: warning: argument unused during compilation: '-static-libgcc'` es inocuo.

## Tests de paridad WASM vs MAST nativo

```bash
node tests/parity/run-parity.mjs
```

- Ejecuta 56 casos (`8 modelos × 7 herramientas`) bajo Node/WASI (`node:wasi`, `tests/parity/run-wasi.mjs`), copiando cada ejemplo como `model.txt` en un directorio temporal.
- Compara la salida normalizada y el código de salida con `tests/parity/golden/*.out` y `tests/parity/cases.json`.
- `tests/parity/normalize.mjs` normaliza **únicamente** `Generation_Profile`, `Generation_Date` y `Generation_Tool`, además de fin de línea y espacios finales.
- Modelos: `e1`, `e2`, `caseva_example`, `edf_example`, `example_5_3_5_4`, `np_example1_mast`, `np_table_16`, `aperiodic_example`.
- Herramientas: `parse`, `default`, `classic_rm`, `non_preemptive_rm`, `edf_monoprocessor`, `offset_based_approx`, `holistic`.

Los golden se generaron con el binario nativo de MAST 1.7.0.1 (mismo código fuente) ejecutado con el fichero copiado como `model.txt`, de modo que `Parsing input file: model.txt` coincide con la ejecución WASM. Para regenerarlos:

```bash
MAST_REF_BIN=/ruta/al/mast_analysis/nativo node tests/parity/update-goldens.mjs
```

El binario nativo de referencia debe ser MAST 1.7.0.1 con el mismo commit de fuentes (`8267d123...`). La regeneración no se ejecuta en CI: CI compara contra los golden versionados.

## Build y pruebas de la web

```bash
cd web
npm ci
npm test                 # Vitest: parser de resultados y generador visual
npm run build            # tsc + Vite + generación de sw.js
npm run preview          # sirve dist en http://localhost:4173/MAST-web/
npm run test:e2e         # Playwright contra vite preview
```

`predev` y `prebuild` ejecutan `node ../scripts/prepare-examples.mjs`, que copia 8 ejemplos de `third_party/mast/examples` a `web/public/examples/` y genera su `index.json`. `npm run build` requiere que `web/public/mast_analysis.wasm` exista (lo genera `scripts/build-wasm.sh`).

Para Playwright en local:

```bash
cd web
npx playwright install chromium   # o --with-deps chromium en Linux
npm run test:e2e
```

Las pruebas E2E cubren: carga de ejemplos y `classic_rm` con exportación JSON; restricciones y errores de sintaxis; editor visual FP/EDF con prioridades RM y validación; historial, recarga, exportación e importación; cancelación de una ejecución larga; funcionamiento offline con service worker; y viewport móvil sin desbordamiento horizontal.

## Integración continua y Pages

`.github/workflows/ci.yml` (ubuntu-24.04) hace en cada push/PR:

1. `actions/checkout@v7` con `submodules: recursive` y verificación del commit de MAST;
2. `actions/setup-node@v7` con Node 24 y caché npm;
3. `actions/cache@v6` para `$RUNNER_TEMP/gnat-llvm` y `$RUNNER_TEMP/gprbuild` (clave basada en `wasm/toolchain.lock`);
4. descarga y verificación SHA256 de GNAT-LLVM y gprbuild si no hay caché;
5. `npm ci`, `./scripts/build-wasm.sh`, paridad, `npm test`, `npm run build`;
6. `npx playwright install --with-deps chromium` y `npx playwright test`;
7. publica `mast-web-dist` como artefacto del workflow.

En push a `main` (o `workflow_dispatch`), el job `deploy` descarga el artefacto, ejecuta `actions/configure-pages@v6`, `actions/upload-pages-artifact@v5` y `actions/deploy-pages@v5` con `environment: github-pages` y permisos `contents: read`, `pages: write`, `id-token: write` (más `actions: read` para descargar el artefacto entre jobs).

La URL publicada es <https://rivasjm.github.io/MAST-web/> porque Vite usa `base: '/MAST-web/'`.

### Activar GitHub Pages

El repositorio debe tener Pages configurado con origen **GitHub Actions** (`build_type=workflow`). Se puede intentar por API con un token con permisos de administración/repositorio:

```bash
gh api -X POST repos/rivasjm/MAST-web/pages -f build_type=workflow
# o, si ya existe:
gh api -X PUT repos/rivasjm/MAST-web/pages -f build_type=workflow
```

Si el token no tiene permisos suficientes, hay que activarlo una vez en **Settings → Pages → Build and deployment → Source: GitHub Actions**; el resto del workflow ya está preparado.

## Solución de problemas

| Síntoma | Causa / solución |
| --- | --- |
| `gprbuild: command not found` | Añade `bin` de gprbuild al `PATH` o exporta `GPRBUILD=/ruta/gprbuild`. |
| `no se encuentra .../bin/llvm-gcc` | Revisa `GNAT_LLVM_PREFIX`; el prefijo es la carpeta que contiene `bin/`, `lib/`, `share/`. |
| `no existe el directorio de recursos de clang` | En Linux usa el prefijo extraído del tarball (tiene `lib/clang/21`). En macOS exporta `GNAT_LLVM_RESOURCE_DIR`. |
| El parser falla en `fgetc` o se cuelga al parsear | Falta la pila de 16 MiB (`-Wl,-z,stack-size=16777216` en el `.gpr`). |
| `third_party/mast está en ... y se esperaba ...` | Ejecuta `git submodule update --init --recursive` y comprueba el commit; no actualices el submódulo. |
| El worker devuelve «No se pudo cargar el motor WebAssembly» | No se ejecutó `scripts/build-wasm.sh` o el despliegue no incluyó `mast_analysis.wasm`; en local ejecuta el build antes de `dev`/`preview`. |
| `npm run build` falla en `tsc` | Usa Node 22.12+/24 y `npm ci` para respetar `package-lock.json`. |
| Playwright no encuentra el navegador | `npx playwright install --with-deps chromium`. |
| Cambios no se ven tras desplegar | El service worker cachea por versión (hash de los ficheros de `dist`); recarga forzada o cierra pestañas para activar la nueva caché. |
| El service worker no se registra en local | Solo se registra en build de producción (`vite preview`); `localhost`/`127.0.0.1` cuentan como contexto seguro. |
