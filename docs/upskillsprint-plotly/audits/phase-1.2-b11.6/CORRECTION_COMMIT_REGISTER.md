# B11.6 correction and commit register — PR #439

Base for corrections: `3bc5e81e3f356a6883afe42a1d2b02979492721c` (PR head on arrival). Main `2f27b1ba5189473f1b07628f53dce32cff84ee7c`.
**None of these commits is on GitHub yet.** Push access was refused in this environment; they are supplied as `b116-corrections.bundle` and a patch series.

| Order | Commit | Finding | Files | Regression test (fails without the fix) | Result |
|---|---|---|---|---|---|
| 1 | `513f66f` | B11.6-01 comparator accepted tests introduced as skip/todo | `scripts/pyplot-regression-compare.mjs`, `tests/pyplot-regression-compare.test.js` | "B11.6 tests introduced as skipped or todo block acceptance instead of passing silently" — fails on 3bc5e81 comparator | 13/13 comparator tests pass |
| 2 | `1a7b5f2` | C13-10 benchmark evidence not tied to measured tree / PR head | `scripts/pyplot-benchmark-revision.mjs` (new), `scripts/benchmark-pyplot-core.mjs`, `scripts/benchmark-pyplot-browser.mjs`, `.github/workflows/pyplot-core.yml`, `.github/workflows/pyplot-browser.yml`, `tests/pyplot-benchmark-revision.test.js` (new) | "B11.6 benchmark scripts use the shared revision record instead of GITHUB_SHA alone" — fails on 3bc5e81 scripts; 3 unit tests of the new module | 4/4 pass; native suite 159/159 |
| 3 | (this docs commit) | C13-02 / P12-17 records; B11.6 deliverables | `docs/upskillsprint-plotly/**` only | n/a (documentation) | — |

Verified previously committed corrections (not authored here):

| Commit | Finding | Independent check |
|---|---|---|
| `59a9c4f` | C13-01 | 4 new tests fail on 090631d comparator, pass at head; G-02 accepted at 3bc5e81 |
| `da7d456` | A10-03 | 2 revocation tests fail when the late-feedback guard is reverted; 11/11 pass at head |
| `4792928`..`62048ac` | B11.4 archive | 14 files byte-identical to source ZIPs |
| `f7fc80f`, `3bc5e81` | C13-02 | records consistent; G-02 status updated by commit 3 |

After pushing, every workflow must rerun on the new head; prior acceptance at 3bc5e81 does not carry over.
