# Quantile360 first build

QR00–QR03 and the corresponding QR11 evidence start from main `74ca6f73`. Graph → Relationship Analysis → Quantile Regression Plot uses the shared scatter editor, paired measurement eligibility, statistical worker, result tabs, Graph Options and local-workspace authorization. The flat Graph toolbar exposes the same action.

## Method contract

| Field | Meaning | Default and validation |
| --- | --- | --- |
| `options.quantileRegression.method` | Registered analytical method inside `paired-alignment` | `regression.quantile.linear` |
| `options.quantileRegression.version` | Estimator and result contract | 1 |
| `options.quantileRegression.quantiles` | Ordered conditional quantiles | .05, .10, .25, .50, .75, .90, .95. Accept 1–24 distinct finite decimals strictly between zero and one. |
| `source` and `selection` | Pinned worksheet, distinct numeric X and Y, optional source-row interval | Existing paired measurement contract and exclusion policy |
| `result.quantileRegression` | Model rows, eligible count, method/version, crossing indicator and numerical tolerance | Fitted line endpoints, original-unit coefficients when representable, mean pinball loss, intercept-only baseline loss, in-sample pseudo-R¹, solver evaluations and a thin-tail flag. Failed models carry a reason. |

The unweighted model includes an intercept and minimizes mean pinball loss for each quantile independently. The deterministic JavaScript solver profiles out the intercept and brackets the minimum with the slope subgradient. It uses normalized working coordinates, yields through the existing worker checkpoint, and fits every eligible pair. Version 1 bounds work at 10,000 eligible rows and 70,000 row–quantile combinations, with no implicit sampling of the analytical data. The renderer independently samples markers when appropriate. A failed create, edit or refresh preserves existing valid results. Crossing estimates remain visible in their original order and are identified in the report.

Themes, marker and line styling, axis formatting, sizing, and PNG/SVG/JPEG exports use the shared chart services. The result exports the full paired worksheet data and a separate full-precision model CSV. The local workspace stores a versioned recipe pinned to the original source and reconstructs it with the same deterministic method. Workspaces containing this option use result schema 42. Older workspaces retain their original schema when this option is absent.

## Evidence and remaining gates

- The [reference fixture](../../tests/fixtures/pyplot-reference/quantile-regression-v1.json) contains independent scikit-learn/HiGHS objectives and base R objectives from exhaustive pair-supported lines. The checks compare objective values on heteroskedastic and tied data, where different coefficient pairs may minimize the same objective.
- The [focused test](../../tests/pyplot-quantile-regression.test.js) covers source eligibility, result validation, degeneracies, cancellation and pinned reconstruction. `PYPLOT_QUANTILE_REGRESSION_ONLY=1` runs the browser workflow for fitting, edit/discard, formatting, model CSV and save/reopen.
- QR04–QR10 and QR12–QR13 remain gated. The initial graph has no external runtime, weights, grouping, multi-predictor design, inference, holdout or CV, saved-model scoring, advanced exports, full Stat report or 15-panel dashboard. The model table reports in-sample fit quantities and provides no confidence intervals or p-values.
- Rollback can remove the new command while retaining the schema reader for saved workspaces. No persistence, portable import, account, network or release flags were enabled.
