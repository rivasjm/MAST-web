# MAST-web status

Updated: 2026-12-23 (priority/scheduling assignment support in WASM)

## Summary

- **Repository:** <https://github.com/rivasjm/MAST-web> (public, `main` branch)
- **Deployed application:** <https://rivasjm.github.io/MAST-web/> (HTTP 200; GitHub Pages with `build_type=workflow`)
- **Last verified green workflow:** run [`51310864266`](https://github.com/rivasjm/MAST-web/actions/runs/51310864266), commit `293cd73`, `ci` and `deploy` jobs succeeded.
- **Engine:** MAST 1.7.0.1 (real Ada code) compiled to `wasm32-wasip1` with GNAT-LLVM 16.1.5 and gprbuild 26.0.1 on `ubuntu-24.04`; `mast_analysis.wasm` (~7.8 MB with numerics runtime) served as `application/wasm`.
- **Blockers:** none.

## Completed milestones

- [x] Public repository `rivasjm/MAST-web` created and `main` published.
- [x] `third_party/mast` submodule pinned at `8267d1236136adce25557acfe4245dd5a70e697f` (verified in CI).
- [x] Toolchain pinned with URL and SHA256 in `wasm/toolchain.lock` and `.github/workflows/ci.yml` (GNAT-LLVM 16.1.5 and gprbuild 26.0.1).
- [x] WASM build verified on local macOS (spike GNAT-LLVM) and Linux CI (`Compile mast_analysis (MAST Ada) to WebAssembly` green).
- [x] WASM vs native MAST parity: 58/58 cases (8 models × 7 tools plus 2 assignment cases), normalizing only `Generation_Profile`, `Generation_Date`, and `Generation_Tool`; goldens versioned in `tests/parity/golden/`.
- [x] Priority and scheduling parameter assignment restored in WASM: private runtime copy with GNAT `Ada.Numerics` units, timed async-abort selects replaced by direct calls, `-p`/`-t` controls in the UI, assigned scheduling-parameters table and downloadable assigned model.
- [x] Unit tests (Vitest): 16/16.
- [x] E2E tests (Playwright, Chromium): 8/8 locally; cover examples, `classic_rm`, `default`, export, restrictions, syntax error, visual editor FP/EDF, RM priorities, assignment with assigned-model download, history, import/export, cancellation with worker termination, offline service worker, and mobile layout.
- [x] Complete web application: CodeMirror text editor with MAST highlighting, single-processor visual editor, library of 8 examples, 7 tools, `-v`/`-c`/`-s` options, maximum time and cancellation, structured results + raw output, `.txt`/`.json` export, history and models in IndexedDB, preferences/draft in localStorage, history import/export, offline PWA/service worker, light/dark/system themes, and responsive design.
- [x] Documentation in English: `README.md`, `docs/architecture.md`, `docs/build.md`, `docs/limitations.md`, `docs/STATUS.md`, `LICENSE` (GPL-3.0), and `NOTICE` with attribution to MAST/Universidad de Cantabria and notice of compiled derived code.
- [x] Repository source patch and vendored runtime numerics documented and reproducible; no stubs remain in the WASM build.
- [x] GitHub Pages enabled via API with `build_type=workflow` (`POST /repos/rivasjm/MAST-web/pages`).
- [x] Deployment verified with `curl` (`/`, `/mast_analysis.wasm`, `/examples/index.json`, `/sw.js` HTTP 200) and with Playwright against the public URL.

## Verification on the public URL

With Playwright (Chromium) against `https://rivasjm.github.io/MAST-web/`:

- initial load without console errors; header "MAST 1.7.0.1 · WebAssembly" and "Local · offline ready";
- example `caseva_example` + tool `classic_rm` → **Schedulable** status, 51.84 % utilization, 5 transactions, and raw output with `Final analysis status: DONE`;
- service worker controlling the page after reload; with the context offline, app reload, loading `e1`, and running `default` → **Schedulable**, "Offline" indicator, and no errors.

## Verification commands

```bash
# Local
GNAT_LLVM_PREFIX=/path/to/gnat-llvm ./scripts/build-wasm.sh
node tests/parity/run-parity.mjs
cd web && npm ci && npm test && npm run build && npx playwright test

# Remote
gh run list --repo rivasjm/MAST-web --limit 5
gh api repos/rivasjm/MAST-web/pages
curl -sI https://rivasjm.github.io/MAST-web/
curl -sI https://rivasjm.github.io/MAST-web/mast_analysis.wasm
```

## Notes and limitations

- Functional and scope limitations are detailed in [docs/limitations.md](limitations.md): `.txt` input only, unvalidated extra CLI tools, single-processor visual editor without shared resources or offsets, 7 exposed analysis tools plus assignment techniques, Chromium as CI-validated browser, and offline mode after first load.
- Any push to `main` re-runs CI and, if green, redeploys automatically to Pages.

## Localization work

- The web UI, user-facing error messages, generated model comments/names, tests, scripts, CI step names, and documentation have been translated to English.
- Local verification after translation and assignment support: Vitest 16/16, production build OK, Playwright E2E 8/8, and parity 58/58 passed (including assignment cases).
- Internal persistence enum values are also in English (`text`, `visual`, `example`, `history`). `loadDraft` and history import still accept the previous Spanish values (`texto`, `ejemplo`, `historial`) and migrate them for backward compatibility with existing local browser data.
