# ML02: runtime decision record

Measured on 2026-12-29 with synthetic data and local files. No production file, route or real data was used.

There were two complete runs with the same runtime files. `results.json` is the first. `verification.json` is the second, on the final code, and adds the worker security, stopping, memory and row-by-row checks. Other work shared the computer during part of the first run, so its times are less steady.

## Recommendation

**Pyodide 314.0.8 with scikit-learn 1.8.0 is suitable for ML Studio on desktop browsers, with limits on slow models.** It runs in its own worker in both engines and matches ordinary Python on every case tested.

Three conditions should go into ML01 and ML04:

1. **Load it only when someone runs a model, and keep it running.** Every start took 9 to 14 seconds, even with the files cached.
2. **Limit work by model, not only by rows.** At 10,000 rows, one random forest fit took 21 to 33 seconds. Trying 20 combinations over 5 folds would take roughly 35 to 55 minutes.
3. **Update the time estimate while the job runs.** The first estimate was not reliably within a factor of two.

## Setup

- Chromium 159.0.8154.112 through Playwright, and WebKitGTK 2.52.6 through its own driver. WebKitGTK uses Safari's engine but is not Safari.
- Linux, 2 cores, Intel(R) Xeon(R) Processor @ 2.60GHz. Expect different times on other computers.
- Reference: ordinary Python 3.13.18 with the same numpy, scipy, scikit-learn and SHAP versions.
- Content policy: `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'`

## Checks, first run

| Check | Chromium | WebKit |
|---|---|---|
| Runs in a separate worker under the policy above | Yes | Yes |
| `eval` and outside requests blocked, tested on the page | Yes | Yes |
| First start | 11.3 s | 14.0 s |
| Restart with cached files, 3 times | 10.2 to 11.7 s | 13.0 to 13.9 s |
| Largest difference from ordinary Python, 34 cases | 3e-15 | 3e-15 |
| Stop acknowledged during a fit (limit 250 ms) | 0.1 ms | under 1 ms |
| Ready again after a stop | 14.0 s | 13.3 s |
| Missing or damaged file refused, running copy unharmed | Yes | Yes |
| 10,000 × 30 values sent and received intact | 4 ms | 21 ms |
| Job longer than 10 minutes | 620 s, 868 fits | 620 s, 935 fits |
| Longest page stall during any fit | 14 ms | 17 ms |
| Memory reserved by Python: after start / after all fits / with SHAP | 113 / 413 / 413 MB | 113 / 413 / 413 MB |
| Peak memory of the page process | 932 MB | 1308 MB |

The largest difference here covers scores only. The page peak includes moments when two runtimes were open for the file checks. See "Memory" for cleaner numbers.

## Security inside the worker

Each probe ran on the page, inside the ML worker itself, and in a small control worker. The control worker got three different policies.

| Probe | Page | ML worker | Control, rules relaxed |
|---|---|---|---|
| `eval` | Blocked | Blocked | Ran |
| `new Function` | Blocked | Blocked | Ran |
| Text passed to `setTimeout` | Blocked | Blocked | Ran |
| Import from `data:` and `blob:` addresses | Blocked | Blocked | Ran |
| Request to a second server | Blocked, 0 requests arrived | Blocked, 0 requests arrived | Answered, 1 request arrived |
| Runtime file from the same address | Loaded | Loaded | Loaded |
| WebAssembly | Ran | Ran | Ran |

Chromium and WebKit gave the same results.

- **Why the policy is the cause:** the second server was running, allowed every site to read it, and answered the relaxed control in the same session. With the strict policy it received nothing.
- **WebAssembly needs its permission:** without `'wasm-unsafe-eval'`, it was blocked in both engines.
- **The worker still works afterwards:** after the probes, the same worker trained Ridge on 2,000 rows and matched ordinary Python.
- **How each engine reports a block:** Chromium names the rule on the page and in workers. WebKit names it on the page, but sent no violation event in any worker. In WebKit workers, the evidence is the error, the server count and the controls.

The policy was not weakened, and no production setting changed.

## Stopping and replacing a worker

A random forest was training on 10,000 rows when it was stopped. The worker had accepted the job, was too busy to answer a ping, and was using a full processor core.

| Check | Chromium | WebKit |
|---|---|---|
| Job refused as cancelled | Yes, in 0.1 ms | Yes, in under 1 ms |
| Worker idle | After about 2.5 s | After about 0.5 s |
| Messages from the old worker in the next 40 s | 0 | 0 |
| Forged late answers refused | Yes | Yes |
| New runtime ready | 10.2 s | 10.2 s |
| New runtime fits a model and matches ordinary Python | Yes | Yes |

**Correction:** the first run showed only how fast the page confirms a stop. Chromium lets the stopped worker run on for about 2.5 seconds. Starting the next runtime at once would briefly need memory for two.

## Memory

One runtime, in megabytes. "Reserved" is the WebAssembly memory set aside for Python. It is not the amount Python objects use, which was not measured. "In use" is the memory the whole page process held at that moment, and "highest" is its peak so far.

| Stage | Chromium: reserved / in use / highest | WebKit: reserved / in use / highest |
|---|---|---|
| Page open | – / 92 / 94 | – / 141 / 142 |
| Runtime ready | 113 / 542 / 545 | 113 / 803 / 819 |
| One fit | 168 / 578 / 580 | 168 / 730 / 819 |
| 25 more fits | 168 / 544 / 581 | 168 / 772 / 819 |
| 50 more fits in total | 168 / 548 / 581 | 168 / 769 / 819 |
| Random forest, 10,000 rows | 242 / 610 / 619 | 242 / 804 / 833 |
| SHAP loaded | 242 / 727 / 804 | 242 / 998 / 1040 |
| SHAP, hist gradient boosting | 242 / 727 / 804 | 242 / 969 / 1040 |
| SHAP, random forest 100 | 242 / 725 / 804 | 242 / 956 / 1040 |
| 40 s after stopping | – / 159 / 804 | – / 180 / 1040 |
| Replacement ready, one fit | 113 / 555 / 804 | 113 / 781 / 1040 |

- Reserved memory grew for larger jobs and never shrank while the worker lived. It fell only when the worker was replaced.
- 50 repeated fits did not raise reserved memory, and memory in use stayed level.
- SHAP added roughly 120 MB in Chromium and 190 MB in WebKit, mostly on loading.
- Most of the page's memory is outside Python's reserved memory, so a limit based on reserved memory alone would be far too low.
- The largest reserved memory in either run was 413 MB, after support vector regression on 10,000 rows.
- Running out of memory was not tested.

**Suggested starting limits for ML04, to be tested there:**

1. Allow one runtime at a time. Start a new one only after the old worker is idle.
2. Replace the worker between jobs once reserved memory passes about 500 MB.
3. Refuse a job before it starts if its estimated table size, after encoding, would not fit well inside that limit.
4. If the worker fails or stops answering, end it, say the job ran out of resources, keep finished folds marked as partial, and offer a smaller job. Never retry the same job automatically.

## Time for one fit, first run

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

## Explanations (SHAP 0.54.1)

| Seconds | Chromium | WebKit |
|---|---|---|
| Ridge, 200 rows | 0.01 | 0.01 |
| Histogram gradient boosting, 200 rows | 0.47 | 1.16 |
| Random forest, 200 rows | 20.59 | 53.84 |
| Support vector regression, 5 rows | 15.47 | 19.52 |

Those are times from the first run. The second run was up to 40% faster.

What was checked in the second run, in both engines:

| Check | Result | Limit |
|---|---|---|
| Prediction minus the sum of its SHAP values and base value, every explained row | At most 9e-14 | 1e-6 |
| First explained row, value by value, against ordinary Python | At most 2e-15 | 1e-6 |
| Explanation has one value per row and column (20 columns) | Yes, all four cases | Exact |
| Column names stay in order | Yes, all four cases | Exact |

**Shown to work:** amounts only, on raw numeric columns, for a linear model, two tree models, and a support vector machine through the slow general method.

**Not tested:** two or more classes, encoded categories, feature selection, PCA, target transforms, and more than 200 rows.

**Requirements for ML19:**

- Choose the method from the model: linear, tree, or none. Leave the general method off by default. It took about 2 to 4 seconds per row here with 20 background rows and 20 columns.
- Cap background rows and explained rows, and store both with the result. Suggested start: 100 background rows and 200 explained rows for linear and tree models.
- Give one-row and whole-model explanations separate time limits. A random forest took 15 to 54 seconds for 200 rows.
- For classes, state which class and which scale (probability or log-odds) the values describe.
- Trace encoded columns back to the original column. For PCA, explain the components, or say plainly that the original columns cannot be ranked.

## Time estimate

Estimate divided by real time at 10,000 rows, from two small fits. The target is 0.5 to 2.

| Model | Chromium, run 1 | WebKit, run 1 | Chromium, run 2 | WebKit, run 2 |
|---|---|---|---|---|
| Ridge | 0.27 | 0.64 | 0.47 | 0.54 |
| Histogram gradient boosting | 0.86 | 5.11 | 0.99 | 0.99 |
| Gradient boosting | 0.92 | 0.86 | 0.85 | 0.87 |
| Random forest, 100 trees | 1.7 | 0.74 | 0.92 | 0.95 |
| Support vector regression | 1.95 | 0.94 | 0.95 | 0.99 |
| Neural network, 100 units, 50 rounds | 1.03 | 0.5 | 0.93 | 0.91 |

**Not met.** The first run missed 3 of 12: Ridge in Chromium, histogram gradient boosting in WebKit (5 times too long), and the neural network in WebKit, just under 0.5. The second run, on a quieter computer, missed 1 of 12. The good second run does not cancel the first. People's computers are busy too.

**Requirements for ML04 and ML15:**

- **Measure per model.** Time grows differently for each one, so no single rule fits all. Measure on the person's own computer, with their columns.
- **Show a range,** such as "1 to 4 minutes", never a single exact time.
- **Correct it after every finished fold.** Use the middle value of real fold times, and narrow the range as more finish.
- **Very fast models:** below about 2 seconds, say "a few seconds" and skip the estimate.
- **Very slow models:** give the test fits a time limit. If they pass it, say the job is long, and do not guess.
- **Expensive searches:** multiply by combinations and folds, add start time and the final fit, and ask before starting if the high end passes a set limit. Suggested start: 10 minutes.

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

- **What "matches ordinary Python" covers.** 34 cases: 30 fits and 4 explanations, on made-up data, compared by score. The second run also compared the first 25 held-back predictions of each fit, and the largest difference was 7e-14. It does not prove a match for other data, settings, models or rows.
- **Stopping loses the runtime.** A fit can only be stopped by ending its worker, so the next run waits for a restart. Stopping between fits would avoid this, but was not tested.
- **Tiny input differences can change tree models.** Sine differs in its last digit between builds. That alone moved random forest scores by up to about 0.3% in an early run. With identical input, the answers matched. ML04 fixtures should store input values, not formulas.

## Browser and device support

| Environment | Status |
|---|---|
| Chromium on Linux | Tested |
| WebKitGTK on Linux | Tested. This is not Safari |
| Chrome and Edge on Windows and Mac | Same engine as Chromium, but not tested |
| Safari, Firefox | Not tested |
| Phones, tablets, low-memory computers | Not tested |

**Suggested first release:** current desktop Chrome and Edge, after a check on real Windows and Mac computers. Add another environment only once it passes the list below. Keep training off on phones. The pipeline can still be viewed and edited there.

**Before an environment is supported,** run this benchmark's security, stopping, comparison and memory checks in it, and also:

- **Safari:** a real Mac, with the start time after Safari has been idle.
- **Firefox:** everything. No engine like it has been tested.
- **Phones:** peak memory and what happens when the system closes the page. WebKit's peak here was over 1,000 MB.
- **Low-memory computers:** a 4 GB computer with other programs open.
- **Real networks:** first download and restart from cache. Local files hide both.
- **Production content policy:** the site's real rules on the page and the worker, with sign-in, charts and the worksheet working.

## Not covered

- Running out of memory on purpose, and worksheets above 10,000 rows.
- A legal review. `assets.lock.json` lists each package's main licence, but not the libraries compiled into numpy and scipy.

What each later package needs to do is in [HANDOFF.md](HANDOFF.md).

## Repeat it

```
node scripts/pyplot-ml-experiments/runtime/build-bundle.mjs
node scripts/benchmark-pyplot-ml-runtime.mjs --endurance 620 --out verification.json
```

Add `--verify-only` for just the security, stopping and memory checks (about 3 minutes per engine). Files are downloaded into `.assets/`, checked against `assets.lock.json` and never committed. WebKitGTK needs `WebKitWebDriver`. Set `PYPLOT_WEBKIT_DRIVER=playwright` to use Playwright's WebKit instead; that route has not been run. `make_reference.py` rebuilds the reference.
