# ML08: the base regression engine

Trains and scores the first regression models of ML Studio, in the browser. ML Studio is still switched off: nothing on the live page loads this, and the live list of features is empty.

ML08 comes in three parts: the engine, the evaluation (every split, target transforms, and the uncertainty of the final test), and the Python files. **All three are here.**

| File | What it does |
|---|---|
| `pyplot/core/ml/slices/regression-base/engine/methods.mjs` | What the methods are, what they can take, and what a job may cost |
| `engine.mjs` in the same folder | Gives the checked data to Python, and turns the answers into a result |
| `regression_base.py` in the same folder | Learns, predicts and scores, with scikit-learn |
| `uncertainty.mjs` in the same folder | How far a final test score could be off, from the saved predictions |
| `python.mjs` in the same folder | The same methods for the Python files that a person downloads |
| `feature.mjs` in the same folder | The entry for the list of features, with the proof for each way of running |
| `make_cases.mjs`, `cases.json` | Two made-up worksheets, ten questions, and the split that PyPlot planned |
| `make_reference.py`, `reference.json` | The answers, from plain numpy |
| `evaluation.json`, `make_evaluation.py`, `evaluation-reference.json` | The same for every split, the target transforms and the intervals |
| `make_coverage.py`, `coverage.json` | How often the intervals really hold the true score |
| `harness.mjs`, `base.worker.mjs`, `watch.mjs`, `sheets.mjs` | The test page, the worker for the checks, and the spy between the engine and Python |
| `evidence.json` | The results in Chromium and WebKit, tied to the code by a hash |
| `python-evidence.json` | The same for the Python files, from `scripts/pyplot-ml-regression-engine-python.mjs` |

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
| Logarithm of the target | `target-log` for targets above 0, `target-log1p` (of 1 + the target) for targets above -1 |

Splits: grouped, in time order, grouped in time order, and random if the person confirms that the rows are independent. Time order can have a gap.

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

## Target transforms

The model learns the logarithm, and every prediction is turned back before it is scored. So scores and predictions are always in the unit of the worksheet. A prediction is then a typical value, usually lower than the average of such rows. Every such result says so. Nothing corrects for it.

A training target outside the allowed range is refused before training. A held-back one is not looked at: saying anything about it would tell something about the final test.

A very low logarithm is turned back into the limit itself: exp(-1000) gives 0, and expm1(-40) gives -1. The target can come close to the limit, but never reach it, so the run stops with a plain message, as it does when a prediction is too large for a number. In a final test that means no score, and the test counts as used. Without a transform, 0 and negative predictions are ordinary ones.

## How far a final test score could be off

`finalTestUncertainty` gives a 95% interval for RMSE, MAE and R², or the reason why there is none. It needs the finished result, the data and the split of that run, and the record of final tests in the project.

**It answers only for the original result.** Before any answer, also one that gives only reasons, the contracts prove that the split is the original one and keeps its rules, that there is exactly one prediction for each held-back row, that each actual value is the one in the worksheet, that the scores follow from the predictions, and that the record of final tests holds the hash of exactly this result. Only somebody who rewrites that record too could get past this, because it is not signed. It uses the saved predictions only, so nothing is trained or scored, and the same result always gives the same interval. That is why it is not stored: the result contract has no field for it, and needs none.

**How:** whole groups are drawn again 1,999 times, or single rows after a random split, or sets of repeated rows that were kept together. Each draw is compared with its own variation, on a logarithmic scale (a bootstrap-t).

**How good:** `make_coverage.py` makes 2,000 final tests with a known true score for each line. This is how often the interval held the true RMSE, for 10 to 100 rows or groups:

| Errors | Drawn | 10 | 20 | 30 | 50 | 100 |
|---|---|---|---|---|---|---|
| Normal | Rows | 93% | 94% | 95% | 95% | 94% |
| Normal | Groups of 5 | 93% | 94% | 94% | 94% | 94% |
| Heavy tails | Rows | 87% | 88% | 91% | 91% | 92% |
| Heavy tails | Groups of 5 | 89% | 92% | 91% | 91% | 92% |
| Lopsided | Rows | 70% | 79% | 83% | 89% | 93% |
| Lopsided | Groups of 5 | 83% | 85% | 88% | 90% | 92% |

The usual percentile intervals do worse in every line, which is why they are not used. MAE and R² come closer to 95% than RMSE in nearly every line. **95% is the nominal level. With very lopsided errors the real share can be substantially lower**, unless there are many groups. Every interval comes with a note that says so.

**Groups have to be independent of each other.** The drawing keeps each group whole, and treats one group as telling nothing about the next. Groups that share a cause, such as the same week, the same supplier or the same campaign, make the interval look too sure. The same goes for single rows after a random split.

**No interval** is given:

- After a split in time order. The held-back rows are one later period, and rows that are close in time are often alike.
- With fewer than 20 groups, or if a few large groups count for most of the rows.
- If the predictions have no error, the errors are all alike, or the score itself could not be worked out.

An interval is about this one trained model on new rows of the same kind. It is not a range for a single prediction, and the spread of the fold scores is not an interval either.

## Python files

The shared exporter of ML06 writes the script and the notebook, and `python.mjs` says how each method of this package looks in them. Nothing of the engine in the browser is needed, and neither is a finished run.

- **The same library and the same settings** as in the browser: each model, filling, scaling, encoding, target transform, measure and split.
- **The same refusals in the same words.** A file brings short functions of its own for that. It also scores as the engine does, because the functions of the library call a model perfect when squares of tiny errors become 0.
- **No word stands in for a blank category.** The encoder gives blank cells a column of their own, so a value called "Missing" or "nan" is an ordinary one.
- **Each feature has a name that no other one has.** It holds the place of its column in the settings, so two columns with the same header stay apart. Values are in quotes: a real value called `infrequent_sklearn`, which is the library's name for the rare values together, is not mistaken for them. The list has the features of the browser. Only the values of one column come in the order of the alphabet and not in that of the worksheet.
- **The baseline looks at no predictor.** The file prepares none for it, and lists no feature.
- **A prediction that is not a number stops the file,** in a fold and in the final test, before anything is scored or saved.
- **The final test is off in every file.** PyPlot does not learn about one that is run there.

The check runs each of the 47 questions four times, without a network: as a script from CSV and as a notebook from Excel, each untrained and as a repeat of a finished run. (Repeats with very small or large targets use CSV in the notebook too, because the program that writes the test workbooks keeps only 16 digits.) All have to agree with the plain numpy answers within 1e-9. It compares each refusal with the stored answer of the browser, and a repeat stops if a score or a cell was changed. The finished runs are made from the plain numpy answers, which the browser agrees with.

**Where a file differs from PyPlot:**

- **It gives no interval for the final test.** That is worked out in PyPlot only. This is not an accepted difference: `ML08-PYTHON-INTERVAL` is an outstanding requirement, and blocks the activation of ML Studio.
- The browser looks at all training rows before it trains, and a file looks at them fold by fold. If one training row holds a number above 1e100, both stop, but the file can say that a prediction is not a number.
- If a fold has no score, it says only that no combination has one, and not why.
- It has no limit on the size of the table. That limit protects the browser.

**How close a repeated score has to be:** within one millionth of its size. RMSE and MAE are errors in the unit of the target. If a fit is nearly perfect, only rounding is left of them, and that can differ between two computers by much more than a millionth of itself. So differences up to 1e-11 of the largest number that was scored are taken as rounding, and never more than 0.000001. The file prints both numbers then, so a 0 never passes for an error without a word. The largest difference seen in the 94 repeats was about 1e-12. R² has no unit, and 0.000001 is always allowed.

## The numbers

`make_reference.py` writes out every formula and uses no scikit-learn. `cases.json` has blanks, values below a limit, a constant column, columns of very different size, rare values on both sides of the limit, categories that only the held-back rows have, values called "blank" and `Trial "A"`, and more columns than rows. Everything has to agree within 1e-9. The real differences are in `evidence.json`.

Nine more questions have targets of about 5e-198, 5e-158 and 5e99. Their reference scores are worked out with fractions of whole numbers, which have no smallest or largest number.

`make_evaluation.py` first proves from the worksheet alone that each planned split keeps its rules: groups and repeats stay whole, training ends before the scored period starts, less the gap, and every row that is left out has a reason. Then it works out scores and intervals, also with its own copy of the random numbers.

To make the files again:

```
node tests/fixtures/pyplot-reference/ml/regression-base/make_cases.mjs
python tests/fixtures/pyplot-reference/ml/regression-base/make_reference.py
python tests/fixtures/pyplot-reference/ml/regression-base/make_evaluation.py
python tests/fixtures/pyplot-reference/ml/regression-base/make_coverage.py
node scripts/pyplot-ml-regression-engine-browser.mjs --out tests/fixtures/pyplot-reference/ml/regression-base/evidence.json
node scripts/pyplot-ml-regression-engine-python.mjs --python PYTHON --notebook PYTHON --out tests/fixtures/pyplot-reference/ml/regression-base/python-evidence.json
```

## Limits

- Nothing of this package is switched on. ML09 brings its pages and charts, and ML10 puts it into the product.
- A random split and a split in time order trust the person that no two rows belong together. Only the grouped ones keep groups whole.
- All categories get a column, and the model has a constant as well. Linear regression then has many equally good solutions and takes the shortest one. Predictions for known categories do not depend on that choice. Its single coefficients do, and are not shown.
- A column is never left out by itself. A constant column stays in the list of columns and has no effect.
- **The size check before a run counts the categories of the whole worksheet, held-back rows included.** That estimate belongs to the shared foundation. So a category that only the held-back rows have can make a job that is close to the limit too large to start, and it makes the time and memory estimate a little higher. It tells nobody a value, and it never changes a model, a score or a name. The check of the real table, inside Python, counts training rows only.
- **Without the scaling step, a column that is very small beside the others can lose its effect.** Linear regression then leaves it out when it is about 1e16 times smaller than the largest one, and Ridge shrinks it as its penalty demands. There is no message. Scaling solves both.
- **Scaling takes a column for a constant one if its values agree in about the first 12 digits.** The library does this on purpose, because such differences are mostly rounding.
- The time and memory estimates are upper limits from two engines on one computer.
- The strict worker file in `pyplot/core/ml/runtime/` is left for ML10. Until then the checks use `base.worker.mjs`, which the test server offers in that folder under the same content policy.
- The site build leaves `regression_base.py` out, unless `PYPLOT_ML_RUNTIME_BUILD_ENABLED` is `true`. That switch is off.
- WebKit from Playwright is not Safari. ML jobs stay refused in Safari, and in every browser on iPhone and iPad.
