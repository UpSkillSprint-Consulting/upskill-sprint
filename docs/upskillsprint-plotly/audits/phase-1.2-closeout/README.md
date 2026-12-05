# Independent Phase 1.2 close-out re-audit — evidence index

Source: owner-supplied independent re-audit, 2026-12-05, exact head 090631dfb0188d0052efd81277b83dec3bfd62ee, main 2f27b1ba5189473f1b07628f53dce32cff84ee7c. Fresh score 68.5/100; earlier 70.1 historical. Original ZIP inspected and CRC checked; all 84 manifest-listed files verified against SHA-256. Four standalone original reports match their ZIP members. Public repository preserves byte-verified selected originals, not full ZIPs. See [archive manifest](ARCHIVE_MANIFEST.json).

## Evidence
- PHASE_1_2_CLOSEOUT_INDEPENDENT_REAUDIT.md, EXECUTIVE_SUMMARY.md, DEFECT_REGISTER.csv, SCORECARD.json and original ZIP (probes, raw output, benchmarks, screenshots, CI notes, checksum list).
- CI [full comparison 47496019235](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47496019235), job 145599195937: 3783 baseline / 3865 candidate terminal tests, 173 failures each, 0 added, resolved, missing, skipped; 96 changed causes across 19 files; accepted false. Auditor identified checkout prefixes for repository-root ENOENT as sole changed-cause difference.
- Independent local comparison (normalized roots) no attributable regression; two memory-cgroup SIGKILL cases and one pre-existing order-dependent flake passed separately. Do not treat pre-existing failures as green or waive missing tests.
- 146/146 native, 11/11 navigation, 23/23 new probes (including reproduced defect/observations), Chromium local pass, WebKit CI pass; 48 axe scans zero violations. Keyboard reached disabled import. No manual AT/live role matrix.
- Local 5M-cell Chromium registration 3.879–4.442 s, clone/timer gaps 134–203 ms. Node RSS and page heap only; worker peak unmeasured.

## New defect disposition
| ID | Gate | Finding | Status |
|---|---|---|---|
| C13-01 | Merge blocker | Checkout-root path normalization | Fixed in 59a9c4f; four new comparator tests passed at 62048ac; exact merge-head G-02 open |
| C13-02 | Merge | Stale tracker and core status | B11.5 records reconciled; focused independent verification pending |
| C13-03 | Activation | Demo report accepted by readiness | Open; require full scope on real activation path |
| C13-04 | Activation | Watchdog cancellation reported ABORTED | Open |
| C13-05 | Phase 1.3 | Excel sheet-name validation and silent trimming | Open |
| C13-06 | Phase 1.3 | Configuration subgroup/ordering cross-validation | Open |
| C13-07 | Phase 1.3 | Child progress sequence-only heartbeat | Open |
| C13-08 | CI hygiene | OOM-sensitive parallel full-suite runs | Open; never suppress missing-test gate |
| C13-09 | Existing main | Order-dependent generated-directory test | Open; not PR-attributable per auditor |
| C13-10 | Later | Benchmark commit null outside CI | Open |
| A10-03 | Merge minor | UI invalid task completion recovery not independently exercised | Four targeted real-controller JSDOM tests passed at 62048ac; independent verification pending |

## Release decision
NO-GO at 090631d. Conditional shell merge only after passing full comparison on exact current head against latest main, required approving review and explicit owner approval. Phase 1.3 conditional after approved merge; actual imports NO-GO. Owner Option B defers live role matrix until before activation only. No policy change, actual parser, upload or import enablement. No new score assigned to the correction. 

## B11.4 verified archival inventory

All four original closeout reports, comparator reproduction source/output, CI observation, independent full-suite comparison/status, local smoke log and both benchmark JSON originals are archived below. All twelve Git blob hashes match the original bytes. Two historical reports also independently byte-verified. See ARCHIVE_MANIFEST.json for both original ZIP SHA-256 values and each archived file's SHA-256 and Git blob ID. Raw full-suite logs include an email address; neither full archive, raw logs, signed-in screenshots nor remaining unreviewed evidence has been committed to this public repository. Original ZIPs retained in the owner conversation; private durable storage not yet established. `scripts/stage-public-site.mjs` excludes `docs/` from staging; this is not a privacy boundary for public GitHub. No release gate waived; no merge or import activation.

- [PHASE_1_2_CLOSEOUT_INDEPENDENT_REAUDIT.md](PHASE_1_2_CLOSEOUT_INDEPENDENT_REAUDIT.md)
- [EXECUTIVE_SUMMARY.md](EXECUTIVE_SUMMARY.md)
- [SCORECARD.json](SCORECARD.json)
- [DEFECT_REGISTER.csv](DEFECT_REGISTER.csv)
- [evidence/ci-observations.json](evidence/ci-observations.json)
- [evidence/comparator-normalize-repro.txt](evidence/comparator-normalize-repro.txt)
- [tools/normalize-repro.mjs](tools/normalize-repro.mjs)
- [evidence/full-suite-compare-h3-vs-main.json](evidence/full-suite-compare-h3-vs-main.json)
- [evidence/full-suite/run-status.txt](evidence/full-suite/run-status.txt)
- [evidence/smoke-chrome-local.log](evidence/smoke-chrome-local.log)
- [evidence/benchmarks/core.json](evidence/benchmarks/core.json)
- [evidence/benchmarks/browser.json](evidence/benchmarks/browser.json)

Current acceptance: [FINAL_ACCEPTANCE_RECORD.md](../../FINAL_ACCEPTANCE_RECORD.md). Original reports and checksum manifest preserved unchanged. B11.3 and focused independent approval remain open.
