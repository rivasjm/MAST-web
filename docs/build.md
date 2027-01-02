# Build and test guide

The entire MAST-web build is reproducible from sources and toolchains pinned in `wasm/toolchain.lock`. Generated artifacts (`build/`, `web/dist/`, `web/public/mast_analysis.wasm`, `web/public/examples/`) are not versioned.

## Pinned toolchain

| Component | Version | Source | SHA256 |
| --- | --- | --- | --- |
| GNAT-LLVM | 16.1.5 | `https://github.com/ovenpasta/gnat-llvm/releases/download/v16.1.5/gnat_llvm-16.1.5-x86_64-linux.tar.gz` | `6d40dfb174377fd0e982a880e25834a57fb6b9678241aea31f153323909510cc` |
| gprbuild | 26.0.1 | `https://github.com/alire-project/GNAT-FSF-builds/releases/download/gprbuild-26.0.0-1/gprbuild-x86_64-linux-26.0.0-1.tar.gz` | `e3f27f2515ec04d963f6badade6595993b1c091ba15d1919a7c75aad1b7ed49b` |
| MAST | commit `8267d1236136adce25557acfe4245dd5a70e697f` | `https://github.com/istr-uc/MAST.git` (`third_party/mast`) | pinned by submodule |
| Node.js | 24 in CI (minimum 22.12) | `actions/setup-node` | — |

The GNAT-LLVM SHA256 comes from the release's `.sha256` and `.toml`. The GNAT-LLVM package **already includes** the `rts-wasm-wasi-eh` runtime, the WASI sysroot, and `lib/clang/21/lib/wasm32-unknown-wasip1/libclang_rt.builtins.a`; there is no need to download `wasi-sdk` separately on Linux. gprbuild 26.0.1 is distributed in the `gprbuild-26.0.0-1` release of `alire-project/GNAT-FSF-builds` (the asset is named `gprbuild-x86_64-linux-26.0.0-1.tar.gz`). The same values are in `.github/workflows/ci.yml` and `wasm/toolchain.lock`.

## Local requirements

- Linux x86_64 (recommended path, identical to CI) or macOS with a local GNAT-LLVM 16.1.5 installation that includes the `wasm32/rts-wasm-wasi-eh` runtime, the WASI sysroot, and the `llvm-gcc` compiler.
- `gprbuild` 26.x (for example, the tarball pinned above on Linux).
- Node.js 22.12+ (24 recommended) and npm.
- `git`, `curl`, `tar`, `sha256sum` (or `shasum -a 256` on macOS).

Environment variables recognized by `scripts/build-wasm.sh`:

| Variable | Description |
| --- | --- |
| `GNAT_LLVM_PREFIX` | GNAT-LLVM root (contains `bin/llvm-gcc`, `lib/gnat-llvm/...`). If unset, inferred from `llvm-gcc` on `PATH`. |
| `GNAT_LLVM_RESOURCE_DIR` | Clang resource directory containing `lib/wasm32-unknown-wasip1/libclang_rt.builtins.a`. Defaults to `$GNAT_LLVM_PREFIX/lib/clang/21` (Linux package layout). The macOS spike installation used `~/mast-wasm-spike/wasi/resource`. |
| `GPRBUILD` | Path to the gprbuild executable (`gprbuild` from `PATH` by default). |
| `LLVM_GCC` | Path to `llvm-gcc` (defaults to `$GNAT_LLVM_PREFIX/bin/llvm-gcc`). |
| `LLVM_AR` | Path to `llvm-ar` (defaults to `$GNAT_LLVM_PREFIX/bin/llvm-ar` or `PATH`). |
| `LLVM_RANLIB` | Path to `llvm-ranlib` (optional; falls back to `llvm-ar s`). |

## Toolchain setup (Linux x86_64)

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

On macOS, if GNAT-LLVM was built locally (as in the spike), point `GNAT_LLVM_PREFIX` at that installation and, if `$GNAT_LLVM_PREFIX/lib/clang/21` does not exist, set `GNAT_LLVM_RESOURCE_DIR` to a directory containing `lib/wasm32-unknown-wasip1/libclang_rt.builtins.a` (the `rts-wasm-wasi-eh` runtime and sysroot must also be present). The `scripts/build-wasm.sh` script needs no changes: everything is passed to the `.gpr` as external variables.

## Compiling the WebAssembly engine

```bash
git clone --recursive https://github.com/rivasjm/MAST-web.git
cd MAST-web
./scripts/build-wasm.sh
```

Steps performed:

1. `scripts/prepare-mast.sh` checks that `third_party/mast` is at the pinned commit (can be skipped with `ALLOW_MAST_REV=1`), copies the submodule to `build/mast-src/`, removes its `.git`, applies `wasm/patches/mast-wasm.patch` (removes timed `select ... then abort` blocks), and copies `wasm/mast_analysis_wasm.gpr` into `build/mast-src/mast_analysis/`.
2. `scripts/prepare-rts.sh` copies the stock `rts-wasm-wasi-eh` runtime to `build/rts-wasm-wasi-eh/`, installs the missing GNAT `Ada.Numerics` units from `wasm/runtime/`, compiles them for wasm32 with `llvm-gcc`, and appends them to `libgnat.a` with `llvm-ar`.
3. Runs:
   ```bash
   gprbuild -p -j0 -P build/mast-src/mast_analysis/mast_analysis_wasm.gpr \
     -XGNAT_LLVM_PREFIX="$GNAT_LLVM_PREFIX" \
     -XGNAT_LLVM_RESOURCE_DIR="$GNAT_LLVM_RESOURCE_DIR" \
     -XMAST_WASM_RTS="$PWD/build/rts-wasm-wasi-eh" \
     --target=llvm --RTS="$PWD/build/rts-wasm-wasi-eh"
   ```
4. Copies `build/mast-src/mast_analysis/bin_wasm/mast_analysis.wasm` to `build/wasm/mast_analysis.wasm` and `web/public/mast_analysis.wasm`.

The GPR project uses `for Target use "llvm"`, `--target=wasm32-wasip1`, `-O1`, `-E` in the binder, and `-Wl,-z,stack-size=16777216` in the linker. The `clang: warning: argument unused during compilation: '-static-libgcc'` warning is harmless. The prebuilt toolchain directory is never modified.

## WASM vs native MAST parity tests

```bash
node tests/parity/run-parity.mjs
```

- Runs 58 cases (`8 models × 7 tools` plus 2 assignment cases) under Node/WASI (`node:wasi`, `tests/parity/run-wasi.mjs`), copying each example as `model.txt` into a temporary directory.
- Compares normalized output and exit code against `tests/parity/golden/*.out` and `tests/parity/cases.json`.
- `tests/parity/normalize.mjs` normalizes **only** `Generation_Profile`, `Generation_Date`, and `Generation_Tool`, plus line endings and trailing spaces.
- Models: `e1`, `e2`, `caseva_example`, `edf_example`, `example_5_3_5_4`, `np_example1_mast`, `np_table_16`, `aperiodic_example`, plus `example_5_2_4_1` and `example_5_3_5_2` for assignment parity.
- Tools: `parse`, `default`, `classic_rm`, `non_preemptive_rm`, `edf_monoprocessor`, `offset_based_approx`, `holistic`; assignment cases use `-p -s -t annealing` and `-p -s -t hospa`.

The goldens were generated with the native MAST 1.7.0.1 binary (same source code) run with the file copied as `model.txt`, so `Parsing input file: model.txt` matches the WASM run. To regenerate them:

```bash
MAST_REF_BIN=/path/to/native/mast_analysis node tests/parity/update-goldens.mjs
```

The reference native binary must be MAST 1.7.0.1 with the same source commit (`8267d123...`). Regeneration does not run in CI: CI compares against the versioned goldens.

## Web build and tests

```bash
cd web
npm ci
npm test                 # Vitest: 171 unit tests (generators, reverse parser, Fixed_Priority_Network drivers/validation, Timeline projection/simulation, simple tasks projection/policy/scheduling fields, tools, parsers, join, storage v3)
npm run build            # tsc + Vite + sw.js generation
npm run preview          # serves dist at http://localhost:4173/MAST-web/
npm run test:e2e         # Playwright against vite preview
```

`predev` and `prebuild` run `node ../scripts/prepare-examples.mjs`, which copies 39 curated examples from `third_party/mast/examples` to `web/public/examples/` and generates `index.json` with metadata/tags and category folder labels. On first load the application seeds those examples (plus a visual template case) as ordinary cases in IndexedDB; `File → Restore built-in examples` adds missing ones. `npm run build` requires `web/public/mast_analysis.wasm` to exist (generated by `scripts/build-wasm.sh`). The reverse-parser unit tests also round-trip generated models for all 39 bundled examples through `web/public/mast_analysis.wasm` when the binary is present (skipped otherwise).

For Playwright locally:

```bash
cd web
npx playwright install chromium   # or --with-deps chromium on Linux
npm run test:e2e
```

The 44 E2E tests cover: Systems view selection, context menu, rename/duplicate/delete+Undo, filter, preferences; double-click opening editor tabs; Analysis page visual/text results, downloads, restrictions, Problems navigation/filters, `NOT-SCHEDULABLE` results; page tabs Visual editor / Simple editor / Text editor / Analysis and the Visual editor diagram icon; Simple editor periodic task rectangles/C-T-D inspector/shared resources/Scheduling policy Fixed↔EDF selector/Fixed priority & EDF scheduling deadline/RM/task-deadline auto-assign/Save-Discard and eligibility gating/hidden platform creation; graphical visual editor pages/canvas/properties/shared resources/operations/transactions/RM priorities/EDF conversion, transaction activity-box chains with clickable arrows, single-box multi-output handler branching (stacked output arrows from one box), add-after context menus, secondary toolbar removal and sidebar collapse/expand arrows, empty-canvas right-click New actions per notebook page, compact technical ? help tooltips in Analysis config and Visual properties, footer storage/Log/error-warning order with toggle expand/collapse, shared top editor toolbar below Visual/Text/Analysis with Save/Discard restoring last-saved/initial state and Copy MAST/Download .txt, generated-text footer removed, sidebar insert-after-selected and empty new transactions, all mast_analysis tools exposed, all 10 MAST event handler types editable and serialized, Reset to initial built-ins, Restore built-in examples resetting only built-ins, engine info popup replacing the footer, eight color themes plus System auto with header cycling, Preferences preview and GitHub link, Servers scheduler/processor selection with host info, unified Visual/Text editing (new empty system, automatic text generation, Save validating text and syncing Visual, invalid syntax error), analysis configuration staying visible, matching tool/technique hints, transaction/deadline labels, clickable result entities and remembered Visual tabs; editable `linear_transactions_only` (`System_Timer`, `Fixed_Priority_Network`, network server containers, Save/generated text) and its Timeline simulation (`RED_1` lane, chains, jitter, stats, export), editable `simple_message`/`scada_dist` (`Packet_Based_Network`/drivers/`Message_Transmission`) and Timeline simulation of the `simple_message` handler chain, `Fixed_Priority_Network` driver creation/editing/type-switching/deletion with inline and Problems validation, Save/reopen, generated MAST text and Timeline simulation, Timeline Polling/Sporadic Server/Interrupt_FP/Bursty examples with policy tooltips and ticker/context-switch overhead slices/stats, secondary schedulers editable/serialized, Composite and cross-processor deadlock Timeline reporting, all 39 bundled examples opening as editable graphical diagrams with canvases, the Systems explorer `examples` directory with collapsible category folders, text → visual conversion on edit with snapshot and legacy processor rename; `Singular` events and all timing requirement kinds (max miss ratios, output jitter and nested Composite) editable/saved in the Visual editor; `New_Sched_Parameters` overrides (`Overridden_Fixed_Priority`/`Overridden_Permanent_FP`/`None`) editable/saved in the Visual Properties inspector with inline/Problems priority validation, technical help, generated MAST text and Simple/Timeline rejection; read-only unsupported constructs (`Query_Server` `Request_Policy => Prioritized` fallback) and malformed-text fallback; assignment diff/no-change/Create system; History dock view modal, restore copy with prefs isolation, pin, manual snapshot, export/import, delete, rerun; stale results marker; browser Back/Forward navigation across editor pages and systems; IndexedDB v1 → v3 migration and legacy draft rewriting; blocked upgrade banner; cancellation; offline service worker; and mobile workbench without overflow.

## Continuous integration and Pages

`.github/workflows/ci.yml` (ubuntu-24.04) runs on every push/PR:

1. `actions/checkout@v7` with `submodules: recursive` and MAST commit verification;
2. `actions/setup-node@v7` with Node 24 and npm cache;
3. `actions/cache@v6` for `$RUNNER_TEMP/gnat-llvm` and `$RUNNER_TEMP/gprbuild` (key based on `wasm/toolchain.lock`);
4. download and SHA256 verification of GNAT-LLVM and gprbuild on cache miss;
5. `npm ci`, `./scripts/build-wasm.sh`, parity tests, `npm test`, `npm run build`;
6. `npx playwright install --with-deps chromium` and `npx playwright test`;
7. publishes `mast-web-dist` as the workflow artifact.

On pushes to `main` (or `workflow_dispatch`), the `deploy` job downloads the artifact, runs `actions/configure-pages@v6`, `actions/upload-pages-artifact@v5`, and `actions/deploy-pages@v5` with `environment: github-pages` and permissions `contents: read`, `pages: write`, `id-token: write` (plus `actions: read` to download the artifact between jobs).

The published URL is <https://rivasjm.github.io/MAST-web/> because Vite uses `base: '/MAST-web/'`.

### Enabling GitHub Pages

The repository must have Pages configured with source **GitHub Actions** (`build_type=workflow`). You can try via API with a token that has administration/repository permissions:

```bash
gh api -X POST repos/rivasjm/MAST-web/pages -f build_type=workflow
# or, if it already exists:
gh api -X PUT repos/rivasjm/MAST-web/pages -f build_type=workflow
```

If the token lacks sufficient permissions, enable it once in **Settings → Pages → Build and deployment → Source: GitHub Actions**; the rest of the workflow is already prepared.

## Troubleshooting

| Symptom | Cause / solution |
| --- | --- |
| `gprbuild: command not found` | Add gprbuild's `bin` directory to `PATH` or export `GPRBUILD=/path/to/gprbuild`. |
| `.../bin/llvm-gcc not found` | Check `GNAT_LLVM_PREFIX`; the prefix is the directory containing `bin/`, `lib/`, and `share/`. |
| `clang resource directory does not exist` | On Linux use the prefix extracted from the tarball (it has `lib/clang/21`). On macOS export `GNAT_LLVM_RESOURCE_DIR`. |
| The parser fails in `fgetc` or hangs while parsing | Missing the 16 MiB stack (`-Wl,-z,stack-size=16777216` in the `.gpr`). |
| `third_party/mast is at ... and expected ...` | Run `git submodule update --init --recursive` and check the commit; do not update the submodule. |
| The worker returns "Could not load the WebAssembly engine" | `scripts/build-wasm.sh` was not run, or deployment did not include `mast_analysis.wasm`; run the build before `dev`/`preview` locally. |
| `npm run build` fails in `tsc` | Use Node 22.12+/24 and `npm ci` to respect `package-lock.json`. |
| Playwright cannot find the browser | `npx playwright install --with-deps chromium`. |
| Changes are not visible after deployment | The service worker caches by content-hash version of `dist` files; force reload or close tabs to activate the new cache. |
| "Local storage upgrade is blocked by another tab" | Close other MAST-web tabs/windows and reload to finish the IndexedDB v1 → v3 migration. |
| The service worker does not register locally | It registers only in production builds (`vite preview`); `localhost`/`127.0.0.1` count as a secure context. |
