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

The visual editor is not intended to cover the entire MAST grammar; it is a generator for simple single-processor models:

- A single `Regular_Processor` and a `Primary_Scheduler` with `Fixed_Priority` or `EDF` policy.
- Simple periodic tasks: each task generates a `regular` transaction with a periodic event, a `Simple` operation (`Worst_Case_Execution_Time = C`), a `Regular` `Scheduling_Server`, and an `Activity` `Event_Handler`.
- With `Fixed_Priority`, it uses `Fixed_Priority_Policy` with the given priority and a per-task **Fixed / Let MAST assign** control generating `Preassigned => YES` or `NO`; a warning is shown when every task is fixed. With `EDF`, it uses `EDF_Policy` with `Deadline = D` and `Preassigned => NO`. The generated model's priority limits are 1..1000.
- Visual/Text ownership is explicit: Visual systems show a read-only Text preview with **Convert to text**; the conversion can be reverted until accepted, then visual state is discarded. Text systems show only a read-only structure summary on the Visual tab; there is no reverse parsing from arbitrary `.txt` to the visual form.
- Shared resources, critical sections, nonzero offsets/phases, jitter, sporadic or aperiodic tasks, non-regular servers (sporadic, polling, etc.), composite operations, networks, multiple processors, and distributed systems are not modeled.
- Form validations: identifiers `[A-Za-z][A-Za-z0-9_]*`, uniqueness of names and derived identifiers (`<task>_server`, `<task>_op`, `e_<task>`, `o_<task>`), positive numbers, `D <= T`, and integer priority 1..1000. A warning is shown if `C > D` or if total utilization `Σ C/T` exceeds 100%.
- The generated model includes a comment header with the current `Model_Date` generation date. There is no reverse import from an arbitrary `.txt` into the visual form: opening a model uses the text editor.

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

- **IndexedDB `mast-web` version 2** stores UUID-based `systems`, immutable run `snapshots`, and the latest validation status per system (`validations`). Limits: 100 systems and 100 snapshots (oldest unpinned snapshots are pruned first; pinned snapshots are kept ahead of unpinned ones). Legacy v1 `runs`/`models` data and Spanish enum values (`texto`, `ejemplo`, `historial`) migrate automatically; v1 history JSON exports are also accepted on import and migrated.
- Global preferences and per-system drafts live in localStorage (`mast-web.prefs`, `mast-web.draft` v2). Restoring a snapshot as a copy loads system + config + results without overwriting the saved system or global preferences.
- IndexedDB failures do **not** silently fall back to localStorage: unavailable storage, blocked upgrades ("close other tabs"), cross-tab version changes, full quotas, and revision conflicts (with **Save as copy**) are shown visibly.
- One snapshot is saved per `Run analysis`, including failed runs and timeouts; validation runs update only latest validation status and cancellations are not snapshotted. Parsed results are not stored in snapshots: raw output is preserved and re-parsed when a snapshot is opened, so parser improvements apply to old snapshots.
- There is no synchronization between tabs or devices beyond local revision conflict detection. Clearing site data deletes local history; export the JSON to keep it. Storage usage is estimated in History when the browser exposes `navigator.storage.estimate()`.
- Offline mode works **after the first complete load with network** and in a secure context (HTTPS or localhost), because the service worker must install and precache all artifacts (including the `.wasm`). In private browsing or with blocked storage the service worker may not persist.
- When a new version is published, the service worker cache uses a hash of build file **contents**, so same-size edits deploy correctly; an open tab may keep using the previous version until reloaded/closed.
- The PWA is basically installable (manifest and icons), without additional native features.

## Accessibility and design

- The interface uses semantic HTML, visible labels, `aria-label` on relevant controls, visible focus, and high contrast in light and dark themes. It has not been formally audited with a screen reader.
- Tabs use `tablist`/`tab`/`tabpanel` roles with arrow/Home/End keyboard navigation and roving tabindex. Explorer rows use grouped lists rather than an ARIA tree. Status badges include text as well as color.
- The CodeMirror editor is editable content with an ARIA label (read-only when previewing a visual system); Tab moves focus out of the editor and this is documented in the editor hint. The rest of the forms use native controls. Mobile tables are rendered as stacked cards with data labels.
- `prefers-reduced-motion` is respected for animations.

## License

- MAST-web is GPL-3.0-or-later. The generated binary is compiled code derived from MAST (GPL) and is distributed together with the source code and build scripts in this repository; see `NOTICE`.
- npm dependencies have their own licenses (MIT/Apache-2.0); they are not modified.
