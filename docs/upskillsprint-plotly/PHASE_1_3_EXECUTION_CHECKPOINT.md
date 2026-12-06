# Phase 1.3 execution checkpoint (resume point for any session)

Mandate: complete Section 1.3 (1.3.1–1.3.9) on PR #441, branch `feature/pyplot-ingestion-protocol`. Do not merge, activate production imports, deploy, or change access policies. Independent review is a separate, external gate. Do not self-certify it.

## Baseline (2026-12-05)
- PR #441 head on arrival: 45ae8ee (transport foundation, ZIP container, bounded DEFLATE candidate); main ae35c05 is an ancestor.
- No real parser existed. The child worker was a disabled stub, and no registration path existed.

## Architecture decisions (ADR-130-x)
1. **One raw-cell contract** (`ingest/cells.mjs`) for every source. Typing happens once (`ingest/typing.mjs`), driven by the validated configuration. Parsers never coerce.
2. **Declared types fix the batch encodings** for the whole task. A value that does not match its declared type is an error with row/column (`import`) or a counted diagnostic (`validate`). Nothing is silently repaired.
3. **Missing-value policy:**
   - Source errors (`#N/A`…) and formulas without cached values become missing, with per-column counts.
   - Blank strings in non-text columns become missing (counted as `blank`).
   - Declared missing tokens become missing (counted as `token`).
4. **Excel dates:**
   - Only date/time-formatted numeric cells or ISO text are dates.
   - 1900/1904 systems are honoured, and serial 60 is invalid.
   - Wall-clock datetimes resolve in the declared IANA zone (default UTC). DST gaps and folds are invalid.
5. **Mixed encoding tags:** 0 missing, 1 number, 2 text, 3 false, 4 true.
6. **Source identity:** the workspace worker fingerprints the Blob at discovery (SHA-256, never on the UI thread). Validate and import re-verify the Blob against that fingerprint, so a file changed on disk is rejected.
7. **Clipboard** text is delivered as a TSV/CSV Blob, and **manual entry** as a JSON array-of-arrays Blob. Both use the same adapters, typing, transport and registration.
8. **Registration:** staged columnar chunks are decoded into registry rows and committed through the existing cooperative, atomic `register` with a registration key (retry-safe). Afterwards, the configuration mapping is bound and verified, and the dataset is deleted again if binding fails.
9. **Activation gate:** `attachWorker({importsEnabled})` defaults to false. The production bootstrap (`dataset.worker.mjs`) does not enable it, so source operations fail with `IMPORTS_DISABLED` before reading the source. Test bootstraps enable it explicitly.

## Work packages and status
| Package | Status |
|---|---|
| Shared contract, typing, encoder, child worker, service, workspace ops | Implemented, unit-tested (f8c6af2 and earlier) |
| CSV/TSV + text decoder + clipboard (agent branch p13-csv) | In progress |
| JSON reader + adapter (agent branch p13-json) | In progress |
| XML reader + XLSX adapter incl. locations (agent branch p13-xlsx) | In progress |
| Wizard live-import path (file/clipboard/manual input, discovery, preview, full validation, import progress/cancel, summary) behind the activation flag | Next |
| Browser end-to-end (Chromium/WebKit) with enabled test bootstrap, benchmarks per format | Pending |
| 1.3.9 multi-perspective audit (separate reviewer agent, not human acceptance) and remediation | Pending |

## How to resume
1. Read this file and `PHASE_1_3_IMPLEMENTATION.md`.
2. `git log origin/main..HEAD` on the PR branch.
3. Run `node --test tests/pyplot-*.test.js`.
4. Continue with the first package that is not complete.
