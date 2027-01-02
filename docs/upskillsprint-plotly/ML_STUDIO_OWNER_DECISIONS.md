# ML Studio: owner decisions

What the owner decided, where it was said, and what is still owed. The decisions are stored once, in `decisionRecords` in the [ledger](ML00_BLOCKER_LEDGER.json). The [dependency matrix](DEPENDENCY_MATRIX.json) holds status and order. This page explains both.

## Decisions

| Record | State | Decision | Said by the owner | Takes effect |
| --- | --- | --- | --- | --- |
| OD-1 | approved | ML02 and ML03 only: isolated synthetic prototypes, with no production route, real user data, deployment, or Phase 6 or 9 bypass. | 2026-12-29 14:38 Regina time, in the project conversation with Claude | In force. Recorded in the claims of #626 and #627, both merged |
| OD-2 | approved | 22 earlier records accepted, and three carried forward, as prerequisites for building ML Studio. It is not independent verification and not a visual or specialist signoff. | 2026-12-29 18:12 Regina time, in the project conversation with Claude | When pull request #628 is merged |
| OD-3 | approved | Entry to ML-GATE-P6 with the ML02 runtime: Pyodide with scikit-learn, desktop browsers only, with limits for slow models. | 2026-12-29 18:12 Regina time, in the project conversation with Claude | When pull request #628 is merged |
| OD-4 | approved | ML01 to ML10 may be built, switched off for users, before ten phase exits are accepted. It ends at ML-GATE-R5-ACTIVATION. | 2026-12-29 18:12 Regina time, in the project conversation with Claude | When pull request #628 is merged |
| OD-5 | approved | First release: Firefox is left out. Phones may view and edit a pipeline but not train a model. | 2026-12-29 18:12 Regina time, in the project conversation with Claude | When pull request #628 is merged |
| OD-6 | approved | The remaining risk in ML04-08 is accepted for the disabled ML04 foundation only, on five conditions: it is documented, ML Studio stays disabled, it stays tracked and is not marked as fixed, it is reviewed again before production activation, and no security policy is weakened. | 2026-12-30 20:45 Regina time, in the project conversation with Claude | When pull request #641 is merged |
| OD-7 | approved | ML jobs stay refused in Safari, and in every browser on iPhone and iPad, until real Safari has been tested with many repeated stops and the owner lifts this. | 2026-12-30 20:45 Regina time, in the project conversation with Claude | When pull request #641 is merged |
| OD-8 | approved | Entry to ML-GATE-P9: ML06 may connect ML Studio to the real worksheets, saved projects and results, switched off for users. On one condition: ML06 is built as four pull requests, one after another, each with its own independent audit before it is merged. | 2026-12-30 22:53 Regina time, in the project conversation with Claude | When pull request #642 is merged |

**Where the approval comes from.** The owner gave these approvals in a private conversation, which has no public link. Pull request [#628](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/628) records them; it is not proof of them. **Merging #628 is the owner's formal acceptance of OD-2 to OD-5.** Until then they authorize nothing. OD-1 was recorded in [#626](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/626) and #627, and both are merged. OD-6 and OD-7 are recorded in [#641](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/641), and merging it is their formal acceptance. OD-8 is recorded in [#642](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/642), in the same way.

## What each decision covers

Each record has a `type` and exact `authorizes` lists. The checker uses only those. The written description never grants anything.

| Record | Type | Covers exactly | Does not cover |
| --- | --- | --- | --- |
| OD-1 | `gate-approval` | `ML-GATE-R1`, for ML02 and ML03 | Production work, any exception, activation |
| OD-2 | `record-acceptance` | Accepts the 22 records. Carries 2A.14, 2A.15 and 2A.16 | Independent review, the visual signoff |
| OD-3 | `gate-approval` | `ML-GATE-P6` | Any other gate |
| OD-4 | `phase-exit-exception` | ML01 to ML10, ten phase exits, ending at `ML-GATE-R5-ACTIVATION` | ML11 and later, activation |
| OD-5 | `release-scope` | Nothing is authorized. It only narrows the first release | Activation |
| OD-6 | `risk-acceptance` | ML04-08, while ML Studio is disabled. Building on ML04 needs it for as long as ML04-08 is open | Any gate, `ML-GATE-P9` included, and activation. It does not settle ML04-08 there |
| OD-7 | `release-scope` | Nothing is authorized. It only narrows where ML jobs run | Activation |
| OD-8 | `gate-approval` | `ML-GATE-P9` | Any other gate, activation, Safari, the ML04-08 risk |

- **Right decision, right use.** A decision is refused if its type, package, phase, record, gate or end point does not match the use.
- **The matrix cannot widen a decision.** It may use less than the owner approved, never more.
- **Merged first.** A decision counts only when the pull request that records it is in the history of `main`.
- **Building is not activating.** Activation needs its own type, `activation-approval`. No such decision exists.

## Four different things

| | Meaning | Today |
| --- | --- | --- |
| Proposed decision | Recommended, not approved | Any decision without an approved record |
| Owner approval | The owner said yes, for the stated scope | OD-1 to OD-8 |
| Verified evidence | An independent reviewer confirmed an exact commit. Status `verified` | `ML-GATE-R3`. None of the 22 accepted records |
| Activation approval | The owner turns a feature on for users | **None. ML Studio is not authorized for users** |

## What may start

| Package or gate | Now | What it still needs |
| --- | --- | --- |
| ML00, ML01, ML02, ML03, ML04, `ML-GATE-P9`, ML06 | Done. Implemented, not verified | |
| `ML-GATE-R3` | Done. Verified by an independent reviewer | |
| ML05, ML07, ML08, ML09 | **May start,** one at a time | The owner names which one |
| ML10 | Blocked | ML05, ML07, ML08 and ML09 |
| ML11 and later | Blocked, even once ML10 is done | `ML-GATE-R6-DEVELOPMENT`, and accepted phase exits or a new exception |
| `ML-GATE-R5-ACTIVATION` | Blocked | ML10, every item under "Still owed", the open phase exits, and its own owner decision |

Check any of them after `git fetch`:

```
node scripts/pyplot-ml-eligibility.mjs ML07
```

It reads `main`, so an unmerged approval does not count. Anything missing, unknown, withdrawn or expired counts as a blocker.

## The exception (OD-4)

ML01 to ML10 may be built, switched off for users, before the exits of Phases 1, 2, 2A, 2B and 3 to 8 are accepted.

- It waives those ten phase exits and nothing else. Security, correctness, data integrity and independent review still apply.
- Every phase stays listed as a requirement and stays `proposed`.
- It ends at `ML-GATE-R5-ACTIVATION`.
- ML11 and later do not inherit it. `ML-GATE-R6-DEVELOPMENT` is a separate decision about building more. It does not wait for activation, and it never grants it.

## Still owed before activation

None of these holds up building ML01 to ML10.

| ID | Status | Remaining | How it closes |
| --- | --- | --- | --- |
| 2A.14 | proposed | Real Safari and hands-on screen-reader checks. | Recorded test results, then status verified. |
| 2A.15 | proposed | Hosted qualification of one exact commit, and calibrated performance budgets. | Recorded results for that commit, then status verified. |
| 2A.16 | proposed | Independent human approval of the specialist reviews. | Named independent reviewer, then status verified. |
| 2A.17 | proposed | The owner's visual signoff itself. Only its evidence is accepted. | Closes together with 2A-VISUAL. |
| 2A-VISUAL | externally-blocked | The owner looks at both finished screens and confirms them. | The owner's explicit signoff, recorded with a date and source. |
| 2B.08 | implemented | Human specialist review of the statistical foundation. Only the engineering work is accepted. | Named human specialist, then status verified. |
| ML04-08 | externally-blocked | Make sure that pyodide.asm.mjs is checked before any of its code runs, or review the accepted risk again. | A change that closes the gap, then status verified. Or a new owner decision made at activation. OD-6 does not count. |
| ML04-CSP | externally-blocked | Enforce the content policy on the PyPlot page, and check it on the live site with real sign-in. Today it is only reported. | Recorded results with the policy enforced, then status verified. |
| ML04-LICENCE | externally-blocked | A person reviews the licences of the bundled Python runtime. | Named human reviewer, then status verified. |
| ML06-CLOUD-HISTORY | externally-blocked | Let an older cloud revision, opened in a new visit, know about final tests that were run later. Until then, projects with ML results stay out of cloud storage. | A change that closes the gap, with the test named after it turned around, then status verified. |
| ML08-PYTHON-INTERVAL | externally-blocked | Give the Python files the interval of the final test that PyPlot shows, or the same reason why there is none. Until then, a file says nothing about how far its scores could be off. | A change that writes the interval into the script and the notebook, run for real and compared with PyPlot, then status verified. |

Accountable for all eleven: PyPlot qualification lead and owner. Each needs status `verified`. For 2A.14, 2A.15, 2A.17, 2A-VISUAL and ML04-08, the owner may instead record an `obligation-disposition` that names the item. **2A.16 and 2B.08 are independent reviews, so no decision can replace them.** Nor can one replace ML04-CSP, which ML04 itself requires, or ML04-LICENCE, nor ML06-CLOUD-HISTORY and ML08-PYTHON-INTERVAL, which need a real change.

## ML04 and its remaining risk (OD-6)

ML04 was merged in [#632](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/632) at `82e546e3` and corrected in [#640](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/640) at `9c6181c2`. It is implemented, not verified. Its [README](../../tests/fixtures/pyplot-reference/ml/runtime/README.md) holds the evidence.

**The risk.** The browser loads `pyodide.asm.mjs` with a dynamic import. **An import runs the file's top-level code before our integrity check is finished, and a check that comes afterwards cannot undo code that has already run.**

- The file is read and checked first. The browser then reads it again to run it. If the copy that runs is different, its top-level code has already run in the ML worker when the later check refuses it.
- If it was changed for only that one read, and only outside its main function, the later check does not notice it at all.
- Such code could act inside the ML worker and send requests to this site. The worker's content policy stops it from reaching other sites.
- To use this, someone must be able to change files that this site serves.

This description became more exact after the owner's message of 2026-12-30. Merging #641 accepts the risk as it is described here.

The README describes only the second point. ML04 owns that file, so it has to be corrected in the next ML04 change.

The owner accepted ML04-08 on five conditions:

1. The risk is documented.
2. ML Studio stays disabled.
3. The risk stays tracked and is not marked as fixed.
4. It is reviewed again before production activation.
5. No security policy is weakened.

If one of them no longer holds, OD-6 must be withdrawn. **The checker then blocks every package that builds on ML04.** The same happens if OD-6 is missing, replaced, incomplete, covers something else, or is not merged yet. ML00 records and repairs to ML04 itself stay possible. Once ML04-08 is independently verified as solved, OD-6 is no longer needed.

## ML06 in four pull requests (OD-8)

ML06 changes files that people use today, among them the ones that save projects. So it is built in four parts, one after another:

| | Pull request | What it holds |
| --- | --- | --- |
| 1 | Data and splits | Typed column projection from the real worksheet, row identity, duplicate handling before the split, split planner reuse, and the split-scoped read for the data profiler. |
| 2 | Saved results | Immutable evaluation ledger, result snapshots and one new outer schema version, tested against old projects. Restoring never trains or scores. |
| 3 | Charts and results | Feature manifest, result hooks, capability and execution-mode manifest, pipeline presets, chart selection and themes, the fixture dispatcher, and the ML04 Ridge probe through the real path. |
| 4 | Python export | The shared descriptor and assembler for .py and .ipynb files, also for a draft without results. Nothing is fitted or scored on download. |

- Each one is independently audited before it is merged. The next one starts only after that.
- ML06 stayed `proposed` until the fourth was merged.
- ML Studio stays disabled throughout.
- If ML04 is reopened, the approval of `ML-GATE-P9` waits until ML04 is finished again.

All four are merged, and ML06 is `implemented`. `ML-GATE-R3` confirmed that it works together with ML04. ML06 itself is not marked verified.

| | Pull request | Audited commit | Merged at |
| --- | --- | --- | --- |
| 1 | [#644](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/644) | `61f652ce` | `65bd7fd5` |
| 2 | [#645](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/645) | `ae4a2be3` | `e84d1b0d` |
| 3 | [#646](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/646) | `3ca46ea5` | `7853a15d` |
| 4 | [#648](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/648) | `c433fd99` | `ebde4ea7` |

Two things about the record of final tests stay on file, both explained in the [README](../../tests/fixtures/pyplot-reference/ml/foundation/README.md) of ML06:

- **`ML06-CLOUD-HISTORY` is open and blocks the release.** An older cloud revision does not know about later final tests. It does not hold up building while ML Studio is disabled, because the cloud publish function refuses every project with ML results.
- **`ML06-ORDINARY-HISTORY` is solved.** An ordinary project that becomes an ML project gets the record that the visit knows.

## ML08 in three pull requests

The owner chose ML08 as the next package on 2027-01-01, as three separately audited pull requests. This is a way of working and not a new approval: `ML-GATE-R3` and OD-4 already allow it.

| | Pull request | What it holds |
| --- | --- | --- |
| 1 | Engine | Baseline, linear regression and Ridge with filling, scaling and encoding learned from the training rows of each fold only. Budget check before a run, feature names, and the whole path through the real worker in Chromium and WebKit, against independent reference numbers. |
| 2 | Evaluation | Random, grouped, time-ordered and grouped time-ordered splits, each against its own reference. Target transforms, and the uncertainty of the final test or the reason why there is none. |
| 3 | Engine in Python | Scripts and notebooks for every model, step and split of this package, with and without a finished run, from CSV and Excel, run offline and compared with the reference numbers. |

- Each one is independently audited before it is merged. The next one starts only after that.
- ML08 stays `proposed` until the third is merged.
- ML08 builds the engine and no page. ML Studio stays disabled.
- **One shared file:** ML08 may also change `scripts/stage-public-site.mjs`, for one rule only. The build must not publish the engine's Python file while ML Studio is disabled. The file goes out only together with the ML runtime, with the same switch, `PYPLOT_ML_RUNTIME_BUILD_ENABLED`. The switch stays off.
- **Left for ML10:** the file that starts the ML worker with this engine. It has to be in `pyplot/core/ml/runtime/`, because only that folder has the strict content policy, and that folder is frozen for ML08. Until then the checks use a small worker of their own, under the same policy.

### One change in the shared Python export, before part 3

The shared export of ML06 cannot write this engine as Python. It refuses every target transform. It can score only with functions of the library, which call a model perfect when squares of tiny errors become 0 (`ML08-P1-01`). And it has no place for what the engine refuses, such as numbers above 1e100. So a downloaded file could say something else than PyPlot.

A prototype of part 3 showed that one addition is enough: **a package may bring short Python functions of its own, and a target transform may be written around the model.**

- **It comes as a pull request of its own, with nothing else in it,** and is independently audited and merged before part 3 starts.
- It is made under the claim of ML08, for exactly five files: `features.mjs`, `python-code.mjs` and `python-export.mjs` in `pyplot/core/ml/integration/`, the README of the foundation tests, and one new test file. Nothing else that is frozen may change, and no existing test may be weakened.
- **Why not under ML06:** ML06 would have to be recorded as unfinished again. That blocks ML05, ML07, ML08 and ML09, and the review in ML-GATE-R3, until it is recorded as finished once more.
- The record that marks ML08 as finished takes this permission away again.

### A second change in the shared Python export, for the audit of part 3

The independent audit of part 3 (#657) found two faults that only the shared export can mend. The owner allowed this on 2027-01-02, for exactly this change:

- **The baseline (`657-01`), in `python-export.mjs`.** It looks at no predictor in the browser. In a file the columns are prepared all the same, so they are listed as its features, and can stop it. From now on a package can say that a model reads no predictor, and the file then prepares none for it.
- **Repeated scores (`657-03`), in `python-source.mjs`.** A difference of up to 0.000001 always passes, so a recorded 0 passes for an error of 2e-200. RMSE and MAE have to be compared on the scale of the target. A recorded 0 may never pass without a word for an error that means something, also not for extremely small targets. The limit may become stricter, and never looser. R² is compared as before.

The rules are those of the first change: a pull request of its own with nothing else in it, an independent audit and a merge before part 3 goes on, and no weaker test. Its tests and its description go into the two other files that are already listed. `python-source.mjs` is the only new file in the permission, and it is for this change alone. The record that marks ML08 as finished takes it away with the others.

The owner also decided that the missing interval of the final test in the files is an outstanding requirement and not an accepted difference. It is `ML08-PYTHON-INTERVAL`, and it blocks the activation.

## The independent review (ML-GATE-R3)

**Result: PASS** on 2027-01-01, for commit `ff37e172026a14ca52583f0678b7fc23de184308`. No critical, high or medium finding. The reviewer was an AI system that did not build ML04 or ML06. The owner received its report and passed it on. SHA-256 of the report: `7cf6efd4d32db60a592e509cdb76ad87cff1ba21cccbbe35a66b436f5a9952e4`.

It ran the browser checks in Chromium and WebKit, the offline Python and notebook files, and all 1,589 tests. It worked out the reference numbers again by itself, made four attacks of its own, and switched off six safeguards. All attacks were refused, and all six were noticed.

| Observation | What was seen | What follows |
| --- | --- | --- |
| R3-01 | In WebKit, Python once broke off in the middle of the long run (`wrong-answers`). The job failed safely, the next one worked, and the check passed when repeated. | Nothing now, because ML jobs are refused in Safari (OD-7). It has to be looked at before OD-7 may be lifted. |
| R3-02 | The 44 files of `pyplot/core/ml/` are published with the site. No page loads them. | Nothing. They hold no data, and the ML runtime is not published. |

**Not covered by the review:**

- It used Python 3.13.5, and the exported files are tested with 3.14. The same checks passed with 3.14 on GitHub, for the same code ([run](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/53095663909)).
- It did not run the ten-minute job. That passed on GitHub too ([run](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/53095663958)).
- Real Safari, the live site and the real cloud storage were not tested.
- It is not the human specialist review that 2A.16 and 2B.08 ask for.

**Frozen for ML05, ML07, ML08 and ML09.** They use these parts and do not change them. A change needs its own ML01, ML04 or ML06 pull request with an independent audit. There is one exception, for six files and two changes, described in [One change in the shared Python export](#one-change-in-the-shared-python-export-before-part-3) and [A second change in the shared Python export](#a-second-change-in-the-shared-python-export-for-the-audit-of-part-3).

- the contracts of ML01 in `pyplot/core/ml/contracts/`
- the worker and its limits in `pyplot/core/ml/runtime/`
- worksheet data and splits in `pyplot/core/ml/data/` and `pyplot/core/ml/splits/`, and the `mlData` requests
- saved results in `pyplot/core/ml/persistence/`, with project version 80
- the list of features, the charts and the Python export in `pyplot/core/ml/integration/`. New methods and charts come in through its list, which ML10 fills

Layout, the choice of models and the look of pages are not frozen.

**This permits building, and not activation.** ML Studio stays disabled, and everything under "Still owed" is still owed.

## One package at a time, for now

Claims are meant to be enforced by GitHub. **They are not yet.** On 2026-12-30 GitHub refused to start every `pull_request_target` run of the claim workflow (`startup_failure`), no pull request had received the "ML Studio claim" status, and the rules for `main` required neither that status nor up-to-date branches. On 2027-01-01 the owner allowed `pull_request_target` for this one workflow. Since then it runs and publishes its status. The rules for `main` still require neither.

`ML-CLAIM-ENFORCEMENT` tracks this. Before two packages may be worked on at the same time, each condition needs evidence:

| Condition | What must be shown | Evidence |
| --- | --- | --- |
| `trusted-workflow` | The trusted claim-reporting workflow runs successfully when a pull request changes. | [Run on #649](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/53158503469) |
| `status-published` | The "ML Studio claim" status is seen on the newest commit of a pull request. | [Commit of #649](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/649/commits/dc8ee1b31d6b5f290aebe4b91bbb68f8ffbff8c2) |
| `status-required` | The rules for main require the "ML Studio claim" status. | None |
| `up-to-date` | The rules for main require branches to be up to date before merging. | None |

Until then, one explicitly authorized package at a time. Just before each merge, run this by hand:

```
node scripts/pyplot-ml-runtime-claims.mjs --pr NUMBER --before-merge
```

To ask whether a second package may start: `node scripts/pyplot-ml-eligibility.mjs ML05 --alongside ML06`. The checker knows only the packages it is told about. When all four have evidence and the requirement is marked verified, this limit ends by itself. It does not hold up the first package, and it is not part of activation.

## Phase 1 limits that stay in force

- **P1-PARSERS:** ML Studio adds no file formats and uses only data already in a worksheet.
- **P1-CAPACITY:** ML Studio stays within the current import and worksheet limits.
- **P1-CLOUD:** cloud workspaces stay off.
- **P1-PORTABLE:** portable workspace imports stay off.

P1-AUDIT, P1-107, P1-133, P1-188 and P1-226 belong to the Phase 1 exit. That exit needs its own owner decision at activation.

## First release (OD-5)

Desktop browsers only, each checked as the [runtime decision](../../scripts/pyplot-ml-experiments/runtime/RUNTIME_DECISION.md) requires. Firefox is left out. Phones may view and edit a pipeline but not train a model. Safari is untested and not yet supported: ML jobs are refused there, and in every browser on iPhone and iPad (OD-7).
