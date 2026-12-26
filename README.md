# MAST-web

Static web application to **model, validate, and analyze real-time systems with MAST** (*Modelling and Analysis Suite for Real-Time Applications*) directly in the browser. The analysis engine is the **real Ada code of MAST compiled to WebAssembly** with GNAT-LLVM: there is no backend, no remote API, and the model never leaves your device.

- **Published application:** <https://rivasjm.github.io/MAST-web/>
- **Source code:** <https://github.com/rivasjm/MAST-web>
- **Original MAST:** <https://github.com/istr-uc/MAST> (submodule pinned at `8267d1236136adce25557acfe4245dd5a70e697f`)
- **License:** GPL-3.0-or-later (`LICENSE` and `NOTICE`)

## Features

- **Eclipse RCP-style workbench**:
  - **Systems view** on the left containing a single unified list of systems: the 11 pre-existing built-in systems (10 MAST example models plus a visual template system), user-created systems, and imported `.txt` models. There is no read-only/example distinction: every system can be opened, edited, analyzed, renamed, duplicated, downloaded, and deleted the same way. Built-in systems are seeded once as normal systems. File → **Restore built-in examples** resets all built-in systems to fresh copies of their initial state and restores missing ones without touching user-created systems; File → **Reset** replaces all systems, snapshots, and validation statuses with the initial built-in systems while keeping preferences.
  - **Context actions** on every system: right-click or the row `⋮` menu for Open, Analyze, Rename (also F2), Duplicate, Download `.txt`, and Delete with Undo (snapshot cascade included). **Import .txt** is available from the Systems view and File menu, including multiple files.
  - **Editor area with per-system tabs**: double-clicking a system opens it in the **Simple editor** when the model fits the periodic-task subset, otherwise in the **Visual editor** (single click only selects). Each system editor has flat pages **Visual editor | Simple editor | Text editor | Analysis**, avoiding deeply nested tabs; **Simple editor** is enabled only for models in the simple periodic-task subset.
  - **Menu bar** (File, Analysis, View, Help) plus a **status bar** with the active system, save state, run progress, storage usage, Log shortcut and clickable error/warning counters next to Log (all status-bar items share the same font and vertical alignment). Clicking Log or the error/warning counters switches/expands the bottom dock to that tab, and clicking the already-active open tab collapses the dock. The **Systems** sidebar has a chevron button to collapse it and a matching chevron rail/tab to reopen it. There is no secondary toolbar: actions live in the menus, sidebar, Analysis page, and editor. The `MAST 1.7.0.1 · WebAssembly` chip opens an engine info popup with MAST attribution and license details. The header ends with a two-state Light/Dark theme toggle (system preference by default) and a GitHub repository icon.
  - **Bottom dock** with persistent tabs:
    - **Problems**: one centralized derived list of all validation errors/warnings and latest parser/MAST/runtime/storage diagnostics (severity, source, system, location, message, filters, click-to-navigate). No scattered warning/error blocks in editors or results; “not schedulable” is a result verdict, not a Problem entry.
    - **Log**: clearable workbench event/notification history.
    - **History**: immutable snapshots filtered by the active system (or all systems), with View modal, Restore as copy, Run again, pin, and delete. Snapshots are created per analysis run (failed/timeouts included; cancellations excluded), per manual **Snapshot**, and before the first visual edit of a system whose saved model is text-only. Validation does not create snapshots.
  - **Preferences** dialog for global defaults (theme, default analysis tool/timeout/options for newly created systems); each system stores its own analysis configuration.
- **System creation and import**: **New system** creates an empty system (empty Visual editor, Simple editor and Text editor pages); **Import .txt** adds an existing MAST model. Name is an editable label and identity is a stable UUID. Optional per-system analysis configuration and metadata autosave with revision conflict detection (Save as new system); model edits stay unsaved until **Save**.
- **Unified Visual + Text editing (no visual/text system kinds)**: each system has both a **Visual editor** and a **Text editor** page editing the same model (plus the conditional **Simple editor** projection below). A new system starts empty. The editors share the same toolbar directly below the **Visual editor | Simple editor | Text editor | Analysis** selector, with **Save**, **Discard unsaved changes**, the unsaved-changes label, and **Copy MAST** / **Download .txt** at the right; Save/Discard are active only while the system has unsaved changes. Adding, editing, or dragging anything in the graphical **Visual** page automatically regenerates the MAST text for the system and marks it as edited. **Save** on Visual persists the visual model and regenerated text; **Save** on Text validates the syntax with the real WASM MAST parser, updates the system, and makes the change visible in Visual. **Discard unsaved changes** resets the system to the last saved record (or the initial state if it has never been saved) in both editors. Invalid text syntax shows an error banner in the Text page and an entry in Problems, and leaves the saved system unchanged. Text containing constructs the graphical editor cannot represent stays editable in Text and appears read-only on Visual with a notice; saved text that cannot be parsed by the visualizer falls back to the structure summary.
- **Simple editor for independent periodic tasks (eligible systems only)**: a derived projection of the same `VisualModel`/MAST text, not a separate storage format. A **Scheduling policy** selector left of a separator and **New Task** switches the hidden scheduler between **Fixed Priority** and **Earliest Deadline First (EDF)** and converts every task server consistently. Under **Fixed Priority** tasks expose an editable **Fixed priority** field (and a `Priority` line on each task card) plus an **RM priorities** button that auto-assigns rate-monotonic priorities (shorter period = higher priority). Under **EDF** tasks expose an editable **Scheduling deadline** field (and a `Sched. deadline` card line) plus an **Assign task deadlines** button that copies each task deadline into its EDF scheduling deadline. The page shows compact periodic-task rectangles with readable metric lines (`WCET`, `Period`, `Deadline`, and the policy-specific `Priority` or `Sched. deadline`); selecting one opens task name, `WCET (C)`, `Period (T)`, `Deadline (D)`, the policy-specific scheduling field and an optional checklist of shared resources used. Shared resources can be added, renamed and deleted in the same view; right-clicking empty canvas offers **New task** / **New shared resource**, right-clicking a shared-resource chip opens a context menu with rename/new/delete (or a task rectangle offers rename/delete), and the properties delete button is a clearly visible 30px button with a 21px trash glyph and danger-on-hover styling. It is enabled only when the model is exactly one processor + one scheduler with regular transactions having one Periodic event, one `Hard_Global_Deadline`, one Activity/System_Timed_Activity handler and one Simple operation per task, with `Immediate_Ceiling_Resource` shared resources; otherwise the tab is disabled with the failing restriction reasons in its tooltip. New/empty systems are eligible and materialise the hidden canonical processor/scheduler on the first addition. Complex models use **Visual editor** / **Text editor** as before.
- **Graphical visual editor in the Visual page**, modelled on MAST's GTK `GMastEditor`: a notebook with **Resources** (processing resources and primary schedulers), **Servers** (scheduling servers), **Shared** resources, **Operations**, and **Transactions** canvases. Objects are draggable nodes with connector arrows (processor → scheduler → server, composite operation → members); selecting or right-clicking a node opens a **Properties** inspector with the corresponding fields. Right-clicking an empty area of the canvas opens a context menu with the same **New …** actions as the toolbar above that page (New Processor/New Primary Scheduler, New Scheduling Server, New Shared Resource, New Simple/Composite Operation, New Transaction). Supported objects include multiple `Regular_Processor` resources and legacy `Fixed_Priority_Processor` objects (with an implicit scheduler node), `Primary_Scheduler` with Fixed Priority or EDF, scheduling servers with Fixed Priority / Non-preemptible FP / EDF / Interrupt FP / Polling / Sporadic Server policies (plus optional EDF deadline and SRP synchronization parameters) and per-server **Fixed / Let MAST assign** (`Preassigned => YES/NO`), Priority Inheritance / Immediate Ceiling / SRP shared resources, Simple / Composite / Enclosing operations (worst/avg/best execution times, shared-resource lists, composite members; Enclosing operations render as containers holding their member operation boxes), and Regular transactions with Periodic/Sporadic/Unbounded/Bursty external events, internal events with optional Hard/Soft Global/Local timing requirements/deadlines, and all MAST event handler types: **Activity**, **System_Timed_Activity**, **Concentrator**, **Barrier**, **Delivery_Server**, **Query_Server**, **Multicast**, **Rate_Divisor**, **Delay**, and **Offset** (with their lists of input/output events, policies, rate factor, delay intervals, and referenced event). On the **Transactions** canvas each transaction is drawn as a chain of **activity boxes** (one per handler, showing operation and server) connected by **boxless clickable event arrows** for external, intermediate internal, and final internal events; clicking an event arrow selects it and opens its data in the Properties inspector, while clicking an activity box selects that handler for editing. A handler that accepts multiple input events (Concentrator/Barrier) or produces multiple output events (Multicast/Delivery_Server/Query_Server) is drawn once in the transaction canvas: its box spans the branch rows, incoming arrows join on its left, and every selected output event gets its own clickable arrow stacked at the right edge of the same box. Activity boxes, event arrows, and transaction cards have a right-click context menu with typical actions (delete, add event handler/internal or external event after the selected element); event arrows only allow adding a handler after them, since adding another event directly after an event would create a dangling event. The Properties sidebar **Add after selected** actions mirror the right-click menu for the selected element (handlers offer adding a handler or internal event after; event arrows only offer adding a handler; external events are added from the transaction), and newly created transactions start empty. Toolbar actions add objects, **RM priorities** assigns rate-monotonic priorities, switching a scheduler to EDF converts its fixed-priority servers, invalid fields/references are reported in Problems, and the generated MAST text is shown on the Text page and can be copied or downloaded from its toolbar. The reverse parser uses the same object support so every bundled example opens with an editable graphical diagram (read-only when unsupported constructs are present).
- **Text editor**: CodeMirror 6 with MAST syntax highlighting, editable for every system, **Save** (validates MAST syntax and syncs the Visual page) plus **Discard unsaved changes** next to it, unsaved-changes indicator, inline validation error banner, jump-to-line from parser Problems, drag & drop/import, and **Copy MAST** / **Download .txt** actions at the far right of the toolbar. The Visual page has no generated-text footer bar; the generated model is always available on the Text page.
- **MAST engine in WebAssembly** running in a Web Worker with `@bjorn3/browser_wasi_shim` and an in-memory virtual filesystem. All `mast_analysis` tools are available: `parse`, `default`, `classic_rm`, `non_preemptive_rm`, `non_preemptive_regions`, `varying_priorities`, `edf_monoprocessor`, `edf_within_priorities`, `holistic`, `offset_based`, `offset_based_slanted`, `offset_based_approx_w_pr`, `offset_based_approx`, and `offset_based_brute_force`.
- **Analysis page (inside each system editor)**: the top **Analysis** tab shares the same page-tabs styling as the editors with only its label text in green, separated from the editors by a thin vertical divider, and its primary **Run analysis** button is green with **Validate** to its left. Analysis tool and Assignment technique selects are shown side by side; the Assignment technique combo is always visible (disabled when Assign parameters is off), with the compact Assign parameters checkbox above it. Compact `?` hover/focus tooltips provide technical MAST-oriented explanations for **Analysis tool**, **Assign parameters**, **Slack and utilization**, and **Ceilings**. Every attribute and grouped option in the Visual editor Properties sidebar also has the same compact `?` help with practitioner-level technical information (MAST field names, semantics, timing/blocking effects).
  - Top: persistent analysis configuration (tool with descriptions/restriction hints/likely incompatibility hints, Assignment toggle + technique selector with PD = Proportional Deadline, NPD = Normalized Proportional Deadline, UD = Ultimate Deadline, ED = Effective Deadline, Slack, Ceilings locked with assignment, Advanced verbose/timeout/CLI preview), plus Validate, Run analysis, and Cancel/Stop. Configuration can be collapsed to give room to results.
  - Bottom: results tied to the system with a **Visual | Text** switch. Visual results include **Overview** (verdict first, metrics, utilization for every processor and `NOT-SCHEDULABLE` tables), **Transactions & Tasks** (per-transaction timing cards, joined task rows via model Event_Handlers → operations/servers with explicit Not resolved rows and response/deadline bars), and **Assignment** (assigned parameters, before → after diff highlighting, No parameters changed state, Create system from assigned model, assigned model download). Text results show raw stdout/stderr, parser diagnostics, `mast_parser.lis`/files, and copy/download actions.
  - Results are tied to the system UUID and content+config hash; changing the model/config keeps them visible with a compact **Results from an earlier version** marker and Run again.
- **Storage v2**: IndexedDB stores `systems` (system records with kind, content/visual model, per-system analysis configuration, arbitrary label, origin metadata), `snapshots`, and `validations` with UUID identifiers; v1 `runs`/`models` and legacy Spanish enum values migrate automatically. Visible banners handle blocked/versionchange upgrades, quota errors, and multi-tab edit conflicts. Global preferences and per-system drafts live in localStorage, separate from snapshot data.
- **Offline support and PWA**: service worker generated at build time that precaches the application, the `.wasm`, and examples, with a version hash computed from file **contents**; works offline after the first load. No telemetry or third-party requests.
- **Responsive and accessible design** with a Light/Dark theme toggle that follows the system preference by default: mobile drawer Systems view, scrollable editor pages, keyboard-accessible tabs with arrow navigation, accessible menus/context actions, and non-color status labels.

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

### 1. Work with systems

- The **Systems** view on the left lists all systems uniformly (pre-existing built-in examples, your systems, and imported `.txt` files). Single-click selects; **double-click** (or Enter) opens the system editor; right-click or `⋮` offers Open, Analyze, Rename, Duplicate, Download `.txt`, and Delete (with Undo). F2 renames the selected system.
- Create systems with **New system** or **Import `.txt`** from the Systems sidebar or File menu. Multiple `.txt` files can be imported; a system that is invalid MAST is still imported and can be validated to see its parser errors in Problems.
- Double-clicking any system opens it in **Simple editor** when it is eligible (for example `single_processor_example`, `edf_example`, or a new empty system when reopened), otherwise in **Visual editor**; a newly created empty system initially opens on the **Visual editor** page and imported text systems follow the same eligible→Simple / otherwise→Visual default. Use the system page tabs **Visual editor | Simple editor | Text editor | Analysis** to switch. **Simple editor** is enabled only for eligible uniprocessor independent-periodic-task models. Global defaults for new systems are in **Preferences** (settings button or File → Preferences).

### 2. Edit models

- **Visual editor page**: GMastEditor-style notebook (Resources, Servers, Shared, Operations, Transactions) with draggable nodes, connector arrows, toolbar creation actions, and a Properties inspector. Editing or dragging updates the system and regenerates the MAST text automatically (the previous saved text is snapshotted when a text-only system is first edited visually). Text with unsupported constructs is shown read-only with a notice; text that cannot be parsed shows a structure summary fallback.
- **Simple editor page**: task rectangles with `C`, `T`, `D`; New Task and New Shared Resource actions; Properties inspector for the selected task or resource. Edits update the same system model and regenerate MAST text; Save/Discard use the same unsaved-change baseline. Ineligible systems show the tab disabled with restriction reasons.
- **Text editor page**: CodeMirror editor for every system. After editing, click **Save** to validate syntax with MAST and update the system/Visual page; invalid syntax is reported inline and in Problems. Parser Problems jump to the reported line.

### 3. Configure and analyze

- Open **Analysis** in the system editor (configuration is in the **Analysis** page; Run/Validate/Stop and snapshot actions are also in the menus). Configuration belongs to the system; changing it does not overwrite global preferences.
- Analysis tools and restrictions are shown in the selector/hint; MAST remains authoritative. Assignment (`-p`) implies ceilings (`-c` is locked on). Advanced contains verbose (`-v`), maximum time (10 s–2 min), and the live CLI preview.
- **Validate** runs `parse` only and does not create a snapshot; **Run analysis** creates one snapshot per analysis (failed runs and timeouts included; cancellations are not snapshotted). Stop terminates the worker.

### 4. Read results and Problems

- Results appear below the configuration with **Visual | Text**. Overview shows the verdict, metrics, every processor's utilization, and `NOT-SCHEDULABLE` tables. Transactions & Tasks joins MAST output events through the model structure to operations/servers, marks unresolved rows, and draws response/deadline bars. Assignment shows before → after diffs, No parameters changed, downloads, and **Create system from assigned model**. Text shows raw output/diagnostics/files.
- All warnings and errors for the **active/open system** are collected in the bottom **Problems** view (filters All/Errors/Warnings, source/system/location/message, click to navigate to the visual page, parser line, or analysis results). The status bar shows clickable error/warning counts. **Log** records events such as imports, runs, conversions, and snapshots; **History** lists snapshots for the active system (or all systems).

### 5. History, backup, preferences

- History snapshots are immutable; **View** opens their results/model, **Restore as copy** creates a new system without touching global preferences, **Run again** creates a copy and runs the stored configuration, and snapshots can be pinned/deleted. Toolbar **Snapshot** saves a manual model snapshot; the first visual edit of a text-only system saves a pre-conversion snapshot.
- **File → Export workspace JSON / Import workspace JSON** backs up and restores all systems and snapshots; legacy v1 exports are accepted and migrated. Deleting a system removes its snapshots and can be undone immediately from the toast. **File → Reset** replaces all local systems, snapshots, and validations with the initial built-in systems (preferences are kept).
- Local data lives in this browser's IndexedDB; clearing site data deletes it. Blocked upgrades and quota errors are shown as visible banners, not silent fallbacks.

### 6. Offline use

After the first load with network access, the service worker precaches the HTML, JS/CSS, the `.wasm`, examples, and icons. From then on the application works offline (including analysis). The header indicator shows "Offline" when the browser loses network connectivity.

## Architecture

```
Browser (GitHub Pages, /MAST-web/)
├─ React + TypeScript + CodeMirror (web/src)
│   ├─ Eclipse-style workbench: menu/toolbar, Systems view, editor tabs
│   ├─ System editor pages: Visual editor, Simple editor, Text editor, Analysis
│   ├─ Analysis config top + results (Visual | Text) below
│   ├─ Bottom dock: Problems / Log / History snapshots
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
- **Unit tests (Vitest)**: 67 tests across 7 files covering visual model generation/per-task preassignment, simple periodic-task projection/eligibility/edit/policy-conversion/RM-priority/EDF-deadline operations, extended server policies/operations and real-WASM round trips of the reverse parser for all 10 examples, tool/option catalog and parsing, MAST output parser, assignment parameter diff and no-change detection, model structure join, storage v2 migration/UUIDs/hashes/drafts/restore semantics, and quota error detection.
- **E2E (Playwright + Chromium)**: 29 tests covering explorer and row actions, examples, `classic_rm` and `default`, result tabs, downloads, restrictions, syntax errors with jump-to-line, `NOT-SCHEDULABLE` tables, graphical viewing of all bundled examples and read-only unsupported/malformed fallbacks, unified Visual/Text editing (new empty system, automatic text generation on visual edits, Save validating text and syncing Visual, invalid syntax error banner/Problems), all mast_analysis tools exposed in the tool selector, Analysis page keeping configuration visible, matching tool/technique hints, transaction labels/deadlines, clickable result elements opening Visual selections and remembered Visual notebook pages, engine info popup replacing the footer, two-mode Light/Dark theme with GitHub link, Servers scheduler/processor card selection and host processor info, all 10 MAST event handler types editable/serialized, Enclosing operation containers, transaction activity-chain rendering with clickable event arrows, single-box multi-output/multi-input branching, and context menus (add after, delete, insert-after-selected), empty-canvas right-click New actions per notebook page, page tabs named Visual editor / Simple editor / Text editor / Analysis with a diagram icon for Visual editor and separated green Analysis tab, green Run analysis with Validate to its left, Simple editor periodic task rectangles/inspector/shared resources/C-T-D edits/Scheduling policy selector + separator/Fixed-priority & EDF scheduling-deadline fields/RM & task-deadline auto-assign/empty-canvas and element context menus/Save-Discard and eligibility gating with hidden platform materialisation, simplified Systems text filter with single conditional clear X, compact technical `?` help tooltips in RunBar and Visual properties, footer storage/Log/error-warning order with toggle expand/collapse, shared top editor toolbar below Visual/Text/Analysis with Save/Discard unsaved changes restoring last-saved/initial state and Copy MAST/Download .txt, generated-text footer removed, Reset and Restore built-in examples behavior, Systems sidebar collapse/expand arrows, Systems naming, per-task preassignment, assignment before/after and no-change state, history snapshots (restore copy, prefs isolation, pin, compare, delete, export/import, rerun), stale results, IndexedDB v1 → v2 migration, blocked upgrade banner, cancellation, offline service worker, and mobile layout without overflow.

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
  src/                   Workbench shell, Systems view, editors, Analysis page, Problems/Log/History dock, worker, parser, storage, styles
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
  prepare-examples.mjs   Copies 10 examples + metadata index to web/public/examples (seeded as built-in systems)
third_party/mast/        MAST submodule at the pinned commit
tests/parity/            Node/WASI runner, golden tests, and cases
docs/                    architecture.md, build.md, limitations.md, STATUS.md
.github/workflows/ci.yml
LICENSE NOTICE README.md
```

## Main limitations

- Only **text** `.txt` format (MAST's XML conversion requires spawning an external process, which does not work in WASM).
- Priority and scheduling parameter assignment is available through `-p` and `-t` with ceilings implied by assignment; the optional assignment-parameters file (`-a`) is not exposed. Other tools in the binary are not validated in the UI.
- The graphical visual editor and reverse parser cover the object model represented by the 10 bundled examples (processors/primary schedulers, legacy fixed-priority processors, scheduling servers with Fixed/Non-preemptible/EDF/Interrupt/Polling/Sporadic policies, shared resources, Simple/Composite/Enclosing operations, and Regular transactions with Activity/System_Timed_Activity handlers). Secondary schedulers, networks/drivers/system timers, message-transmission operations, other external event types, and composite/Max_Output_Jitter timing requirements remain text-only; systems using them are shown read-only on the Visual page with an explicit notice. Use the Text page for those models (Save still validates and stores the text).
- The results parser targets MAST 1.7.0.1 output; if it does not recognize a block, the raw output is kept as a fallback. Per-task joins use the parsed model structure and the assigned model when present; unresolved rows are shown explicitly as **Not resolved**.
- Snapshot tasks are immutable per browser profile; there is no cloud sync. Pinned snapshots are kept first when enforcing the 100-snapshot/100-system limits.
- CI E2E tests run on Chromium; offline mode requires an initial network load and a secure context (HTTPS or localhost).

See [docs/limitations.md](docs/limitations.md) for full details.

## License and attribution

MAST-web is distributed under **GPL-3.0-or-later**. It includes and runs compiled code derived from MAST (Universidad de Cantabria), also under the GPL. Attribution details, the exact commit, the WebAssembly adaptations, and third-party licenses are in [`NOTICE`](NOTICE). MAST source code and the scripts to reproduce the binary are in this repository and at <https://github.com/istr-uc/MAST>.
