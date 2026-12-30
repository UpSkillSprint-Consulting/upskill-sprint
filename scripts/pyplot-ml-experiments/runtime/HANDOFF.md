# ML02 and ML03: handoff to the integration owner

What the two prototypes leave for production, and which package owns it. Numbers come from [RUNTIME_DECISION.md](RUNTIME_DECISION.md). Nothing here is approved for production: ML01 stays blocked behind `ML-GATE-P6`.

## Requirements by package

| Requirement | Why | Package |
|---|---|---|
| Fixed list of worker actions, with a checked shape for every request and answer | The prototype refuses unknown actions but does not check the rest of a message | ML01 defines, ML04 builds |
| Each answer carries its runtime number and request number. The page refuses any that do not match an open request | Tested here with forged answers | ML01, ML04 |
| Content policy on both the page and the worker, report-only first, with these probes and controls run against it | WebKit's worker blocks correctly but sends no violation event, so report-only mode cannot be trusted there. Test by outcome | ML04 |
| Load the runtime on first use, keep it, and show that it is starting | Each start took 9 to 14 seconds, even from cache | ML04 |
| Decide between published packages and the larger precompiled ones, measured on a real network | 21.6 MB against 29.2 MB | ML04 |
| Stop a job, wait for the old worker to go idle, then start the next | Chromium kept a stopped worker running for about 2.5 seconds | ML04 |
| Memory limits, worker recycling and recovery from running out | See "Memory" in the decision record | ML04 |
| Time estimates that adjust, and warnings before long searches | See "Time estimate" | ML04 for one fit, ML15 for searches |
| Input sent as typed columns, with row identity, a count and a checksum confirmed by the worker | The prototype checks size and sum only | ML01, ML06 |
| Test fixtures that store input values, not formulas | A last-digit difference in sine changed tree models | ML04, then every model package |
| Every preparation step fitted inside each fold | Not tested here | ML08, ML11.05 to ML11.07 |
| Splits that keep groups whole and respect time order together | The interface offers it. Only plain grouped folds ran here | ML08, reused by ML13 to ML16 |
| Saved evaluation ledger with real experiment and split identities, written once | The prototype's list is lost when the page closes | ML01, ML06, shown by ML09 |
| Which measures and weights each model supports, from one capability record | The interface knows one case: no log loss for the support vector machine | ML01, then each model package |
| Row weights passed to fitting and to the measure. Missing or negative weights refused | Interface only | ML08, ML13 |
| SHAP method chosen per model, with limits on background rows, explained rows and time | Costs differ by a factor of thousands | ML19. ML20 for models with no fast method |
| SHAP for two or more classes, and values traced back through encoding, selection and PCA | Not tested here | ML19, with ML13, ML14 and ML11.07 |
| Python export pinned to exact versions. Model files only where safe, and never opened from an import | Not tested here | ML18 |
| Browser results compared with ordinary Python for every model, row by row | Method and limits are in `compare.mjs` | ML04 probe, then every model package. ML21 across packages |
| Licence review, including libraries compiled into numpy and scipy, and a record of where each file came from | `assets.lock.json` has sources, hashes and main licences | ML04 |
| Safari, Firefox, phones, low-memory computers and slow networks | None tested | ML04 for desktop, `ML-GATE-R3`, then ML21 for the rest |

Two of these have no clear owner in the plan today: **Firefox** and **phone support**. The integration owner should assign them or rule them out for the first release.

## Proposed changes to shared files

These files are outside both packages' allowed writes, so nothing was changed. Apply this only after both pull requests are merged.

**`docs/upskillsprint-plotly/MASTER_REQUIREMENTS.json`**, add to `evidence`:

```json
"mlStudioRuntime": "scripts/pyplot-ml-experiments/runtime/RUNTIME_DECISION.md",
"mlStudioHandoff": "scripts/pyplot-ml-experiments/runtime/HANDOFF.md",
"mlStudioUxPrototype": "scripts/pyplot-ml-experiments/ux/README.md"
```

**`docs/upskillsprint-plotly/DEPENDENCY_MATRIX.json`**:

| Record | Field | New value |
|---|---|---|
| `ML-GATE-R1` | `status` | `implemented` |
| `ML-GATE-R1` | `ownerDisposition` | `Approved by the owner on 2026-12-29 for ML02 and ML03 only: isolated synthetic prototypes, with no production route, real user data, deployment, or Phase 6 or 9 bypass.` |
| `ML02` | `status` | `implemented` |
| `ML02` | `evidence` | add `mlStudioRuntime` and `mlStudioHandoff` |
| `ML03` | `status` | `implemented` |
| `ML03` | `evidence` | add `mlStudioUxPrototype` |

`implemented` and not `verified`, because `verified` needs independent evidence for an exact commit. No other gate changes. In particular, `ML-GATE-P6` and ML01 stay `proposed`.
