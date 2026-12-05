# Independent Phase 1.2 close-out re-audit — evidence index

Source: owner-supplied independent re-audit, dated 2026-12-05, exact head 090631dfb0188d0052efd81277b83dec3bfd62ee, main 2f27b1ba5189473f1b07628f53dce32cff84ee7c. Fresh score 68.5/100; earlier 70.1 is historical. This index summarizes the supplied evidence, not a new independent assessment. Supplied archive PyPlot-Phase-1.2-closeout-reaudit-090631d.zip inspected: 94 entries, including comparator-normalize-repro.txt. Original archive and four standalone files are supplied in the owner conversation; their bytes are not committed here. No claim of checksum validation or complete archive mirroring.

## Evidence
- PHASE_1_2_CLOSEOUT_INDEPENDENT_REAUDIT.md, EXECUTIVE_SUMMARY.md, DEFECT_REGISTER.csv, SCORECARD.json and original ZIP (probes, raw output, benchmarks, screenshots, CI notes, checksum list).
- CI [full comparison 47496019235](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47496019235), job 145599195937: 3783 baseline / 3865 candidate terminal tests, 173 failures each, 0 added, resolved, missing, skipped; 96 changed causes across 19 files; accepted false. Auditor identified checkout prefixes for repository-root ENOENT as sole changed-cause difference.
- Independent local comparison (normalized roots) no attributable regression; two memory-cgroup SIGKILL cases and one pre-existing order-dependent flake passed separately. Do not treat pre-existing failures as green or waive missing tests.
- 146/146 native, 11/11 navigation, 23/23 new probes (including reproduced defect/observations), Chromium local pass, WebKit CI pass; 48 axe scans zero violations. Keyboard reached disabled import. No manual AT/live role matrix.
- Local 5M-cell Chromium registration 3.879–4.442 s, clone/timer gaps 134–203 ms. Node RSS and page heap only; worker peak unmeasured.

## New defect disposition
| ID | Gate | Finding | Status |
|---|---|---|---|
| C13-01 | Merge blocker | Checkout-root path normalization | Fixed in 59a9c4f, exact-head CI pending |
| C13-02 | Merge | Stale tracker and core status | Reconciled to audited head and correction; fresh CI evidence pending |
| C13-03 | Activation | Demo report accepted by readiness | Open; require full scope on real activation path |
| C13-04 | Activation | Watchdog cancellation reported ABORTED | Open |
| C13-05 | Phase 1.3 | Excel sheet-name validation and silent trimming | Open |
| C13-06 | Phase 1.3 | Configuration subgroup/ordering cross-validation | Open |
| C13-07 | Phase 1.3 | Child progress sequence-only heartbeat | Open |
| C13-08 | CI hygiene | OOM-sensitive parallel full-suite runs | Open; never suppress missing-test gate |
| C13-09 | Existing main | Order-dependent generated-directory test | Open; not PR-attributable per auditor |
| C13-10 | Later | Benchmark commit null outside CI | Open |
| A10-03 | Merge minor | UI invalid task completion recovery not independently exercised | Targeted test outstanding |

## Release decision
NO-GO at 090631d. Conditional shell merge only after passing full comparison on exact current head against latest main, required approving review and explicit owner approval. Phase 1.3 conditional after approved merge; actual imports NO-GO. Owner Option B defers live role matrix until before activation only. No policy change, actual parser, upload or import enablement. No new score assigned to the correction. 
