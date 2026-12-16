# Phase 2B.08 foundation qualification

The engineering audit started at `620a9085247a6b5f09ae0330961d90620baef11a` against main `99826ba813c9d118aee6ce4f18bb6aaefc68f3c8`. [PR #474](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/474) records the checked remediation head, run links, measured results, and outstanding qualifications.

| Specialty | Scope and finding |
| --- | --- |
| Software architecture | The reference consumer uses the authorized worker, shared profile validation, and existing Results and persistence contracts. The public method schema remains versioned independently from the result-workspace schema. |
| Frontend engineering | Histogram input, results navigation, editing in place, and rendering disposal are covered by the workspace browser suite. |
| Backend and database | The isolated cloud fixture exercises consent, competing revisions, rejected saves, retries, and account boundaries. Its second-tab interaction now explicitly brings the page to the foreground and waits for the Workspaces panel before connecting. |
| Data engineering | Review covered dataset and version pins, numeric role constraints, row selection, missing data, and dependency closure for selected archive exports. |
| Data science | Paired data preserve complete-case source positions and order. Histogram coverage includes exact count conservation and fixed or automatic binning. |
| Applied statistics | The independent reference compares method-specific fields and tolerances, including ties, extreme values, signed zeros, and near-constant observations. The optimized histogram uses the existing interval and count implementation. |
| Quality engineering | The dependency register links the phase to this audit. The full regression workflow compares test fingerprints with the current main commit. |
| UI and UX | The integrated check covers editable settings, restored tabs and chart preferences, valid fallback output, and the 320 px workspace. |
| Accessibility | The histogram exposes its interval table and provenance alongside the chart. The browser check runs scoped axe scans on the restored result views. |
| Security | Reviewed request field validation, authorization-bound worker calls, stale-result handling, and fail-closed imports. |
| Privacy and governance | The tests use synthetic data. New output remains local unless the user invokes an existing export or separately configured persistence path. |
| Performance | A histogram had been calculating unused moments, quantiles, and deviations. The worker now classifies rows, sorts the eligible values once, and invokes the existing bin algorithm. The shell captures exact dense-point rendering, purge behavior, and virtual worksheet scrolling. |
| QA | Native tests cover mixed schema archives, malformed snapshots, source pins, failed edits and refresh, and matching both histogram execution paths. The shell fixture covers the compatible export. |
| Educational technology | The result reports the source revision, the method, and included and excluded observations. The interval table provides a readable check against the chart. |
| Release engineering | The workspace browser job checks out the exact PR head and saves its identity with the browser log. A separate workflow compares that type of candidate with current main. |
| Maintainability | The two histogram consumers reuse one binning implementation and the existing profile registry. The optimization is internal to the worker. |
| End-user workflow | The browser replay covers sample import, histogram creation, local save, reopen, edit, and save again. |

The audit covers engineering and automated qualification. Human specialist review and release acceptance require their own recorded evidence under the roadmap. Production activation remains a separate decision.

## Histogram performance

Five measured trials after warmup, on the same Windows host with Node 24.24.0. The test alternated the original and remediated worker order, using 80 bins and the same synthetic measurements and missing values. The outputs agreed exactly, including warnings, provenance (apart from the request’s generated identifiers), and all bin boundaries and counts. Timings are for in-process worker execution and exclude registration.

| Rows | Original median / max | Remediated median / max |
| --- | ---: | ---: |
| 100,000 | 35.3 / 40.2 ms | 16.0 / 17.8 ms |
| 500,000 | 157.4 / 169.8 ms | 74.0 / 76.2 ms |
