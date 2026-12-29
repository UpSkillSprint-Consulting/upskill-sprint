# ML02: runtime decision record

Measured on 2026-12-29 with synthetic data and local files. No production file, route or real data was used.

## Recommendation

**Pyodide 314.0.8 with scikit-learn 1.8.0 is suitable for ML Studio on desktop browsers, with limits on slow models.** It runs in its own worker in both engines and gives the same answers as ordinary Python.

Three conditions should go into ML01 and ML04:

1. **Load it only when someone runs a model, and keep it running.** Every start takes 10 to 14 seconds, even with the files cached.
2. **Limit work by model, not only by rows.** At 10,000 rows, one random forest fit takes about 27 to 33 seconds. Trying 20 combinations over 5 folds would take roughly 45 to 55 minutes.
3. **Update the time estimate while the job runs.** The first estimate was not reliably within a factor of two.

## Setup

- Chromium 159.0.8154.112 through Playwright, and WebKitGTK 2.52.6 through its own driver. WebKitGTK uses Safari's engine but is not Safari.
- Linux, 2 cores, Intel(R) Xeon(R) Processor @ 2.60GHz. Expect different times on other computers.
- Reference: ordinary Python 3.13.18 with the same numpy, scipy, scikit-learn and SHAP versions.
- Content policy: `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'`

## Checks

| Check | Chromium | WebKit |
|---|---|---|
| Runs in a separate worker under the policy above | Yes | Yes |
| `eval` and outside requests blocked | Yes | Yes |
| First start | 11.3 s | 14.0 s |
| Restart with cached files, 3 times | 10.2 to 11.7 s | 13.0 to 13.9 s |
| Largest difference from ordinary Python, 34 cases | 3e-15 | 3e-15 |
| Stop acknowledged during a fit (limit 250 ms) | 0.1 ms | under 1 ms |
| Ready again after a stop | 14.0 s | 13.3 s |
| Missing or damaged file refused, running copy unharmed | Yes | Yes |
| 10,000 × 30 values sent and received intact | 4 ms | 21 ms |
| Job longer than 10 minutes | 620 s, 868 fits | 620 s, 935 fits |
| Longest page stall during any fit | 14 ms | 17 ms |
| Python memory: after start / after all fits / with SHAP | 113 / 413 / 413 MB | 113 / 413 / 413 MB |
| Peak memory of the page process | 932 MB | 1308 MB |

Python memory grows and does not shrink until the worker is replaced. The page peak includes moments when two runtimes were open for the file checks.

## Time for one fit

Seconds, middle value, Chromium / WebKit. 80% of the rows train the model. There are 26 numeric and 4 category columns, which become 50.

| Amounts | 480 rows | 2,000 rows | 10,000 rows |
|---|---|---|---|
| Ridge | 0.02 / 0.02 | 0.03 / 0.03 | 0.11 / 0.17 |
| Histogram gradient boosting | 0.29 / 0.30 | 0.76 / 0.75 | 1.21 / 1.17 |
| Gradient boosting | 0.53 / 0.51 | 1.79 / 1.87 | 9.06 / 11.09 |
| Random forest, 100 trees | 1.32 / 1.30 | 4.99 / 5.03 | 26.77 / 33.06 |
| Support vector regression | 0.04 / 0.06 | 0.43 / 0.76 | 10.99 / 20.59 |
| Neural network, 100 units, 50 rounds | 0.33 / 0.34 | 2.07 / 1.40 | 8.47 / 6.26 |

| Classes | 2,000 rows, 2 classes | 2,000 rows, 5 classes | 10,000 rows, 2 classes |
|---|---|---|---|
| Logistic regression | 0.04 / 0.02 | 0.08 / 0.07 | 0.11 / 0.09 |
| Histogram gradient boosting | 1.15 / 0.69 | 3.54 / 3.26 | 1.69 / 1.18 |
| Random forest, 100 trees | 0.84 / 0.82 | 0.99 / 0.95 | 3.87 / 3.90 |

- The slowest cases ran only once or twice. `results.json` gives the number of runs, and the 95th percentile where there were at least 20.
- With 420 columns, Ridge took 536 ms on a full table and 32 ms on a sparse one in Chromium. Keep category columns sparse where the model allows it.

## Time for explanations (SHAP 0.54.1)

| Seconds | Chromium | WebKit |
|---|---|---|
| Ridge, 200 rows | 0.01 | 0.01 |
| Histogram gradient boosting, 200 rows | 0.47 | 1.16 |
| Random forest, 200 rows | 20.59 | 53.84 |
| Support vector regression, 5 rows | 15.47 | 19.52 |

SHAP works in both engines without numba, and its values add up to the prediction. Models without a fast method need tight row limits.

## Time estimate

Estimate divided by real time at 10,000 rows, from two small fits. The target is 0.5 to 2.

| Model | Chromium | WebKit |
|---|---|---|
| Ridge | 0.27 | 0.64 |
| Histogram gradient boosting | 0.86 | 5.11 |
| Gradient boosting | 0.92 | 0.86 |
| Random forest, 100 trees | 1.7 | 0.74 |
| Support vector regression | 1.95 | 0.94 |
| Neural network, 100 units, 50 rounds | 1.03 | 0.5 |

**Not met.** Three of 12 fall outside: Ridge in Chromium (a fit of under 0.2 seconds), histogram gradient boosting in WebKit, and the neural network in WebKit, just under 0.5. Show a range, then correct it after the first real fold.

## Download size

| Files | As published | As packed here |
|---|---|---|
| Python itself | 13.5 MB | 13.5 MB |
| numpy, scipy, scikit-learn | 21.6 MB | 29.2 MB |
| SHAP and what it needs | 5.6 MB | 10.4 MB |

Packing adds compiled Python. In one test in Node it cut the import from 8.1 to 2.9 seconds. The packed files are reproducible: two builds gave the same hash. ML04 should decide whether the larger download is worth it, and measure it on a normal connection. Local files hide download time.

## Methods

| Supported by this test | Not tested | Not available in this release |
|---|---|---|
| Ridge, logistic regression, gradient boosting (both kinds), random forest, support vector regression, neural network, one-hot encoding, median fill, standardizing, grouped folds, SHAP | xgboost and lightgbm (included in the release), other scikit-learn models, PCA and feature selection | numba, optuna, catboost, more than one processor core per runtime |

## Things to know

- **Stopping loses the runtime.** A fit can only be stopped by ending its worker, so the next run waits for a restart. Stopping between fits would avoid this, but was not tested.
- **Tiny input differences can change tree models.** Sine differs in its last digit between builds. That alone moved random forest scores by up to about 0.3% in an early run. With identical input, the answers matched. ML04 fixtures should store input values, not formulas.

## Not covered

- Safari, Firefox, phones and tablets. Do not offer ML Studio on phones until memory is tested there.
- The production content policy and a real network.
- Running out of memory on purpose, and worksheets above 10,000 rows.
- A legal review. `assets.lock.json` lists each package's main licence, but not the libraries compiled into numpy and scipy.

## Repeat it

```
node scripts/pyplot-ml-experiments/runtime/build-bundle.mjs
node scripts/benchmark-pyplot-ml-runtime.mjs --endurance 620 --out results.json
```

Files are downloaded into `.assets/`, checked against `assets.lock.json` and never committed. WebKitGTK needs `WebKitWebDriver`. Set `PYPLOT_WEBKIT_DRIVER=playwright` to use Playwright's WebKit instead; that route has not been run. `make_reference.py` rebuilds the reference.
