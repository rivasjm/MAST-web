# Known limitations and MVP scope

This document explicitly records what MAST-web covers and what it leaves out, to avoid incorrect expectations.

## Input format

- **MAST text only (`.txt`)**. MAST XML input requires launching the external `mast_xml_convert` program via a *spawn*, which is not available in the browser WASI environment. The application shows a clear error if the content is not valid MAST text.
- The text editor accepts complete MAST models (any construct understood by the MAST 1.7.0.1 parser). The practical size limit for opening files from the UI is 5 MB.
- The input file name seen by MAST is always `model.txt` (inside the virtual filesystem); the `Parsing input file: model.txt` line in the output reflects that name.

## Analysis tools

These tools are exposed and validated: `parse`, `default`, `classic_rm`, `non_preemptive_rm`, `edf_monoprocessor`, `offset_based_approx`, and `holistic`.

- Priority and scheduling parameter assignment is exposed through `-p`: automatic selection or explicit `-t` techniques (`monoprocessor`, `hospa`, `pd`, `npd`, `ud`, `ed`, `eqs`, `eqf`, `annealing`). When `-p` runs, the assigned model is captured from the virtual filesystem and shown/downloadable in the results panel.
- The binary retains other CLI tools from MAST (`offset_based`, `offset_based_slanted`, `offset_based_approx_w_pr`, `offset_based_brute_force`, `varying_priorities`, `non_preemptive_regions`, `edf_within_priorities`), but they are **not exposed or covered by the golden tests** in this MVP.
- Tool-specific restrictions are shown exactly as returned by MAST (for example `Fixed_Priority_Only`, `EDF_Only`, `Simple_Transactions_Only`). The app does not try to "fix" the model automatically to satisfy them.
- Command-line options exposed in the UI: `-v`, `-c`, `-s`, `-p`, and `-t` (assignment technique). `-d assigned_model.txt` is added internally when assignment runs to capture the assigned model. Options `-l`/`-local`, `-a` (assignment parameters file), `-os`, `-f`, `-gsd`, `-ds`, file output, etc. are not exposed.
- The maximum execution time is 10 s, 30 s, 60 s, or 2 min; when exceeded, the worker is terminated (there is no cooperative cancellation inside MAST). Manual cancellation also terminates the worker.

## Visual editor

The visual editor is not intended to cover the entire MAST grammar; it is a generator for simple single-processor models:

- A single `Regular_Processor` and a `Primary_Scheduler` with `Fixed_Priority` or `EDF` policy.
- Simple periodic tasks: each task generates a `regular` transaction with a periodic event, a `Simple` operation (`Worst_Case_Execution_Time = C`), a `Regular` `Scheduling_Server`, and an `Activity` `Event_Handler`.
- With `Fixed_Priority`, it uses `Fixed_Priority_Policy` with the given priority and `Preassigned => YES`; with `EDF`, it uses `EDF_Policy` with `Deadline = D` and `Preassigned => NO`. The generated model's priority limits are 1..1000.
- Shared resources, critical sections, nonzero offsets/phases, jitter, sporadic or aperiodic tasks, non-regular servers (sporadic, polling, etc.), composite operations, networks, multiple processors, and distributed systems are not modeled.
- Form validations: identifiers `[A-Za-z][A-Za-z0-9_]*`, uniqueness of names and derived identifiers (`<task>_server`, `<task>_op`, `e_<task>`, `o_<task>`), positive numbers, `D <= T`, and integer priority 1..1000. A warning is shown if `C > D` or if total utilization `Σ C/T` exceeds 100%.
- The generated model includes a comment header with the current `Model_Date` generation date. There is no reverse import from an arbitrary `.txt` into the visual form: opening a model uses the text editor.

## WebAssembly engine and runtime

- The `.wasm` is compiled for `wasm32-wasip1` with the `rts-wasm-wasi-eh` runtime (native WebAssembly exceptions) and a 16 MiB stack. It requires a modern browser with WebAssembly and WASM exception support; CI E2E tests run only on **Chromium**. Firefox and WebKit are not validated in CI (although they should work in recent versions).
- The binary is ~7.8 MB uncompressed; the service worker precaches it. The first cold load must download it.
- All processing happens on a single thread (WASM); the UI does not block because it runs in a Web Worker, but there is no parallelism inside MAST.
- The only source modification relative to the native code is the removal of timed `select ... then abort` blocks (replaced by direct calls; the Web Worker enforces timeouts). The private WASI runtime adds the missing GNAT `Ada.Numerics` units. All tested assignment techniques produce the same output as the native binary.
- The MAST parser writes `mast_parser.lis` to the virtual FS; the UI does not show it (syntax errors are shown with line/column and message).

## Results and parity

- Parity has been verified on 58 cases (8 models × 7 tools plus 2 assignment cases) against the native MAST 1.7.0.1 binary, normalizing only `Generation_Profile`, `Generation_Date`, and `Generation_Tool`. No parity claim is made for other models or tools not included in the matrix.
- The UI result parser recognizes MAST 1.7.0.1 output (`Real_Time_Situation`, `Transaction`, `Processing_Resource`, `Timing_Result`, `Slack`, `Utilization`, and simple extra fields). If MAST changes its format or unexpected blocks appear, the UI marks "Could not parse structured output" and leaves the raw output available.
- Values of `1.000E+100` (unbounded) are shown as `∞`; "worst response time" calculations treat them as unbounded.
- No charts are drawn (Gantt charts, response-time curves, etc.); visualization is table- and card-based.
- Displayed results correspond to the selected tool and options; changing the model in the editor does not invalidate already displayed results (the panel shows the model and tool of the run).

## Storage and offline

- History (maximum 100 runs) and saved models live in the browser's IndexedDB; preferences and draft live in localStorage. If the browser blocks IndexedDB, localStorage is used as a fallback with less capacity.
- There is no synchronization between tabs or devices. Clearing site data deletes local history; export the JSON to keep it.
- Models are saved automatically on validate/run and when pressing Save, with an identifier derived from the name: two models with the same name overwrite each other. The draft auto-saves with a 400 ms debounce.
- Offline mode works **after the first complete load with network** and in a secure context (HTTPS or localhost), because the service worker must install and precache all artifacts (including the `.wasm`). In private browsing or with blocked storage the service worker may not persist.
- When a new version is published, the cache uses a hash of build files; an open tab may keep using the previous version until reloaded/closed.
- The PWA is basically installable (manifest and icons), without additional native features.

## Accessibility and design

- The interface uses semantic HTML, visible labels, `aria-label` on relevant controls, visible focus, and high contrast in light and dark themes. It has not been formally audited with a screen reader.
- The CodeMirror editor is editable content with an ARIA label; the rest of the forms use native controls.
- `prefers-reduced-motion` is respected for animations.

## License

- MAST-web is GPL-3.0-or-later. The generated binary is compiled code derived from MAST (GPL) and is distributed together with the source code and build scripts in this repository; see `NOTICE`.
- npm dependencies have their own licenses (MIT/Apache-2.0); they are not modified.
