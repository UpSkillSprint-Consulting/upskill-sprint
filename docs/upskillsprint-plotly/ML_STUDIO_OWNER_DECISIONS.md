# ML Studio: owner decisions

Decided by the repository owner on 2026-12-29, in the project conversation with Claude, and recorded in [pull request #628](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/628). Merging that pull request confirms this record.

| # | Decision | Effect |
| --- | --- | --- |
| 1 | `ML-GATE-R1` approved for ML02 and ML03 only | Both are merged (#626 and #627) and marked implemented |
| 2 | 22 earlier records accepted on their recorded evidence | 2A.01 to 2A.13, 2A.17 and 2B.01 to 2B.08 |
| 3 | ML02 runtime result approved | Pyodide 314.0.8 with scikit-learn 1.8.0, on desktop browsers only, with limits for slow models |
| 4 | Limited exception for ten phase exits | ML01 to ML10 may be built now, switched off for users |
| 5 | First release scope | Firefox is left out. Phones may view and edit a pipeline but not train a model |

`ML-GATE-P6` is therefore met, and **ML01 may start**. `ML-GATE-P9` stays closed until ML04 is done.

## The exception

ML01 to ML10 may be built, default-off, before the exits of Phases 1, 2, 2A, 2B and 3 to 8 are accepted.

1. ML Studio stays within the current import, capacity and access limits. Cloud and portable imports stay off.
2. Security, correctness and data-integrity checks are not waived.
3. 2A.14, 2A.15 and 2A.16 are carried forward. They must be finished, or decided again, at `ML-GATE-R5-ACTIVATION`.
4. It covers ML01 to ML10 only and ends at that gate. ML11 and later need a new decision.

The matrix still lists every phase as a requirement, and each phase stays `proposed`. The exception is a separate `phaseExitException` entry on the two gates, and a test checks its limits.

## What this does not decide

- **Visual signoff.** Accepting 2A.17 covers its evidence only. Its status and gate `2A-VISUAL` are unchanged until the owner confirms the two screens directly.
- **Independent verification.** Accepted records are `implemented`, not `verified`.
- **Safari.** It is untested. It needs the checks in the [runtime decision](../../scripts/pyplot-ml-experiments/runtime/RUNTIME_DECISION.md) before it is supported.
- **Activation, deployment or real user data.** Nothing is switched on.
