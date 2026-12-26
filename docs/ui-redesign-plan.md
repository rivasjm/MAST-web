# MAST-web UI redesign — implementation handoff

Status: agreed plan for the next implementation session
Repository: `rivasjm/MAST-web` (local workspace `/Users/juan/Developer/mast/MAST-web`)
Current baseline: `main` at `1e4893b` (WASM analysis + assignment working, English UI/docs, CI/deploy green)

This document is the source of truth for the UI/UX redesign. Read it together with
`README.md`, `docs/limitations.md`, `docs/architecture.md`, `docs/build.md`, and
`docs/STATUS.md` before changing code.

## 1. Product goal

Turn MAST-web from a functional demo into a clear, IDE-like web workbench:

1. Simple sidebar file-explorer selector with built-in MAST examples and
   user-created systems.
2. Easy creation of new systems; editor has two mutually exclusive tabs:
   visual and text.
3. Visual tool selector over the active system that abstracts CLI flags, covering
   both analysis and assignment.
4. Results visualizer with global overview, per-flow/transaction information,
   per-task information, and generated assignment information.
5. Clear buttons to download the system and the results.
6. History snapshots: each snapshot is one `Run analysis` execution over a
   specific system; a snapshot can restore system, results, and what was run.

Non-negotiable constraints:

- Static GitHub Pages deployment only: no backend, no remote API, no telemetry.
- Keep the real MAST Ada engine compiled to WASM (`mast_analysis.wasm`).
  Do not touch the `third_party/mast` submodule; build changes go through
  `scripts/`, `wasm/patches/`, and `wasm/runtime/`.
- Keep UI and documentation in English.
- Preserve offline/PWA behavior, GPL/NOTICE attribution, the 58-case WASM
  parity suite, and green GitHub Actions CI/Pages deployment.
- Keep changes accessible (keyboard, focus, non-color status indicators),
  responsive, and styled consistently with the current design system.

## 2. Decisions and preferences

### Examples vs. user systems

- Explorer has two roots: **My systems** (user-created/imported) and
  **Examples** (built-in).
- Built-in examples are read-only. Running an example does not copy it.
  Editing an example creates a working copy in My systems on the first edit,
  with a visible notice.
- Bundle a curated set of real MAST `.txt` models, not `examples/patterns/`
  or test fixtures. Existing 8 examples remain; add assignment-friendly
  examples `example_5_2_4_1` and `example_5_3_5_2` if metadata works.
  Generate lightweight metadata/tags (e.g. FP/EDF, single/multi processor,
  recommended tools) in `scripts/prepare-examples.mjs` so the explorer can
  filter/search.
- New system has three entry points: Visual template, Blank text model, Import
  `.txt`. Name is an editable label; IDs are stable UUIDs, never derived from
  names.

### Visual/text ownership

- Each system has exactly one owner/source of truth: `visual` or `text`.
- Visual system: Visual tab is the editable form; Text tab is a read-only
  preview with an explicit **Convert to text** action. Keep the last visual
  state so the conversion can be reverted until the user accepts it.
- Text system: Text tab is editable; Visual tab parses the text into a
  graphical diagram (see `mastToVisual.ts`). The first visual edit or drag
  converts the case to visual-owned after saving the original text as a
  pre-conversion snapshot; models with unsupported constructs show the parsed
  diagram read-only with a notice, and unparseable text falls back to the
  structure summary.
- Reverse parsing was added in the follow-up reverse-parsed visual view
  iteration; this plan originally deferred it.
- Keep visual form validation inline and show parse errors with line/column
  and jump-to-line where practical.

### Run configuration

- Keep one compact visible summary line plus an expandable details panel, e.g.
  `Analysis: Automatic · Assignment: Off · Slack: On · [Run analysis]`.
- **Analysis** selector uses human labels and short descriptions/restriction
  hints. Incompatible tools are marked "Likely incompatible: …" but not
  blocked; MAST remains the authority and its real message is shown.
- "Automatic" may choose tools not exposed in the UI (e.g.
  `offset_based_slanted`); explain this in help text.
- **Assignment** is a separate toggle + technique selector. Assignment implies
  ceilings: show the ceilings option checked and locked while assignment is on.
- Correct technique labels per MAST docs:
  - `pd`: Proportional Deadline
  - `npd`: Normalized Proportional Deadline
  - `ud`: Ultimate Deadline
  - `ed`: Effective Deadline
  - plus `monoprocessor`, `hospa`, `eqs`, `eqf`, `annealing`, `default`.
- Move verbose, timeout, and the equivalent CLI command preview into an
  **Advanced** section. Expose `-a` assignment parameter files later (deferred);
  visually present techniques and defaults now.
- **Validate model** stays a separate secondary action (parse only).
- Visual editor must offer a per-task **Fixed / Let MAST assign** control:
  currently the generator writes `Preassigned => YES` for every task, so MAST
  assignment does nothing on visual fixed-priority models. Warn when every task
  is fixed, and generate `Preassigned => NO` for tasks to be assigned.
- Assignment can fail or leave parameters unchanged while MAST still exits 0.
  Compare before/after parameters and show "No parameters changed" rather than
  implying success.

### Results

Use four result tabs, not five:

1. **Overview**
   - Big verdict first: Schedulable / Not schedulable / Error / Restriction not
     met / Parse error / Cancelled / Timed out.
   - Tool, assignment technique, options, model name, timestamp, duration.
   - Global cards: system slack, utilization **for every processor**, number of
     transactions, worst response time, warnings/errors.
   - Show tables/results for `NOT-SCHEDULABLE` too (fix current bug where
     `ResultsPanel` only renders metrics/tables for `DONE`).
2. **Flows & Tasks**
   - Per-transaction/flow cards/tables: slack, worst/best response, jitter,
     blocking, suspensions, events.
   - Tasks as expandable rows under their flow plus a flat sortable view:
     task/operation/server, C/T/D, assigned priority or deadline, response,
     slack, utilization.
   - Join MAST results (keyed by output event) through event → activity →
     operation/server using the parsed model and/or the model description
     dumped by MAST. Verify in WASM whether `parse -d <file>` writes a
     normalized model we can use. If a join cannot be resolved, show the event
     row as "not resolved"; never guess.
   - Optional response-time ÷ deadline bars (deadline from model).
3. **Assignment**
   - Assigned parameters table: server, policy, priority/deadline, preassigned.
   - Before → after comparison per server, highlight changes, and offer
     **Save as new system**.
   - Clear empty state when no assignment ran.
4. **Raw**
   - Raw stdout/stderr, parser diagnostics, optional `mast_parser.lis`
     exposure, copy-to-clipboard.
   - Keep raw output as fallback when structured parsing fails.

Results thumbnails, revision handling:

- When the system content or run config changes after a run, keep the old
  results visible with a clear "Results are from an earlier version" banner
  and a **Run again** button. Compare content/config hashes.
- Tie each run to its system UUID so switching systems mid-run never shows
  results under the wrong system.

### Downloads

- System header: **Download system (.txt)** for the active system's current
  text (including unsaved changes).
- Results: **Download results (.json)**, **Download raw output (.txt)**, and
  **Download assigned model (.txt)** when assignment exists.
- Keep history export/import as JSON; optional snapshot export later.

### History

- Replace the current split `runs` + saved models UI with:
  - **My systems** in the explorer (saved systems);
  - **History** as a top-level view with immutable run snapshots.
- One snapshot per `Run analysis` (including assignment runs). Validation runs
  do not create snapshots by default; keep only latest validation status per
  system.
- Snapshot payload:
  - schema/snapshot version, UUID, createdAt;
  - system ID (if available), name, exact content, visual state if any;
  - structured run config: analysis tool, assignment on/off, technique,
    ceilings, slacks, verbose, timeout;
  - engine/app version, raw stdout/stderr, exit code, duration, files
    (`assigned_model.txt`, etc.);
  - do not rely on storing parsed results permanently: re-parse raw output on
    open so future parser fixes improve old snapshots; still retain raw and
    files.
- Snapshot actions: **View** (changes nothing), **Restore as copy** (loads
  system + config + results into workspace without overwriting the saved
  system; warn on unsaved changes), **Run again**.
- Restoring a snapshot must not overwrite global user preferences.
- Allow deleting snapshots, pinning snapshots, showing storage usage/quota
  errors, and enforcing limits consistently on imported data.
- Later/phase 4 bonus: compare two snapshots/runs.

### Storage and state

- Migrate IndexedDB schema from v1 to v2 with backward compatibility:
  - old `runs`/`models` data and legacy Spanish enum values (`texto`,
    `ejemplo`, `historial`) must migrate cleanly;
  - system IDs become UUIDs; name is a separate editable label;
  - handle `versionchange`/blocked upgrades with a visible "Close other tabs"
    message; no silent localStorage fallback that looks like data loss;
  - show quota/storage errors.
- Separate global preferences (tool defaults, theme, timeout) from per-system
  draft/state and from snapshot data.
- Multiple-tab conflict protection: revision number on saved systems; offer
  Save as copy if stale.
- Service worker version hash should use file **contents**, not only names and
  sizes (see `web/vite.config.ts`), so same-size edits deploy correctly.
- Keep current localization/translation state; all new text in English.

## 3. Layout specification

Desktop (wide):

```
┌ Header: MAST-web | Workspace | History | online/offline | theme ┐
├ Sidebar 260px ──────┬ Main area ─────────────────────────────────┤
│ [+ New system]      │ System header: name, source badge, [.txt] │
│ [Import .txt]       ├────────────────────────────────────────────┤
│ MY SYSTEMS          │ [ Visual ] [ Text ]                       │
│  • active           │                                           │
│  • ...              │   active editor (form or CodeMirror)      │
│ EXAMPLES            │                                           │
│  (search/filter)    ├────────────────────────────────────────────┤
│  • e1               │ Run bar: summary line + details panel     │
│  • ...              │ [Validate] [Run analysis] [Cancel]        │
│                     ├────────────────────────────────────────────┤
│                     │ Results: [Overview][Flows & Tasks]        │
│                     │          [Assignment][Raw]                │
│                     │ + result export buttons                   │
└─────────────────────┴────────────────────────────────────────────┘
```

- Prefer top-level **Model | Results** tabs on narrow/laptop widths so neither
  editor nor tables are squeezed; optionally offer a resizable side-by-side or
  vertical split on wide screens.
- History is a separate top-level view with a two-pane layout: snapshot list
  (left) + selected snapshot detail/results (right).
- Mobile: explorer as drawer; Model / Configure / Results tabs with sticky Run
  button; jump to Results after a run; convert wide tables to stacked cards.
- Explorer rows show name, source/status badge, small metadata (policy,
  processors), row menu (rename, duplicate, delete with undo, download).
- System header has editable name, source badge (Example / My system / modified
  copy), validation/parse status, download button.
- Keyboard/accessibility: tabs use proper tab roles with arrow-key navigation
  and linked panels; splitter keyboard support; CodeMirror has documented way
  to escape Tab; status includes text as well as color; grouped list is safer
  than an ARIA tree.

## 4. Required code fixes from review

Do these before or as phase 0:

1. `ResultsPanel.tsx`: render metrics/tables for `NOT_SCHEDULABLE`, not only
   `DONE`; add tests with `np_example1_mast`/`np_table_16` and assignment
   results.
2. `mastModel.ts` and tests: support per-task preassigned flag; fixed-priority
   generator must write `Preassigned => NO` for tasks MAST should assign;
   warning when all fixed; update E2E/unit tests.
3. `tools.ts`: fix technique labels/summaries (PD/NPD/UD/ED); add option state
   tests for `buildToolOptions`/`optionsFromArgs`, including `-p`, `-t`, `-d`.
4. Assignment no-change detection: parse original vs assigned model parameter
   values (server → policy/priority/deadline) and surface "No parameters
   changed" in results; add unit tests for diff logic.
5. `storage.ts`: UUID system IDs, separate name, IDB v1→v2 migration, blocked
   upgrade handling, restore snapshot not touching preferences, quota errors.
6. `vite.config.ts`: content hash for service worker precache version.

## 5. Phases and acceptance criteria

### Phase 0 — correctness fixes

- Fix NOT-SCHEDULABLE result rendering.
- Fix technique names and assignment option parsing.
- Per-task preassigned control in visual editor.
- Assignment before/after diff and "no change" state.
- Unit tests + existing E2E updated and green.

### Phase 1 — storage v2 and state model

- UUID saved systems and run snapshots; migration from v1 including legacy
  enum values; blocked/versionchange handling; storage quota errors.
- Save draft per active system; global preferences separate.
- Content-hash service worker version.
- Stale-results detection based on content/config hash; run tied to system ID.
- Unit tests for migration, UUIDs, hashes, restore semantics.

### Phase 2 — layout, explorer, editor tabs, run bar

- New app shell: header with Workspace/History, sidebar explorer (My systems,
  Examples, search/filter, New/Import, row actions), system header with
  download, Visual/Text tabs with explicit conversion, compact run bar with
  details panel (Analysis, Assignment, Options, Advanced CLI preview),
  Validate/Run/Cancel buttons, results area/empty state.
- Read-only example behavior + copy-on-edit notice.
- Responsive drawer/tabs and keyboard-accessible tabs.

### Phase 3 — results visualizer and model/task parsing

- Four result tabs: Overview, Flows & Tasks, Assignment, Raw.
- Global verdict/metrics for all processors; tables for NOT-SCHEDULABLE.
- Model parser/join for per-task rows, deadlines, response/deadline bars;
  unresolved rows explicit; `parse -d` normalized model verification if useful.
- Assignment before/after table and Save as new system.
- Downloads: system `.txt`, results `.json`, raw `.txt`, assigned model `.txt`.
- Unit tests for parsing/join/diff; E2E for results tabs, assignment, downloads,
  unschedulable results.

### Phase 4 — History snapshots, comparison, polish, docs

- History top-level two-pane view: snapshot list + View / Restore as copy /
  Run again; snapshots include exact system/config/results/raw/files.
- Snapshot deletion/pinning/limits/import-export; reparse raw on open.
- Optional run comparison (at least basic diff of config/results summary).
- Mobile cards/tabs, accessibility pass, empty/error states.
- Update README, docs/architecture.md, docs/build.md, docs/limitations.md,
  docs/STATUS.md; update tests/parity if examples change; update CI/Pages if
  needed.

### Final verification

- `node tests/parity/run-parity.mjs` → 58/58 still passing.
- `cd web && npm test` → all unit tests passing.
- `cd web && npm run build` → clean build.
- `cd web && npx playwright test` → all E2E passing (update/add E2E for new UI).
- `git diff --check` clean; GitHub Actions CI and Pages deployment green after
  push.
- All UI text, docs, comments, tests in English; no new Spanish strings.

## 6. Deferred / out of scope for this iteration

- Exposing `-a` assignment parameter files (can add a small HOSPA/annealing
  form later); other unexposed MAST CLI tools/options.
- XML input conversion; MAST-2 conversion; Ada result parser.
- ~~Full arbitrary text → visual reverse parsing.~~ Implemented for the object model used by the 10 bundled examples; unsupported constructs are shown read-only with a notice.
- Multi-user/cloud sync; backend.
- Charts/curves beyond simple response/deadline bars (optional).
