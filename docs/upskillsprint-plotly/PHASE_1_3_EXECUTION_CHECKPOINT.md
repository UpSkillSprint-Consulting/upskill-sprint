# Phase 1.3 execution checkpoint (resume point for any session)

Mandate: complete Section 1.3 (1.3.1–1.3.9) on PR #441, branch `feature/pyplot-ingestion-protocol`. Do not merge, activate production imports, deploy, or change access policies. Independent review is a separate, external gate. Do not self-certify it.

## Current continuation (2026-12-06)

- Fresh-checkout base/merge-base: `ae35c05a722075114d49687ab147a759c3c94b45`; arrival head: `c4e6b77576186f307f154827f1909e1b84489f2d`.
- Arrival-head native baseline: 354/354 passed. Current remediation working tree: 358/358 passed with zero failures/skips/cancellations.
- New remediation covers ZIP extraction-version consistency, cumulative XLSX deadline/expansion accounting, late-CRC rollback, XML tree limits/well-formedness, followed OPC target resolution, null-prototype data, shared resource-error classification, portable probes, and a fail-closed registry benchmark comparator.
- Sixteen role-specific AI audit records are in `audits/phase-1.3/PHASE_1_3_SPECIALIST_AUDITS.md`.
- Phase 1.3.9 is **IN PROGRESS**, not done: Chromium/WebKit, Linux PSS, generated security corpora, exact-head GitHub CI/review, and independent human security acceptance remain outstanding.
- Production imports remain disabled. No merge, deployment, or access-policy change is authorized.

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
| Shared contract, typing, encoder, child worker, service, workspace ops | Implemented and tested |
| CSV/TSV, text decoder, clipboard | Merged (e09a294, 6274505) |
| JSON reader and adapter | Merged (1357979) |
| XML reader, XLSX adapter and locations | Merged (a4adf40, c3bbc5d, 899da3c) |
| Live wizard import path behind the activation flag | Implemented (2c6e197, faf1d53, 2aa3532) |
| Browser e2e (Chromium/WebKit) and import benchmark in CI | Implemented (be8dcce, 3fa8954, 1c9fd6a) |
| 1.3.9 AI audits (16 roles), remediation and evidence reconciliation | In progress; native suite green, browser/PSS/corpus/CI findings still open |
| Human independent acceptance, production activation, merge | Outstanding (owner/human) |

## How to resume
1. Read this file and `PHASE_1_3_IMPLEMENTATION.md`.
2. `git log origin/main..HEAD` on the PR branch.
3. Run `node --test tests/pyplot-*.test.js`.
4. Continue with the first open gate in `PHASE_1_3_EXECUTION_REGISTER.md`; do not treat historical run IDs as evidence for a new commit.
