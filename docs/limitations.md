# Known limitations and MVP scope

This document explicitly records what MAST-web covers and what it leaves out, to avoid incorrect expectations.

## Input format

- **MAST text only (`.txt`)**. MAST XML input requires launching the external `mast_xml_convert` program via a *spawn*, which is not available in the browser WASI environment. The application shows a clear error if the content is not valid MAST text.
- The text editor accepts complete MAST models (any construct understood by the MAST 1.7.0.1 parser). The practical size limit for opening files from the UI is 5 MB.
- The input file name seen by MAST is always `model.txt` (inside the virtual filesystem); the `Parsing input file: model.txt` line in the output reflects that name.

## Analysis tools

These tools are exposed and validated: `parse`, `default`, `classic_rm`, `non_preemptive_rm`, `edf_monoprocessor`, `offset_based_approx`, and `holistic`.

- Priority and scheduling parameter assignment is exposed through `-p`: automatic selection or explicit `-t` techniques (`monoprocessor`, `hospa`, `pd` Proportional Deadline, `npd` Normalized Proportional Deadline, `ud` Ultimate Deadline, `ed` Effective Deadline, `eqs`, `eqf`, `annealing`). Assignment implies ceilings: the UI locks Ceilings on and includes `-c` when `-p` is enabled. When `-p` runs, the assigned model is captured from the virtual filesystem, compared before → after with the original model, shown/downloadable in the Assignment tab, and can be saved as a new system. If the parameters are identical, the UI shows **No parameters changed**.
- The binary retains other CLI tools from MAST (`offset_based`, `offset_based_slanted`, `offset_based_approx_w_pr`, `offset_based_brute_force`, `varying_priorities`, `non_preemptive_regions`, `edf_within_priorities`), but they are **not exposed or covered by the golden tests** in this MVP.
- Tool-specific restrictions are shown exactly as returned by MAST (for example `Fixed_Priority_Only`, `EDF_Only`, `Simple_Transactions_Only`). The app does not try to "fix" the model automatically to satisfy them.
- Command-line options exposed in the UI: `-v`, `-c`, `-s`, `-p`, and `-t` (assignment technique), plus the Advanced timeout and CLI preview. `-d assigned_model.txt` is added internally when assignment runs to capture the assigned model. Options `-l`/`-local`, `-a` (assignment parameters file), `-os`, `-f`, `-gsd`, `-ds`, file output, etc. are not exposed. `parse -d <file>` was verified in WASM to write a normalized model description; per-task joins use the parsed model structure and the assigned model when present instead of adding an extra analysis run.
- The maximum execution time is 10 s, 30 s, 60 s, or 2 min; when exceeded, the worker is terminated (there is no cooperative cancellation inside MAST). Manual cancellation also terminates the worker.

## Visual editor

The Visual tab contains a graphical editor modelled on MAST's GTK `GMastEditor` (the GTK source under `third_party/mast/gmasteditor/` is the reference for object categories, dialogs, and terminology). Its notebook pages are canvases with draggable object nodes and a Properties inspector:

- **Resources:** multiple `Regular_Processor` resources and `Primary_Scheduler` objects (Fixed Priority or EDF) hosted by a processor.
- **Servers:** regular scheduling servers attached to schedulers, with Fixed Priority, Non-preemptible FP, or EDF policies, priority/deadline, and per-server **Fixed / Let MAST assign** (`Preassigned => YES/NO`). **RM priorities** orders fixed-priority servers by the activation period of the transaction using them.
- **Shared:** `Immediate_Ceiling_Resource`, `Priority_Inheritance_Resource`, and `SRP_Resource`.
- **Operations:** Simple operations with execution times and a shared-resources list; Composite operations referencing other operations (cycle-checked).
- **Transactions:** Regular transactions with Periodic, Sporadic, Unbounded, or Bursty external events; Internal events with Hard/Soft Global/Local deadlines and referenced events; Activity event handlers selecting input/output events, operation, and server. Transaction nodes render the external-event → handler → deadline flow.
- **Properties inspector:** selecting or right-clicking a node edits its fields; invalid identifiers, references, priority ranges, deadlines, and composite cycles are reported inline, along with the all-fixed-preassigned warning and utilization warning. Dragging arranges node positions (persisted in the visual model layout); double-click/Enter selects a node, and toolbar buttons create/delete objects.
- **Generated model:** the footer actions validate with `parse`, convert to a text-owned system, copy/download `.txt`, and expose a collapsible generated MAST preview. Switching a scheduler to EDF converts its fixed-priority servers to EDF with deadlines derived from the transactions.
- **Legacy drafts:** previous single-processor task-list visual drafts are normalized into the object model on load.
- **Not covered by the visual editor:** secondary schedulers, Packet_Based_Network resources, drivers, system timers, non-regular server types (polling/sporadic servers), multi-input/multi-output event handlers, routing/composite timing requirements beyond simple deadlines, and reverse parsing of arbitrary `.txt` models into the graphical objects. Models using those features must be edited in the Text tab.

## WebAssembly engine and runtime

- The `.wasm` is compiled for `wasm32-wasip1` with the `rts-wasm-wasi-eh` runtime (native WebAssembly exceptions) and a 16 MiB stack. It requires a modern browser with WebAssembly and WASM exception support; CI E2E tests run only on **Chromium**. Firefox and WebKit are not validated in CI (although they should work in recent versions).
- The binary is ~7.8 MB uncompressed; the service worker precaches it. The first cold load must download it.
- All processing happens on a single thread (WASM); the UI does not block because it runs in a Web Worker, but there is no parallelism inside MAST.
- The only source modification relative to the native code is the removal of timed `select ... then abort` blocks (replaced by direct calls; the Web Worker enforces timeouts). The private WASI runtime adds the missing GNAT `Ada.Numerics` units. All tested assignment techniques produce the same output as the native binary.
- The MAST parser writes `mast_parser.lis` to the virtual FS; it is exposed in the Raw tab (syntax errors are also shown with line/column and jump-to-line for text models).

## Results and parity

- Parity has been verified on 58 cases (8 models × 7 tools plus 2 assignment cases) against the native MAST 1.7.0.1 binary, normalizing only `Generation_Profile`, `Generation_Date`, and `Generation_Tool`. No parity claim is made for other models or tools not included in the matrix.
- The UI result parser recognizes MAST 1.7.0.1 output (`Real_Time_Situation`, `Transaction`, `Processing_Resource`, `Timing_Result`, `Slack`, `Utilization`, and simple extra fields). If MAST changes its format or unexpected blocks appear, the UI marks "Could not parse structured output" and leaves the raw output available.
- Values of `1.000E+100` (unbounded) are shown as `∞`; "worst response time" calculations treat them as unbounded.
- No charts beyond optional response ÷ deadline bars are drawn (no Gantt charts or response-time curves); visualization is table- and card-based.
- Results are tied to the system UUID and a content/config hash; changing the model or run configuration keeps the previous results visible with **Results are from an earlier version** and a **Run again** button. Runs completing after switching systems are saved to the originating system's snapshot but are not displayed under the other system.
- Per-flow/task joins use the MAST model text; if an output event cannot be resolved through `Event_Handlers`, the row is explicitly labeled **Not resolved** instead of guessing. `NOT-SCHEDULABLE` output renders the same metrics and tables as `DONE`.

## Storage and offline

- **IndexedDB `mast-web` version 2** stores UUID-based cases (`systems`), immutable run snapshots (`snapshots`), and the latest validation status per case (`validations`). Limits: 100 cases and 100 snapshots (oldest unpinned snapshots are pruned first). Legacy v1 `runs`/`models` data, Spanish enum values (`texto`, `ejemplo`, `historial`), and legacy v1 workspace exports migrate automatically; an unsaved legacy draft is recovered as a normal case.
- **Unified cases:** built-in example models are seeded once as ordinary cases alongside user-created and imported `.txt` cases. There is no read-only/example distinction; editing, renaming, duplicating, deleting (with Undo), and downloading work identically. `Restore built-in examples` adds missing built-ins; a deleted built-in does not reappear automatically.
- **Analysis configuration is per case**; global preferences (theme, default tool/timeout/options for new cases) are edited in Preferences and are never overwritten by analysis changes or snapshot restores.
- **Snapshots:** one analysis snapshot is saved per `Run analysis` (failed runs and timeouts included; cancellations excluded). Validation updates only latest validation status and creates no snapshot. Manual **Snapshot** saves a model/config snapshot; explicit Visual → Text conversion saves a pre-conversion snapshot. Parsed results are not stored: raw output is preserved and re-parsed when a snapshot is opened.
- **Problems and Log:** Problems is derived (not persisted) from visual validation of all visual cases, the latest validation/analysis output per case, and active storage issues; it has no Clear action. Log holds clearable workbench events and is in-memory for the session. “Not schedulable” is a result verdict, not a Problem.
- There is no synchronization between tabs or devices beyond local revision conflict detection. Clearing site data deletes local cases/history; export the workspace JSON to keep them. Storage usage is estimated when the browser exposes `navigator.storage.estimate()`.
- Offline mode works **after the first complete load with network** and in a secure context (HTTPS or localhost), because the service worker must install and precache all artifacts (including the `.wasm`). Built-in cases are seeded on the first load (persisted in IndexedDB), so they remain available offline afterwards. In private browsing or with blocked storage the service worker may not persist.
- When a new version is published, the service worker cache uses a hash of build file **contents**, so same-size edits deploy correctly; an open tab may keep using the previous version until reloaded/closed.
- The PWA is basically installable (manifest and icons), without additional native features.

## Accessibility and design

- The interface uses semantic HTML, visible labels, `aria-label` on relevant controls, visible focus, and high contrast in light and dark themes. It has not been formally audited with a screen reader.
- Tabs use `tablist`/`tab`/`tabpanel` roles with arrow/Home/End keyboard navigation and roving tabindex. The Cases view uses a list with context/menu actions rather than an ARIA tree; F2 renames and Enter opens. Modal dialogs use `role="dialog"`/`aria-modal` and close on Escape. Status badges include text as well as color.
- The CodeMirror editor is editable content with an ARIA label (read-only when previewing a visual case); Tab moves focus out of the editor and this is documented in the editor hint. The rest of the forms use native controls. Mobile tables are rendered as stacked cards with data labels where applicable and scrollable dock tables.
- `prefers-reduced-motion` is respected for animations.

## License

- MAST-web is GPL-3.0-or-later. The generated binary is compiled code derived from MAST (GPL) and is distributed together with the source code and build scripts in this repository; see `NOTICE`.
- npm dependencies have their own licenses (MIT/Apache-2.0); they are not modified.
