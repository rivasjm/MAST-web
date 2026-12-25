# MAST-web status

Updated: 2026-12-25 (Eclipse RCP-style workbench: unified Cases view, case editor pages Visual/Text/Analysis, Problems/Log/History dock, preferences)

## Summary

- **Repository:** <https://github.com/rivasjm/MAST-web> (public, `main` branch)
- **Deployed application:** <https://rivasjm.github.io/MAST-web/> (GitHub Pages, `build_type=workflow`)
- **Engine:** MAST 1.7.0.1 (real Ada code) compiled to `wasm32-wasip1` with GNAT-LLVM 16.1.5 and gprbuild 26.0.1 on `ubuntu-24.04`; `mast_analysis.wasm` (~7.8 MB with numerics runtime) served as `application/wasm`.
- **Local verification (Eclipse RCP-style workbench):**
  - `node tests/parity/run-parity.mjs`: 58/58 cases passed.
  - `cd web && npm test`: 39/39 unit tests passed (5 files).
  - `cd web && npm run build`: clean TypeScript + Vite + service worker build.
  - `cd web && npx playwright test`: 12/12 E2E tests passed on Chromium covering the new workbench flow.
  - `git diff --check`: clean.
- **Last verified green workflow:** verified after pushing the workbench commit (build/E2E and Pages deploy jobs successful).
- **Blockers:** none.

## Completed milestones

- [x] Public repository `rivasjm/MAST-web` created and `main` published.
- [x] `third_party/mast` submodule pinned at `8267d1236136adce25557acfe4245dd5a70e697f` (verified in CI); never modified.
- [x] Toolchain pinned with URL and SHA256 in `wasm/toolchain.lock` and `.github/workflows/ci.yml`.
- [x] WASM vs native MAST parity: 58/58 cases (8 models × 7 tools plus 2 assignment cases), normalizing only `Generation_Profile`, `Generation_Date`, and `Generation_Tool`; goldens versioned in `tests/parity/golden/`.
- [x] Priority/scheduling parameter assignment in WASM with `-p`/`-t`/`-d`; assigned model captured, compared, downloadable, and saveable as a new system.
- [x] **Phase 0 correctness fixes:** `NOT-SCHEDULABLE` tables/metrics rendered; corrected technique labels (PD/NPD/UD/ED); per-task Fixed / Let MAST assign (`Preassigned => YES/NO`) with all-fixed warning; assignment before/after diff and **No parameters changed** detection; option parsing/build tests (`-c`, `-p`, `-t`, `-d`).
- [x] **Phase 1 storage v2 and state:** UUID systems/snapshots; IndexedDB v1 → v2 migration including legacy Spanish enum values; visible blocked/versionchange/quota banners (no silent localStorage fallback); immutable snapshots; restore-as-copy does not touch global preferences; per-system drafts separated from global preferences; content/config hash stale detection tied to system UUID; revision conflict with Save as copy; content-based service worker version hash.
- [x] **Eclipse RCP-style workbench (2026-12-25):** unified **Cases view** (11 built-in seeded cases + user + imported `.txt`; no read-only/example distinction; context menu Open/Analyze/Rename/Duplicate/Download/Delete with Undo; F2; filter; multi-file import), per-case **editor tabs** with flat pages **Visual | Text | Analysis**, **Analysis page** (collapsible config on top, results below with **Visual | Text** presentation, case-scoped configuration/results/stale hash), centralized **Problems** view (derived, filters, click-to-navigate, no Clear; “not schedulable” kept as verdict) plus **Log** and case-filtered **History** dock with snapshot modal, **Preferences** dialog, menu bar (File/Analysis/View/Help), toolbar, status bar with problem counters/storage. Built-in examples seeded once as ordinary cases with `origin` metadata (never permission-gating) and `Restore built-in examples`; one-way Visual → Text conversion saves a pre-conversion snapshot; manual snapshots; delete-case snapshot cascade with Undo; legacy draft recovery. Design reviewed with Claude Code CLI (flat pages, Problems separated from Log, Analysis inside case editor, text→visual conversion noted as a core constraint).
- [x] **GMastEditor-style graphical visual editor (2026-12-25):** Visual tab next to Text now hosts a five-page notebook (Resources, Servers, Shared, Operations, Transactions) with draggable nodes, connector arrows, toolbar creation actions, and a Properties inspector modeled on GMastEditor dialogs. Supports multiple processors/primary schedulers, Fixed/EDF/Non-preemptible-FP servers with per-server preassignment, PI/Immediate-Ceiling/SRP shared resources, Simple/Composite operations, Regular transactions with external/internal events and Activity handlers, RM priorities, EDF scheduler conversion, inline validation, generated MAST preview/validation/download/convert-to-text, and legacy visual-draft migration. Verified that generated models parse and run with the real WASM engine (`parse`, `default`, `classic_rm`, `holistic`, `edf_monoprocessor`).
- [x] **Industrial workbench layout revision (2026-12-25):** left explorer remains fixed with My systems/Examples; single click selects a row and double-click (or Enter) opens it in the editor; center column stacks the editor above a docked Results panel; the analysis configuration is a persistent right-hand inspector with footer Run/Validate/Cancel actions instead of a collapsed run bar; neutral steel-blue light/dark palette with crisp borders, compact monospace metrics, clearer panel hierarchy; responsive mobile drawer and Model/Configure/Results panes preserved.
- [x] **Phase 2 layout/explorer/editor/run config:** Workspace/History header navigation; fixed-left explorer (My systems + 10 Examples, search/filter, New/Import, rename/duplicate/delete+undo/download); read-only examples with copy-on-edit notice; system header name/source/validation/save badges + download; explicit Visual/Text ownership with convert/revert/accept and read-only preview; compact run bar with expandable details, human Analysis labels + likely-incompatible hints, Assignment toggle + corrected technique selector, ceilings locked with assignment, Slack, Advanced verbose/timeout/CLI preview, Validate/Run/Cancel; accessible tabs and responsive drawer/panes.
- [x] **Phase 3 results visualizer and parsing:** four tabs (Overview, Flows & Tasks, Assignment, Raw); verdict-first overview; utilization for all processors; `NOT-SCHEDULABLE` tables; per-flow cards and expandable/flat sortable joined task rows via model parser (`Event_Handlers` output event → operation/server), explicit **Not resolved** rows, response/deadline bars; assignment before/after table with Save as new system; downloads for results `.json`, raw `.txt`, assigned model `.txt`, system `.txt`; parser diagnostics and `mast_parser.lis`; unit/E2E tests.
- [x] **Phase 4 history, comparison, polish, docs:** two-pane immutable snapshot history (one per analysis; failed/timeout saved, validation/cancellation not); View, Restore as copy, Run again, pin/delete, limits, export/import (v2 + legacy v1 import); re-parse raw on open; basic two-snapshot comparison; mobile layout, tab accessibility, empty/error states; README, architecture, build, limitations, STATUS updated.
- [x] Documentation in English (`README.md`, `docs/architecture.md`, `docs/build.md`, `docs/limitations.md`, `docs/STATUS.md`, `LICENSE`, `NOTICE`); no generated artifacts or secrets committed.

## Decisions and notes made during redesign

- Assignment implies ceilings: the UI locks Ceilings on and `buildToolOptions` always includes `-c` with `-p`.
- Analysis tools remain unblocked: likely incompatibilities are only marked in labels/hints; MAST messages remain authoritative. `default` help text notes it may choose unexposed tools such as `offset_based_slanted`.
- `parse -d <file>` was verified in WASM to write a normalized model description. Instead of adding an extra analysis run, per-task joins use the TS model-structure parser on the original/assigned model; unresolved rows are explicit ("Not resolved").
- Validation runs display results in the workspace but are not snapshotted; only latest validation status per system is stored. Old v1 runs (including validation) migrate to snapshots to avoid data loss.
- Example working copies and restores use unique labels such as `name (copy)`; IDs are always new/reused UUIDs. System source badges distinguish **Example** vs **My system**, with copy notices and saved state shown separately.
- Snapshot limit is 100 (and 100 systems); pruning removes oldest unpinned snapshots first, then oldest pinned if still over limit, consistently on save and import.
- Restoring a snapshot loads its run config into the workspace without writing global preferences; normal run-bar edits update global preference defaults.
- No reverse parsing from arbitrary text to the visual form; Text systems expose a read-only structure summary only.
- `-a` assignment parameter files remain deferred/unexposed.
- Eclipse-style workbench changes: flat case pages `Visual | Text | Analysis`; Problems is derived (no Clear) while Log holds clearable events; Analysis is a page inside each case editor; built-in examples are seeded once as ordinary cases; `origin` is informational only; visual-to-text conversion is explicit/one-way and snapshots first; validation/cancellation not snapshotted; manual snapshots and snapshot-restore-as-new-case supported; deleting a case cascades snapshots with Undo.
- Text → visual reverse conversion remains out of scope; a future technical spike could evaluate MAST's `mast_xml_convert` to WASM (text → XML → visual), but that is not implemented.

## Verification commands

```bash
# Local
node tests/parity/run-parity.mjs
cd web && npm ci && npm test && npm run build && npx playwright test
git diff --check

# Remote
gh run list --repo rivasjm/MAST-web --limit 5
gh api repos/rivasjm/MAST-web/pages
curl -sI https://rivasjm.github.io/MAST-web/
curl -sI https://rivasjm.github.io/MAST-web/mast_analysis.wasm
```

## Notes and limitations

- Functional and scope limitations are detailed in [docs/limitations.md](limitations.md): `.txt` input only, unexposed `-a` and extra CLI tools, single-processor visual editor without shared resources/offsets or reverse parsing, 10 bundled examples, Chromium as CI-validated browser, and offline mode after first load.
- Any push to `main` re-runs CI and, if green, redeploys automatically to Pages.
- Localization: UI, docs, tests, scripts, and persistence enum values are in English; legacy Spanish values (`texto`, `ejemplo`, `historial`) are accepted/migrated for old local data and imports.
