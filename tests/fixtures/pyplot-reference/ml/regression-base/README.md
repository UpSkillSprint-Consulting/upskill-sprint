# ML08: the base regression engine

Trains and scores the first regression models of ML Studio, in the browser. ML Studio is still switched off: nothing on the live page loads this, and the live list of features is empty.

ML08 comes in three parts. **This is Part 1, the engine.** Part 2 adds the other splits, target transforms and the uncertainty of the final test. Part 3 makes the Python files.

| File | What it does |
|---|---|
| `pyplot/core/ml/slices/regression-base/engine/methods.mjs` | What the methods are, what they can take, and what a job may cost |
| `engine.mjs` in the same folder | Gives the checked data to Python, and turns the answers into a result |
| `regression_base.py` in the same folder | Learns, predicts and scores, with scikit-learn |
| `feature.mjs` in the same folder | The entry for the list of features, with the proof for each way of running |
| `make_cases.mjs`, `cases.json` | Two made-up worksheets, ten questions, and the split that PyPlot planned |
| `make_reference.py`, `reference.json` | The answers, from plain numpy |
| `harness.mjs`, `base.worker.mjs`, `watch.mjs`, `sheets.mjs` | The test page, the worker for the checks, and the spy between the engine and Python |
| `evidence.json` | The results in Chromium and WebKit, tied to the code by a hash |

## What it can do

| Step | Settings |
|---|---|
| Fill blank numbers | Median or mean of the training rows |
| Put numbers on one scale | None |
| Blank categories | A category of their own |
| Categories to columns | Values with few rows can be counted together as rare |
| Baseline | Always the mean, or always the median |
| Linear regression | None |
| Ridge | The penalty, from 0.0001 to 1,000,000 |

Measures: RMSE, MAE and R². One fixed setting for each run; the search for the best one is ML15. Row weights are not supported.

## Rules it keeps

- **Everything is learned from training rows only,** again for each fold: fill values, scales, categories and the model. The browser check replaces every held-back target and predictor and gets the same scores, predictions, columns and messages.
- **The held-back rows are handed to Python only for the final test.** The run is built with the training rows and no others, each with its position in the worksheet, and asking for any other row is an error. Until the test, the held-back rows wait in the worker, outside Python. `watch.mjs` notes everything that crosses into Python, and the check `transfers` finds no held-back number there.
- **Nobody can tell what only the held-back rows have.** Categories are counted over the training rows, and every other one is simply "another". Names of columns follow from the training rows alone.
- **Steps may have any name.** Python uses names of its own, because some words, such as `steps` or `memory`, belong to the library.
- **A limit is not an amount.** The data holds 0.02 for a cell such as "<0.02". If the person chose half the limit, the engine halves it.
- **Refused before any training:** R² with a fold of equal values, numbers above 1e100, a column to be scaled whose values are less than 1e-140 apart, and a table that is too large. Without the second and third rule, the library would leave out such a column and still give a tidy result. Each fold checks its own training rows for the third rule again, and stops the run if they break it.
- **Scores are right at any size.** Errors are divided by a power of two before they are squared, so squares do not become 0 or infinite. A score that does not fit in a number is left out with the reason. It never turns into 0 or a perfect one. In a fold, that stops the run.
- **No two columns have the same name.** A name that is too long, or that could be mistaken for another, is cut and ends with the hash of the whole one.
- **No value of the worksheet in a message.** Any message of a library is replaced by a plain one.
- **Full tables only.** With sparse ones the library uses a solver that only comes close. The limit on the size is the same either way.

## What a result says by itself

Messages with counts, never with names or values: checked rows with a category that no training row had, number columns with only one value, and linear regression with at least as many columns as training rows.

## The numbers

`make_reference.py` writes out every formula and uses no scikit-learn. `cases.json` has blanks, values below a limit, a constant column, columns of very different size, rare values on both sides of the limit, categories that only the held-back rows have, values called "blank" and `Trial "A"`, and more columns than rows. Everything has to agree within 1e-9. The real differences are in `evidence.json`.

Nine more questions have targets of about 5e-198, 5e-158 and 5e99. Their reference scores are worked out with fractions of whole numbers, which have no smallest or largest number.

To make the files again:

```
node tests/fixtures/pyplot-reference/ml/regression-base/make_cases.mjs
python tests/fixtures/pyplot-reference/ml/regression-base/make_reference.py
node scripts/pyplot-ml-regression-engine-browser.mjs --out tests/fixtures/pyplot-reference/ml/regression-base/evidence.json
```

## Limits

- Only the grouped split is proved so far, and there are no Python files yet. So no method of this package may be switched on.
- All categories get a column, and the model has a constant as well. Linear regression then has many equally good solutions and takes the shortest one. Predictions for known categories do not depend on that choice. Its single coefficients do, and are not shown.
- A column is never left out by itself. A constant column stays in the list of columns and has no effect.
- **The size check before a run counts the categories of the whole worksheet, held-back rows included.** That estimate belongs to the shared foundation. So a category that only the held-back rows have can make a job that is close to the limit too large to start, and it makes the time and memory estimate a little higher. It tells nobody a value, and it never changes a model, a score or a name. The check of the real table, inside Python, counts training rows only.
- **Without the scaling step, a column that is very small beside the others can lose its effect.** Linear regression then leaves it out when it is about 1e16 times smaller than the largest one, and Ridge shrinks it as its penalty demands. There is no message. Scaling solves both.
- **Scaling takes a column for a constant one if its values agree in about the first 12 digits.** The library does this on purpose, because such differences are mostly rounding.
- The time and memory estimates are upper limits from two engines on one computer.
- The strict worker file in `pyplot/core/ml/runtime/` is left for ML10. Until then the checks use `base.worker.mjs`, which the test server offers in that folder under the same content policy.
- The site build leaves `regression_base.py` out, unless `PYPLOT_ML_RUNTIME_BUILD_ENABLED` is `true`. That switch is off.
- WebKit from Playwright is not Safari. ML jobs stay refused in Safari, and in every browser on iPhone and iPad.
