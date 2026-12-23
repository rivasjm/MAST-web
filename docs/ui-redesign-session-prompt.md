# New session prompt — implement MAST-web UI redesign

Paste this into a fresh OpenCode session started in:

`/Users/juan/Developer/mast/MAST-web`

---

You are implementing the MAST-web UI/UX redesign in this repository. Work
autonomously through all phases until the redesign is complete, verified, and
pushed.

First read these files completely before changing anything:

- `docs/ui-redesign-plan.md` (authoritative plan, decisions, phases, acceptance criteria)
- `README.md`
- `docs/architecture.md`
- `docs/build.md`
- `docs/limitations.md`
- `docs/STATUS.md`
- `web/package.json` and the existing `web/src` structure/tests

Context: MAST-web is a static React + TypeScript + Vite app deployed on GitHub
Pages. It runs the real MAST Ada analyzer compiled to WebAssembly in a Web
Worker with `@bjorn3/browser_wasi_shim`; analysis tools and priority/scheduling
parameter assignment already work (baseline commit `1e4893b`), with 58 parity
tests, unit tests, E2E tests, and green CI/Pages. Keep the UI and all
documentation in English.

Non-negotiable rules:

- Do not modify `third_party/mast` (pinned submodule). WASM changes only through
  `scripts/`, `wasm/patches/`, and `wasm/runtime/` as documented.
- Keep it 100% static (GitHub Pages only): no backend, no remote API, no
  telemetry, no runtime third-party requests.
- Preserve offline/PWA behavior, GPL/NOTICE attribution, WASM parity, and CI.
- Do not regress existing analysis tools, assignment techniques, downloads, or
  history import/export.
- Use English for all new UI strings, docs, comments, tests, commit messages.
- Do not stop to ask questions unless truly blocked by credentials or an
  external service; make reasonable decisions consistent with the plan and
  note them in `docs/STATUS.md`.

Implement the plan phase by phase, using the detailed decisions and layout in
`docs/ui-redesign-plan.md`. In particular:

1. **Phase 0 — correctness fixes**
   - Show results tables/metrics for `NOT-SCHEDULABLE` as well as `DONE`.
   - Fix technique labels (PD = Proportional Deadline, NPD = Normalized
     Proportional Deadline, UD = Ultimate Deadline, ED = Effective Deadline).
   - Add per-task `Fixed / Let MAST assign` control for visual fixed-priority
     models, generating `Preassigned => YES` or `NO` correctly and warning when
     all tasks are fixed.
   - Detect unchanged assignment results and show "No parameters changed".
   - Keep/add tests.

2. **Phase 1 — storage v2 and state**
   - Stable UUIDs for saved systems and snapshots; name is only a label.
   - Migrate IndexedDB v1 runs/models to the new schema, including legacy enum
     values; handle `versionchange`/blocked upgrades visibly; surface quota
     errors; no silent fallback that looks like data loss.
   - Snapshot model per plan (immutable run snapshots; restore never overwrites
     global preferences).
   - Stale-results detection by content/config hash and tie runs to system IDs.
   - Content-based service worker version hash in `vite.config.ts`.

3. **Phase 2 — layout, explorer, editor, run configuration**
   - Top-level Workspace/History navigation; fixed-left explorer sidebar with
     My systems + Examples, search/filter, New system / Import, row actions;
     read-only examples with copy-on-edit notice.
   - System header with editable name, source badge, download system `.txt`.
   - Visual/Text tabs with explicit ownership/conversion behavior per plan.
   - Compact run bar with expandable details: visual Analysis selector,
     Assignment toggle + technique selector, human options, Advanced (verbose,
     timeout, CLI preview), Validate/Run/Cancel.
   - Responsive drawer/tabs and keyboard-accessible tabs.

4. **Phase 3 — results visualizer and parsing**
   - Four tabs: Overview, Flows & Tasks, Assignment, Raw.
   - Verdict-first overview, all processors' utilization, NOT-SCHEDULABLE tables,
     per-flow and per-task info (join event→activity→operation/server using
     parsed model and/or `parse -d` normalized model; unresolved rows explicit),
     deadlines/response bars, assignment before→after table with Save as new
     system, downloads for results `.json`, raw `.txt`, assigned model `.txt`.
   - Add parser/unit tests and E2E coverage.

5. **Phase 4 — history, comparison, polish, docs**
   - History two-pane view of immutable snapshots (one per Run analysis;
     validation not snapshotted by default; failed/timeouts saved, cancellations
     not): View, Restore as copy, Run again; delete/pin/limits/import-export;
     re-parse raw on open.
   - Optional/basic run comparison.
   - Mobile layout, accessibility pass, empty/error states.
   - Update README, docs/architecture.md, docs/build.md, docs/limitations.md,
     docs/STATUS.md.

Definition of done:

- All tests pass: `node tests/parity/run-parity.mjs` (58/58 or updated matrix
  with new assignment cases), `cd web && npm test`, `npm run build`,
  `npx playwright test`.
- New unit/E2E tests cover explorer, new systems, Visual/Text conversion,
  run configuration/assignment, all result tabs, downloads, NOT-SCHEDULABLE
  results, snapshots/restore, stale results, storage migration, mobile.
- `git diff --check` clean; no secrets/generated artifacts committed.
- Commit after each green phase with meaningful messages, push to `origin main`
  (or report if push credentials are unavailable), and verify GitHub Actions
  CI and Pages deployment succeed. Update `docs/STATUS.md` after each phase.
- Final response: summarize commits/phase results, CI/Pages status, tests,
  any limitations or decisions made, and anything deferred.
