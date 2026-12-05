# Executive summary — PyPlot Phase 1.2 close-out re-audit (PR #439)

**Head `090631dfb0188d0052efd81277b83dec3bfd62ee` against main `2f27b1ba5189473f1b07628f53dce32cff84ee7c` (unchanged, ancestor). Fresh score 68.5/100; the earlier 70.1 is historical.**

| Decision | Verdict |
|---|---|
| Phase 1.2 shell merge | **NO-GO at 090631d** — the required full regression comparison fails. Becomes CONDITIONAL GO after the comparator fix and a passing run on the exact merge head. |
| Phase 1.3 parser development | **CONDITIONAL GO** after merge |
| Real imports activation | **NO-GO** |

**Blocking finding (C13-01).** The CI comparison (#32, run 47496019235) reports 0 added, 0 resolved and 0 missing tests, with 173 failures on both sides, but it lists 96 "changed causes". All 96 come from absolute checkout paths for repository-root files that `normalize()` in `scripts/pyplot-regression-compare.mjs` does not strip. Once the two roots are made the same, every entry matches. This is a tooling defect rather than a product regression, but a required check is red, so the merge cannot be approved on it.

**What is now solid.** Here is what was verified fresh at this head:
- The progress-aware watchdog cancels cooperatively and the workspace survives.
- The operation allowlist is enforced in both the binding and the worker.
- The dirty-state gate, per-location warning acknowledgement and rejection of stale or locked tasks all work.
- The initial-focus fix holds.
- The import button stays disabled.
- No policy, upload or parser code was added.

Test results:
- Native: 146/146
- Navigation: 11/11
- Close-out probes: 23/23
- Chromium smoke: passed
- WebKit: passed in CI only
- axe: 48 scans with 0 violations

A local, path-normalized full-suite comparison found no regression caused by the PR. The three discrepancies were two out-of-memory kills in this environment and one flake that already fails on main. All three pass when run on their own.

**Still open before activation.** These items remain open:
- Direct ingestion: about 134–203 ms of main-thread clone at 5M cells.
- The grace deadline uses the wall clock.
- Readiness accepts demo-scope diagnostics.
- A watchdog timeout is reported as `ABORTED`.
- Selection is not distinct in forced-colors mode.
- Checkbox targets are 17 px high.
- The live role matrix has not been tested (deferred under Option B).
- No manual assistive-technology testing has been done.
- Tracker items P12-04, -07, -10, -11, -15 and -19.

**To close the merge gate.** Fix the comparator to normalize both checkout roots and add a unit test for it. Then rerun the comparison on the merge head and refresh the tracker and the DATASET_CORE status.
