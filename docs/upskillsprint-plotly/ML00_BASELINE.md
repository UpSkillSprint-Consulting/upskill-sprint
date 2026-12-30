# ML00 — ML Studio baseline and phase blockers

**Snapshot:** 2026-12-29, main `f80045c824837ba3bfeb11edb4de84c1d2d8ee78` (merge of PR #624, plan v1.2).

ML00 records where the project stands before any ML Studio code is written. It approves nothing and changes no earlier phase status. [DEPENDENCY_MATRIX.json](DEPENDENCY_MATRIX.json) stays the only source of order and status.

## Result

- The two prototypes, ML02 and ML03, can start as soon as the owner approves `ML-GATE-R1`.
- ML01 and later production work stays blocked. The [blocker ledger](ML00_BLOCKER_LEDGER.json) lists all 35 unverified records behind `ML-GATE-P6` and `ML-GATE-P9`.
- The registers are behind the code. For 22 of the 35, merged work appears to meet the requirement, and the owner can accept it on the recorded evidence.
- No missing tool in Phases 4 to 8 is a technical input to ML Studio.

## Baseline

| Check | Result at the snapshot |
| --- | --- |
| Open pull requests | None |
| `npm run test:pyplot` | 1,256 passed, 0 failed, 0 skipped (Node 22.24.0, Linux) |
| `node --test tests/site-nav.test.js` | 12 passed |
| GitHub, PR #624 head `ea79ba4` | All checks finished with no failure, including the full regression comparison |
| GitHub, main `f80045c` | `validate` and `Node 22 full suite` passed |

The browser suites and benchmarks were not rerun for this package. It changes no application code.

## Phase blockers

`ML-GATE-P6` accounts for 32 records. `ML-GATE-P9` adds Phases 6, 7 and 8.

| Proposed handling | Count | Records |
| --- | ---: | --- |
| Accept on recorded evidence | 22 | 2A.01 to 2A.13, 2A.17, 2B.01 to 2B.08 |
| Carry to activation | 3 | 2A.14, 2A.15, 2A.16 |
| Limited exception | 10 | Exits of Phases 1, 2, 2A, 2B, 3, 4, 5, 6, 7 and 8 |

Each ledger row has the pull requests, tested commit, check results, documents, remaining work and accountable owner. Every `ownerDecision` is empty.

What the app has against the roadmap inventory:

| Phase | In the app | Not found |
| --- | --- | --- |
| 5 | 9 of 10 graph types | Dot plot |
| 6 | 6 of 17 methods as their own tools; frequencies and covariance in the profile | Cross-tabs, Z, proportion, variance, chi-square, nonparametric, GLM, power, sample size |
| 7 | 7 of 11 control charts | G, T, EWMA, CUSUM |
| 8 | 3 of 10 methods | Attribute capability and all six measurement-system studies |

This compares tool names with commands and modules. It does not qualify any method.

## Exception for the owner

**Approved by the owner on 2026-12-29.** The [owner decision record](ML_STUDIO_OWNER_DECISIONS.md) and the matrix hold the version in force. The draft below is unchanged.

> ML Studio production packages ML01 to ML10 may be built, default-off, before the exits of Phases 1, 2, 2A, 2B and 3 to 8 are accepted.
>
> Conditions:
>
> 1. The 22 records marked "accept on recorded evidence" are accepted first.
> 2. ML02 has produced a runtime decision, and the owner has approved it.
> 3. ML Studio stays within current import, capacity and access limits. Cloud and portable imports stay off.
> 4. Security, correctness and data-integrity gates are not waived.
> 5. Items carried to activation are finished, or decided again, at `ML-GATE-R5-ACTIVATION`.
> 6. The exception covers ML Studio only and ends at that gate.

The alternative is to complete Phases 1 to 8 first. That includes nine kinds of Phase 6 method and seven of Phase 8 that ML Studio does not use.

## Claims and shared files

- The label `pyplot-ml-active` now exists. PR #625 is the first claim to use it.
- Each package opens a draft pull request with its holder, base commit, allowed paths and lease before editing.
- Every reserved path exists, or is declared new by one package: `scripts/pyplot-fixtures/ml-manifest.mjs` (ML06) and `pyplot/ml-studio.css` (ML10).
- Changes per file across the 135 merges to main since 15 December: `result-workspace-view.mjs` 78, `pyplot-shell-browser.mjs` 67, `shell.css` 67, `application-shell.mjs` 66 and `result-workspace-contract.mjs` 54.
- Six busy files were missing from the shared list and are now on it: `plot-formatting.mjs`, `chart-legend-source.mjs`, `scatter-guides-view.mjs`, `tests/pyplot-result-workspace.test.js`, `tests/pyplot-application-design.test.js` and `scripts/pyplot-fixtures/scatterplot-browser.mjs`.

## First claims after approval

| Package | Branch | May write |
| --- | --- | --- |
| ML02 runtime test | `ml/ml02-runtime-spike` | `scripts/pyplot-ml-experiments/runtime/**`, `scripts/benchmark-pyplot-ml-runtime.mjs`, `tests/pyplot-ml-runtime-spike*.test.js` |
| ML03 design prototype | `ml/ml03-ux-prototype` | `scripts/pyplot-ml-experiments/ux/**`, `tests/pyplot-ml-ux-prototype*.test.js` |

The two do not overlap and can run at the same time. Both use synthetic data and stay out of the public site.

## Owner decisions

1. Accept this baseline by merging the pull request.
2. Approve `ML-GATE-R1` for ML02 and ML03.
3. After ML02 reports, accept the 22 records and decide on the exception.

All three are done. See the [owner decision record](ML_STUDIO_OWNER_DECISIONS.md).
