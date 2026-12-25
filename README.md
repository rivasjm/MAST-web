# MAST-web

Static web application to **model, validate, and analyze real-time systems with MAST** (*Modelling and Analysis Suite for Real-Time Applications*) directly in the browser. The analysis engine is the **real Ada code of MAST compiled to WebAssembly** with GNAT-LLVM: there is no backend, no remote API, and the model never leaves your device.

- **Published application:** <https://rivasjm.github.io/MAST-web/>
- **Source code:** <https://github.com/rivasjm/MAST-web>
- **Original MAST:** <https://github.com/istr-uc/MAST> (submodule pinned at `8267d1236136adce25557acfe4245dd5a70e697f`)
- **License:** GPL-3.0-or-later (`LICENSE` and `NOTICE`)

## Features

- **Industrial workbench layout** with a fixed explorer sidebar on the left: **My systems** (UUID-based user systems) and **Examples** (10 curated read-only MAST models with search/filter and metadata/tags such as policy, processors, and assignment friendliness). Click a row to select it and **double-click** (or press Enter) to open it in the editor; row actions include open, rename, duplicate, delete with undo, and download.
- **System lifecycle**: create a new system from a visual template, a blank text model, or an imported `.txt`; editable system name (label), source/validation badges, autosave with revision conflict detection, and **Download system (.txt)** including unsaved changes.
- **Visual/Text ownership**: each system is owned by exactly one editor. Visual systems have an editable form and a read-only Text preview with explicit **Convert to text**; until you accept the conversion you can revert to the visual form. Text systems show a read-only structure summary on the Visual tab instead of attempting reverse parsing.
- **Graphical visual editor in the Visual tab (next to the Text editor)**, modelled on MAST's GTK `GMastEditor`: a notebook with **Resources** (processing resources and primary schedulers), **Servers** (scheduling servers), **Shared** resources, **Operations**, and **Transactions** canvases. Objects are draggable nodes with connector arrows (processor → scheduler → server, composite operation → members); selecting or right-clicking a node opens a **Properties** inspector with the corresponding fields. Supported objects include multiple `Regular_Processor` resources, `Primary_Scheduler` with Fixed Priority or EDF, regular scheduling servers with Fixed Priority / Non-preemptible FP / EDF policies and per-server **Fixed / Let MAST assign** (`Preassigned => YES/NO`), Priority Inheritance / Immediate Ceiling / SRP shared resources, Simple and Composite operations (execution times and shared-resource lists), and Regular transactions with Periodic/Sporadic/Unbounded/Bursty external events, internal events with timing requirements/deadlines, and Activity event handlers. Toolbar actions add objects, **RM priorities** assigns rate-monotonic priorities, switching a scheduler to EDF converts its fixed-priority servers, invalid fields/references are reported inline, and the generated MAST text can be validated with `parse`, copied, downloaded, or converted to a text-owned system.
- **MAST engine in WebAssembly** running in a Web Worker with `@bjorn3/browser_wasi_shim` and an in-memory virtual filesystem. Available tools: `parse`, `default`, `classic_rm`, `non_preemptive_rm`, `edf_monoprocessor`, `offset_based_approx`, and `holistic`.
- **Docked analysis inspector** on the right of the editor with a persistent configuration workflow: human-labeled Analysis selector with restriction hints and “likely incompatible” warnings, a separate **Assignment** toggle and technique selector (Proportional Deadline PD, Normalized Proportional Deadline NPD, Ultimate Deadline UD, Effective Deadline ED, monoprocessor, HOSPA, EQS, EQF, simulated annealing), Slack, Ceilings (locked on while assignment is on, because assignment implies ceilings), and an **Advanced** section with verbose, timeout, and the equivalent CLI command preview. **Validate** (parse only), **Run analysis**, and **Cancel** live in the inspector footer. Results are docked directly below the editor so model, configuration, and results are visible together.
- **Priority and scheduling parameter assignment**: captured with `-d assigned_model.txt`; results compare before → after parameters, clearly show **No parameters changed** when the assigned model is identical, and offer **Save as new system** plus download of the assigned model.
- **Four-tab results visualizer**:
  1. **Overview** — verdict first (Schedulable / Not schedulable / Error / Restriction not met / Parse error / Cancelled / Timed out), run metadata, global metrics, utilization for every processor, and tables for `NOT-SCHEDULABLE` too.
  2. **Flows & Tasks** — per-flow timing cards (slack, worst/best response, jitter, blocking, suspensions) plus expandable task rows and a flat sortable task table joined through event → activity → operation/server from the MAST model, with explicit **Not resolved** rows and response/deadline bars.
  3. **Assignment** — assigned parameters table (server, policy, priority/deadline, preassigned), before → after comparison highlighting changes, no-change state, and Save as new system.
  4. **Raw** — stdout/stderr, parser diagnostics, optional `mast_parser.lis`, copy-to-clipboard, and downloads for results `.json`, raw `.txt`, and assigned model `.txt`.
- **Stale-results protection**: runs are tied to the system UUID and to a content/config hash. Changing the model or run configuration keeps the previous results visible with **Results are from an earlier version** and **Run again**.
- **History snapshots**: record one immutable snapshot per `Run analysis` (failed runs/timeouts included; validations and cancellations are not snapshotted). Two-pane History with snapshot list and detail, raw output re-parsed on open, **Restore as copy** (never overwrites saved systems or global preferences), **Run again**, pin/delete, basic comparison of two snapshots, storage usage estimate, limits, and JSON export/import (accepts legacy v1 exports too).
- **Storage v2**: IndexedDB stores `systems`, `snapshots`, and `validations` with UUID identifiers; v1 `runs`/`models` and legacy Spanish enum values migrate automatically. Visible banners handle blocked/versionchange upgrades, quota errors, and multi-tab edit conflicts (with Save as copy). Global preferences and per-system drafts live in localStorage, separate from snapshot data.
- **Offline support and PWA**: service worker generated at build time that precaches the application, the `.wasm`, and examples, with a version hash computed from file **contents**; works offline after the first load. No telemetry or third-party requests.
- **Responsive and accessible design** with light/dark/system theme: mobile explorer drawer, Model/Configure/Results panes, sticky run actions, stacked table cards, keyboard-accessible tabs with arrow navigation, and non-color status labels.

## Quick start

```bash
git clone --recursive https://github.com/rivasjm/MAST-web.git
cd MAST-web

# 1) Toolchain (Linux x86_64; see docs/build.md for details and macOS)
#    GNAT-LLVM 16.1.5 and gprbuild 26.0.1 pinned in wasm/toolchain.lock
export GNAT_LLVM_PREFIX=/path/to/gnat-llvm
export PATH="$GNAT_LLVM_PREFIX/bin:/path/to/gprbuild/bin:$PATH"

# 2) Compile MAST's Ada engine to WebAssembly and prepare examples
./scripts/build-wasm.sh
node tests/parity/run-parity.mjs

# 3) Web
cd web
npm ci
npm test          # unit tests (Vitest)
npm run dev       # development server at http://localhost:5173/MAST-web/
# production:
npm run build
npm run preview
npm run test:e2e  # Playwright (Chromium)
```

The `.wasm` and copied examples are **not versioned**: they are generated by `scripts/build-wasm.sh` and `scripts/prepare-examples.mjs` (the latter runs automatically in `predev`/`prebuild`).

## Usage

### 1. Load, create, or edit a system

- **My systems** lists user-created and imported models (UUID identity, editable label). **Examples** lists 10 read-only models from `third_party/mast/examples`: `e1`, `e2`, `caseva_example`, `edf_example`, `example_5_3_5_4`, `example_5_2_4_1`, `example_5_3_5_2`, `np_example1_mast`, `np_table_16`, and `aperiodic_example`. Running an example does not copy it; editing one creates a working copy in My systems with a visible notice.
- **New system** offers **Visual template**, **Blank text model**, and **Import .txt**. Name is only a label; IDs are stable UUIDs.
- The **Visual** and **Text** tabs follow explicit ownership: Visual systems edit the graphical model and show a read-only Text preview until **Convert to text** (revertible until accepted); Text systems edit text and show a read-only structure summary on the Visual tab.
- The graphical visual editor follows GMastEditor's object categories: Resources & Schedulers, Scheduling Servers, Shared Resources, Operations and Transactions. Click or right-click nodes to edit properties; drag to arrange the diagram; use toolbar buttons to add objects; use **RM priorities** to order fixed-priority servers by transaction period. Each server can be **Fixed** (`Preassigned => YES`) or **Let MAST assign** (`Preassigned => NO`).

### 2. Configure and run

| Tool | Purpose | Typical MAST restrictions |
| --- | --- | --- |
| `parse` | Validates syntax and reports errors with line/column | — |
| `default` | Automatic analysis selection (may choose unexposed tools such as `offset_based_slanted`) | Most permissive; start here |
| `classic_rm` | Classic Rate Monotonic | Requires `Fixed_Priority` and simple transactions |
| `non_preemptive_rm` | Non-preemptive RM | Requires `Fixed_Priority` |
| `edf_monoprocessor` | Single-processor EDF | Requires an `EDF` scheduler (`EDF_Only`) |
| `offset_based_approx` | Approximate offset-based analysis | — |
| `holistic` | Holistic analysis | — |

- Open **Details** in the run bar to choose Analysis, enable Assignment (`-p`) with a technique (`-t`), and toggle Slack (`-s`) and Ceilings (`-c`). Assignment implies ceilings, so Ceilings is checked and locked while assignment is on. The analysis selector marks likely incompatibilities but never blocks MAST, which remains the authority.
- **Advanced** holds Verbose (`-v`), the maximum time (10 s–2 min), and the live equivalent CLI preview. **Cancel** terminates the worker.
- **Validate** runs `parse` only and does not create a history snapshot; it updates the latest validation status of the active system. `Run analysis` creates one snapshot even for failed runs and timeouts; cancellations are not snapshotted.

### 3. Read the results

- **Overview** puts the verdict first and shows metadata, metrics, utilization for every processor, resource tables, warnings, and `NOT-SCHEDULABLE` results.
- **Flows & Tasks** shows per-flow timing tables and task rows joined through the parsed MAST model (`Event_Handlers` output event → operation/server); unresolved joins are labeled **Not resolved** instead of being guessed. Response/deadline bars use the deadline from the model.
- **Assignment** shows assigned scheduling parameters, before → after diffs, highlights changes, shows **No parameters changed** when applicable, offers **Save as new system**, and exposes the assigned model text.
- **Raw** keeps stdout/stderr, parser diagnostics, and `mast_parser.lis` as a fallback and for copying/downloading. MAST values of `1.000E+100` (unbounded) are displayed as `∞` with the raw value in the title/raw output.
- If a run fails a restriction, the MAST message is displayed (for example `Classic Rate Monotonic Analysis Restrictions not met: Fixed_Priority_Only`). Parse errors include line/column and jump-to-line on text models.

### 4. History, snapshots, import, and export

- **History** has a two-pane snapshot view: select a snapshot to view its config/results (raw output is re-parsed on open), **Restore as copy** (loads system + config + results into a new copy in My systems without touching global preferences), **Run again**, pin, delete, and compare two snapshots. Snapshots include exact system content/visual state, structured run config, engine/app version, raw output, files, and timestamps.
- Export history as JSON (`version: 2` with `systems` and `snapshots`) and import into another browser; legacy `version: 1` exports (`runs`/`models`) are migrated on import. Limits and pruning apply consistently to imported data.
- Local data lives in this browser's IndexedDB; clearing site data deletes it. There is no synchronization or backend. Blocked storage upgrades and quota errors are shown as visible banners, not silent fallbacks.

### 5. Offline use

After the first load with network access, the service worker precaches the HTML, JS/CSS, the `.wasm`, examples, and icons. From then on the application works offline (including analysis). The header indicator shows "Offline" when the browser loses network connectivity.

## Architecture

```
Browser (GitHub Pages, /MAST-web/)
├─ React + TypeScript + CodeMirror (web/src)
│   ├─ Explorer, workspace shell, run bar, visual/text editors
│   ├─ Results visualizer (Overview / Flows & Tasks / Assignment / Raw)
│   ├─ History snapshots and comparison
│   └─ IndexedDB v2 (systems, snapshots, validations) + localStorage (prefs, per-system drafts)
├─ Web Worker (web/src/worker/mast.worker.ts)
│   ├─ @bjorn3/browser_wasi_shim (in-memory WASI preview1)
│   ├─ Virtual FS: model.txt → mast_analysis.wasm <tool> [options] model.txt
│   └─ stdout/stderr, output files (e.g. assigned_model.txt), and exit code
├─ public/mast_analysis.wasm  ← MAST Ada compiled with GNAT-LLVM (not versioned)
└─ Service Worker + manifest (offline PWA)
```

The binary is built from the submodule sources without modifying them: `scripts/prepare-mast.sh` copies `third_party/mast` to `build/mast-src` and applies `wasm/patches/mast-wasm.patch` plus `wasm/mast_analysis_wasm.gpr`; `scripts/prepare-rts.sh` makes a private copy of the WASI runtime and adds the missing GNAT `Ada.Numerics` units from `wasm/runtime/`; and `scripts/build-wasm.sh` invokes `gprbuild` with GNAT-LLVM (`--target=llvm`, `wasm32-wasip1`, custom runtime, 16 MiB stack). The result is copied to `build/wasm/` and `web/public/`.

More details: [docs/architecture.md](docs/architecture.md), [docs/build.md](docs/build.md), and [docs/limitations.md](docs/limitations.md).

## Tests

- **WASM vs native MAST parity**: 58 cases (8 models × 7 tools plus 2 assignment cases for simulated annealing and HOSPA) in `tests/parity/`. The golden tests in `tests/parity/golden/` were generated with the native MAST 1.7.0.1 binary and are compared against the `.wasm` run under Node/WASI (`node:wasi`), normalizing only `Generation_Profile`, `Generation_Date`, and `Generation_Tool`. Both copy the file as `model.txt`. Command: `node tests/parity/run-parity.mjs`. Regeneration: `MAST_REF_BIN=/path/to/mast_analysis node tests/parity/update-goldens.mjs`.
- **Unit tests (Vitest)**: 39 tests across 5 files covering visual model generation/per-task preassignment, tool/option catalog and parsing, MAST output parser, assignment parameter diff and no-change detection, model structure join, storage v2 migration/UUIDs/hashes/drafts/restore semantics, and quota error detection.
- **E2E (Playwright + Chromium)**: 12 tests covering explorer and row actions, examples, `classic_rm` and `default`, result tabs, downloads, restrictions, syntax errors with jump-to-line, `NOT-SCHEDULABLE` tables, visual/text conversion and ownership, per-task preassignment, assignment before/after and no-change state, history snapshots (restore copy, prefs isolation, pin, compare, delete, export/import, rerun), stale results, IndexedDB v1 → v2 migration, blocked upgrade banner, cancellation, offline service worker, and mobile layout without overflow.

## CI and GitHub Pages

`.github/workflows/ci.yml` runs on `ubuntu-24.04` for every push to `main`, pull request, and manual dispatch:

1. checkout with submodules and verification of the pinned MAST commit;
2. pinned URL and SHA256 download of GNAT-LLVM 16.1.5 and gprbuild 26.0.1 (`wasm/toolchain.lock`);
3. `scripts/build-wasm.sh`, parity tests, unit tests, Vite production build with service worker, and E2E tests;
4. on pushes to `main`, downloads the artifact and deploys to GitHub Pages with `actions/configure-pages`, `actions/upload-pages-artifact`, and `actions/deploy-pages` (permissions `contents: read`, `pages: write`, `id-token: write`, environment `github-pages`).

The repository contains no generated binaries or `node_modules`.

## Repository structure

```
web/                     Vite + React + TypeScript application
  src/                   UI shell, explorer, run bar, results, history, worker, parser, storage, styles
  public/                Manifest, icons, and generated wasm and examples
  e2e/                   Playwright tests
  playwright.config.ts
wasm/
  mast_analysis_wasm.gpr GPR project for wasm32-wasip1
  patches/mast-wasm.patch WebAssembly compatibility patch (removes timed async abort)
  runtime/               Vendored GNAT Ada.Numerics runtime units
  toolchain.lock         Pinned URLs and SHA256 values (GNAT-LLVM, gprbuild, MAST)
scripts/
  prepare-mast.sh        Copies MAST and applies the patch/gpr without touching the submodule
  prepare-rts.sh         Prepares a private WASI runtime with missing numerics units
  build-wasm.sh          Builds and copies mast_analysis.wasm
  prepare-examples.mjs   Copies 10 examples + metadata index to web/public/examples
third_party/mast/        MAST submodule at the pinned commit
tests/parity/            Node/WASI runner, golden tests, and cases
docs/                    architecture.md, build.md, limitations.md, STATUS.md
.github/workflows/ci.yml
LICENSE NOTICE README.md
```

## Main limitations

- Only **text** `.txt` format (MAST's XML conversion requires spawning an external process, which does not work in WASM).
- Priority and scheduling parameter assignment is available through `-p` and `-t` with ceilings implied by assignment; the optional assignment-parameters file (`-a`) is not exposed. Other tools in the binary are not validated in the UI.
- The graphical visual editor follows GMastEditor's main object model (processors/primary schedulers, regular servers, shared resources, simple/composite operations, transactions with external/internal events and Activity handlers) but does not yet cover secondary schedulers, networks/drivers/timers, multi-input/multi-output event handlers, or arbitrary MAST text reverse-parsing. Use the text editor for those models.
- The results parser targets MAST 1.7.0.1 output; if it does not recognize a block, the raw output is kept as a fallback. Per-task joins use the parsed model structure and the assigned model when present; unresolved rows are shown explicitly as **Not resolved**.
- Snapshot tasks are immutable per browser profile; there is no cloud sync. Pinned snapshots are kept first when enforcing the 100-snapshot/100-system limits.
- CI E2E tests run on Chromium; offline mode requires an initial network load and a secure context (HTTPS or localhost).

See [docs/limitations.md](docs/limitations.md) for full details.

## License and attribution

MAST-web is distributed under **GPL-3.0-or-later**. It includes and runs compiled code derived from MAST (Universidad de Cantabria), also under the GPL. Attribution details, the exact commit, the WebAssembly adaptations, and third-party licenses are in [`NOTICE`](NOTICE). MAST source code and the scripts to reproduce the binary are in this repository and at <https://github.com/istr-uc/MAST>.
