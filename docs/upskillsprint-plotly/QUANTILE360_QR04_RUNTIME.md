# Quantile360 QR04 runtime qualification

Status is in progress. This package starts from the verified first-slice commit `2249a63ab3e93c52fdb505010156c4173238b039` on PR #540. It adds qualification evidence and leaves the production method, saved workspace format, and feature flags unchanged.

All five first-slice CI workflows passed. The baseline comparison recorded 173 existing failures on main and 173 on the candidate with no new failures. Its green status qualifies the difference against main, not a clean result across the full site suite.

## Runtime decision

| Candidate | Evidence in this package | Disposition |
| --- | --- | --- |
| Existing native JavaScript worker, `regression.quantile.linear` version 1 | Synthetic reference comparison through the existing worker, Chrome and WebKit timing, bounded requests, cancellation recovery and off-origin request check | Retain the first-slice bivariate, unweighted estimator. The same pinned model recipe is reconstructed by the same worker. |
| CPython 3.14.6 with NumPy 2.4.6, SciPy 1.18.0 and scikit-learn 1.9.0 | Pinned offline reference generator. The inspected API uses `QuantileRegressor` with `alpha=0` and HiGHS. | Test reference only. There is no Python process or package loader in the application. |
| statsmodels 0.14.6 | Versioned `QuantReg.fit` parameter inventory for later inference evaluation | The estimator, covariance options and uncertainty results require a separate numerical qualification before any UI is enabled. |
| Pyodide 314.0.8 | Published package inventory identifies SciPy 1.18.0, scikit-learn 1.8.0 and statsmodels 0.14.6 | Optional candidate. Package availability does not demonstrate an operational solver or compatibility with the offline reference versions. |

Official references cover [the scikit-learn estimator](https://scikit-learn.org/1.9/modules/generated/sklearn.linear_model.QuantileRegressor.html), [SciPy HiGHS](https://docs.scipy.org/doc/scipy-1.18.0/reference/optimize.linprog-highs.html), [statsmodels QuantReg 0.14.6](https://www.statsmodels.org/v0.14.6/generated/statsmodels.regression.quantile_regression.QuantReg.fit.html), and [the pinned Pyodide package inventory](https://pyodide.org/en/314.0.8/usage/packages-in-pyodide.html). The offline generator checks the exact installed versions before writing evidence.

The version 1 request still accepts the explicit model method, version, and quantiles. Unsupported backend, solver, weights, grouping and unapproved options stop at validation. There is no fallback to a different engine. Future adapters must use the same pinned worksheet roles, authorize jobs through the same boundary, identify the resolved engine in the result, and fail explicitly when unavailable. Training, inference, validation and prediction state need separate versioned keys if those stages are added.

## Reproduce the evidence

The reference generator uses 480 synthetic rows with independent data and split seeds. It fits the seven quantiles on 336 rows and evaluates pinball loss on those rows and the 144 reserved rows. The test independently recreates the input and row membership, matches their binary hash, and submits the training rows through the existing statistical worker service. It compares both losses to the offline reference within `1e-8` absolute error. No holdout options or predictions are introduced in the application.

```text
python scripts/generate-pyplot-quantile-runtime-reference.py tests/fixtures/pyplot-reference/quantile-runtime-v1.json
node --test tests/pyplot-quantile-runtime-reference.test.js
node scripts/benchmark-pyplot-quantile-runtime.mjs
```

The benchmark runs against the real local dataset worker in Chromium and WebKit. Set `PYPLOT_CHROMIUM_CHANNEL=chrome` to use an installed Chrome instead of bundled Chromium. It measures cold registration, first fit and repeat fit with 480 and 10,000 eligible rows, verifies identical repeated fits, checks cancellation and subsequent worker recovery, and expects an explicit resource-limit rejection at 10,001 eligible rows. Requests outside the local test origin are blocked and counted. Numbers are environment-specific observations. They are not production latency or memory acceptance thresholds.

On Windows x64 with an Intel Core 7 240H, the first-slice worker gave these observations for seven quantiles. Timings are milliseconds.

| Browser | Eligible rows | Cold registration | First fit | Repeat fit |
| --- | ---: | ---: | ---: | ---: |
| Chrome 159.0.8154.112 | 480 | 161 | 39 | 29 |
| Chrome 159.0.8154.112 | 10,000 | 128 | 651 | 627 |
| WebKit 26.0 | 480 | 141 | 123 | 113 |
| WebKit 26.0 | 10,000 | 143 | 859 | 856 |

Both runs verified identical repeat fits, cancellation after a worker progress event and recovery on the same worker, rejected 10,001 eligible rows, and observed zero off-origin requests.

## Gates before QR05

- The project dependency register still records Phase 6 as proposed. This package does not close that gate.
- A general multivariable adapter must be selected and independently qualified on rank-deficient designs, multiple optima, scaled inputs, weights if enabled, convergence failures, and real browser resource budgets. Its output cannot be inferred from the success of the current bivariate solver.
- Any optional runtime distribution needs a pinned dependency inventory, license and vulnerability review, local asset and network policy review, cold/warm and memory qualification, and an authorization and cancellation audit. No runtime or dependency has been added to the site by this package.
- Inference, validation UI, saved-model scoring and the Quantile360 dashboard remain subsequent packages. No account, cloud or deployment configuration changes are included.
