# MAST-web

Static web application to **model, validate, and analyze real-time systems with MAST** (*Modelling and Analysis Suite for Real-Time Applications*) directly in the browser. The analysis engine is the **real Ada code of MAST compiled to WebAssembly** with GNAT-LLVM: there is no backend, no remote API, and the model never leaves your device.

- **Published application:** <https://rivasjm.github.io/MAST-web/>
- **Source code:** <https://github.com/rivasjm/MAST-web>
- **Original MAST:** <https://github.com/istr-uc/MAST> (submodule pinned at `8267d1236136adce25557acfe4245dd5a70e697f`)
- **License:** GPL-3.0-or-later (`LICENSE` and `NOTICE`)

## Features

- **Eclipse RCP-style workbench**:
  - **Cases view** on the left containing a single unified list of cases: the 11 pre-existing built-in cases (10 MAST example models plus a visual template case), user-created cases, and imported `.txt` models. There is no read-only/example distinction: every case can be opened, edited, analyzed, renamed, duplicated, downloaded, and deleted the same way. Built-in cases are seeded once as normal cases (File → **Restore built-in examples** adds missing ones).
  - **Context actions** on every case: right-click or the row `⋮` menu for Open, Analyze, Rename (also F2), Duplicate, Download `.txt`, and Delete with Undo (snapshot cascade included). **Import .txt** is available from the Cases view, toolbar, and File menu, including multiple files.
  - **Editor area with per-case tabs**: double-clicking a case opens its editor tab (single click only selects). Each case editor has flat pages **Visual | Text | Analysis**, avoiding deeply nested tabs.
  - **Menu bar and toolbar** (File, Analysis, View, Help) plus a **status bar** with the active case, save state, run progress, clickable problem counters, storage usage, and Log shortcut.
  - **Bottom dock** with persistent tabs:
    - **Problems**: one centralized derived list of all validation errors/warnings and latest parser/MAST/runtime/storage diagnostics (severity, source, case, location, message, filters, click-to-navigate). No scattered warning/error blocks in editors or results; “not schedulable” is a result verdict, not a Problem entry.
    - **Log**: clearable workbench event/notification history.
    - **History**: immutable snapshots filtered by the active case (or all cases), with View modal, Restore as copy, Run again, pin, and delete. Snapshots are created per analysis run (failed/timeouts included; cancellations excluded), per manual **Snapshot**, and before explicit Visual → Text conversion. Validation does not create snapshots.
  - **Preferences** dialog for global defaults (theme, default analysis tool/timeout/options for newly created cases); each case stores its own analysis configuration.
- **Case creation and import**: create from a **Visual template**, a **Blank text model**, or **Import .txt**; name is an editable label and identity is a stable UUID. Optional per-case analysis configuration and autosave with revision conflict detection (Save as new case).
- **Visual/Text model kinds**: cases created visually open in the **Visual** page by default; imported/text cases open in **Text** by default. Visual cases have a read-only Text preview with explicit one-way **Convert to text** (a snapshot is saved first; no automatic reverse parsing). Text cases show a read-only structure summary on the Visual page.
- **Graphical visual editor in the Visual page**, modelled on MAST's GTK `GMastEditor`: a notebook with **Resources** (processing resources and primary schedulers), **Servers** (scheduling servers), **Shared** resources, **Operations**, and **Transactions** canvases. Objects are draggable nodes with connector arrows (processor → scheduler → server, composite operation → members); selecting or right-clicking a node opens a **Properties** inspector with the corresponding fields. Supported objects include multiple `Regular_Processor` resources, `Primary_Scheduler` with Fixed Priority or EDF, regular scheduling servers with Fixed Priority / Non-preemptible FP / EDF policies and per-server **Fixed / Let MAST assign** (`Preassigned => YES/NO`), Priority Inheritance / Immediate Ceiling / SRP shared resources, Simple and Composite operations (execution times and shared-resource lists), and Regular transactions with Periodic/Sporadic/Unbounded/Bursty external events, internal events with timing requirements/deadlines, and Activity event handlers. Toolbar actions add objects, **RM priorities** assigns rate-monotonic priorities, switching a scheduler to EDF converts its fixed-priority servers, invalid fields/references are reported in Problems, and the generated MAST text can be copied, downloaded, or converted to text.
- **Text editor**: CodeMirror 6 with MAST syntax highlighting, read-only visual preview mode, jump-to-line from parser Problems, drag & drop/import, and `.txt` download.
- **MAST engine in WebAssembly** running in a Web Worker with `@bjorn3/browser_wasi_shim` and an in-memory virtual filesystem. Available tools: `parse`, `default`, `classic_rm`, `non_preemptive_rm`, `edf_monoprocessor`, `offset_based_approx`, and `holistic`.
- **Analysis page (inside each case editor)**:
  - Top: persistent analysis configuration (tool with descriptions/restriction hints/likely incompatibility hints, Assignment toggle + technique selector with PD = Proportional Deadline, NPD = Normalized Proportional Deadline, UD = Ultimate Deadline, ED = Effective Deadline, Slack, Ceilings locked with assignment, Advanced verbose/timeout/CLI preview), plus Validate, Run analysis, and Cancel/Stop. Configuration can be collapsed to give room to results.
  - Bottom: results tied to the case with a **Visual | Text** switch. Visual results include **Overview** (verdict first, metrics, utilization for every processor and `NOT-SCHEDULABLE` tables), **Flows & Tasks** (per-flow timing cards, joined task rows via model Event_Handlers → operations/servers with explicit Not resolved rows and response/deadline bars), and **Assignment** (assigned parameters, before → after diff highlighting, No parameters changed state, Create case from assigned model, assigned model download). Text results show raw stdout/stderr, parser diagnostics, `mast_parser.lis`/files, and copy/download actions.
  - Results are tied to the case UUID and content+config hash; changing the model/config keeps them visible with a compact **Results from an earlier version** marker and Run again.
- **Storage v2**: IndexedDB stores `systems` (cases with kind, content/visual model, per-case analysis configuration, arbitrary label, origin metadata), `snapshots`, and `validations` with UUID identifiers; v1 `runs`/`models` and legacy Spanish enum values migrate automatically. Visible banners handle blocked/versionchange upgrades, quota errors, and multi-tab edit conflicts. Global preferences and per-case drafts live in localStorage, separate from snapshot data.
- **Offline support and PWA**: service worker generated at build time that precaches the application, the `.wasm`, and examples, with a version hash computed from file **contents**; works offline after the first load. No telemetry or third-party requests.
- **Responsive and accessible design** with light/dark/system theme: mobile drawer Cases view, scrollable editor pages, keyboard-accessible tabs with arrow navigation, accessible menus/context actions, and non-color status labels.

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

### 1. Work with cases

- The **Cases** view on the left lists all cases uniformly (pre-existing built-in examples, your cases, and imported `.txt` files). Single-click selects; **double-click** (or Enter) opens the case editor; right-click or `⋮` offers Open, Analyze, Rename, Duplicate, Download `.txt`, and Delete (with Undo). F2 renames the selected case.
- Create cases with **New case** (Visual template, Blank text model, Import `.txt`) or toolbar **New visual case**, **New text case**, **Import .txt**. Multiple `.txt` files can be imported; a case that is invalid MAST is still imported and can be validated to see its parser errors in Problems.
- Visual cases open on the **Visual** page by default; text/imported cases open on **Text**. Use the case page tabs **Visual | Text | Analysis** to switch. Global defaults for new cases are in **Preferences** (toolbar/settings button or File → Preferences).

### 2. Edit models

- **Visual page** (visual cases): GMastEditor-style notebook (Resources, Servers, Shared, Operations, Transactions) with draggable nodes, connector arrows, toolbar creation actions, and a Properties inspector. Use **Convert to text** for explicit one-way conversion (a pre-conversion snapshot is stored in History). Text cases show a read-only structure summary on the Visual page.
- **Text page**: CodeMirror editor for text cases; read-only generated preview for visual cases. Parser Problems jump to the reported line.

### 3. Configure and analyze

- Open **Analysis** in the case editor (or use the toolbar Run/Validate/Stop actions). Configuration belongs to the case; changing it does not overwrite global preferences.
- Analysis tools and restrictions are shown in the selector/hint; MAST remains authoritative. Assignment (`-p`) implies ceilings (`-c` is locked on). Advanced contains verbose (`-v`), maximum time (10 s–2 min), and the live CLI preview.
- **Validate** runs `parse` only and does not create a snapshot; **Run analysis** creates one snapshot per analysis (failed runs and timeouts included; cancellations are not snapshotted). Stop terminates the worker.

### 4. Read results and Problems

- Results appear below the configuration with **Visual | Text**. Overview shows the verdict, metrics, every processor's utilization, and `NOT-SCHEDULABLE` tables. Flows & Tasks joins MAST output events through the model structure to operations/servers, marks unresolved rows, and draws response/deadline bars. Assignment shows before → after diffs, No parameters changed, downloads, and **Create case from assigned model**. Text shows raw output/diagnostics/files.
- All warnings and errors are collected in the bottom **Problems** view (filters All/Errors/Warnings, source/case/location/message, click to navigate to the visual page, parser line, or analysis results). The status bar shows clickable error/warning counts. **Log** records events such as imports, runs, conversions, and snapshots; **History** lists snapshots for the active case (or all cases).

### 5. History, backup, preferences

- History snapshots are immutable; **View** opens their results/model, **Restore as copy** creates a new case without touching global preferences, **Run again** creates a copy and runs the stored configuration, and snapshots can be pinned/deleted. Toolbar **Snapshot** saves a manual model snapshot; Visual → Text conversion saves a pre-conversion snapshot.
- **File → Export workspace JSON / Import workspace JSON** backs up and restores all cases and snapshots; legacy v1 exports are accepted and migrated. Deleting a case removes its snapshots and can be undone immediately from the toast.
- Local data lives in this browser's IndexedDB; clearing site data deletes it. Blocked upgrades and quota errors are shown as visible banners, not silent fallbacks.

### 6. Offline use

After the first load with network access, the service worker precaches the HTML, JS/CSS, the `.wasm`, examples, and icons. From then on the application works offline (including analysis). The header indicator shows "Offline" when the browser loses network connectivity.

## Architecture

```
Browser (GitHub Pages, /MAST-web/)
├─ React + TypeScript + CodeMirror (web/src)
│   ├─ Eclipse-style workbench: menu/toolbar, Cases view, editor tabs
│   ├─ Case editor pages: Visual (GMastEditor-style), Text, Analysis
│   ├─ Analysis config top + results (Visual | Text) below
│   ├─ Bottom dock: Problems / Log / History snapshots
│   └─ IndexedDB v2 (cases, snapshots, validations) + localStorage (prefs, per-case drafts)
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
  src/                   Workbench shell, Cases view, editors, Analysis page, Problems/Log/History dock, worker, parser, storage, styles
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
  prepare-examples.mjs   Copies 10 examples + metadata index to web/public/examples (seeded as built-in cases)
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
