# ML04: worker and security foundation

The part of ML Studio that runs Python in the browser safely. **Nothing here is switched on.** PyPlot does not use it, there is no worker entry file, and the public site does not include the runtime.

## Files

| File in `pyplot/core/ml/runtime/` | Runs on | Job |
|---|---|---|
| `job-lane.mjs` | Page | One worker, one job at a time, up to 3 waiting. Stops, time limits, memory, and dropping everything at sign-out |
| `worker-host.mjs` | Worker | Checks each request, runs an engine in small steps, listens for "stop" between them |
| `python-runtime.mjs` | Worker | Loads checked files, starts Python, then closes the network |
| `asset-list.mjs` | Both | Every runtime file, pinned by size and hash |
| `budgets.mjs` | Both | Time and memory limits, and the time estimate |

`pyplot/core/session.mjs` starts jobs through `startML`. Without an `mlFactory`, which is how the product runs today, it refuses.

This folder holds the test model (`ridge_probe.py`, `ridge-engine.mjs`), its answers from ordinary Python (`ridge-probe.json`, made by `make_reference.py`), the test page, deliberate faults and `evidence.json`. The test model proves the worker. It is not the product's training engine; ML08 builds that.

## Decisions

- **Packed packages (29.2 MB) instead of the published ones (21.6 MB).** ML02 measured 5 seconds less Python start-up. The extra 7.6 MB costs less than that on any connection faster than about 12 Mbit/s, and only on the first download. This is arithmetic, not a test on a real network.
- **Runtime files are built, never committed.** `scripts/build-pyplot-ml-runtime.mjs` runs in the site build only if `PYPLOT_ML_RUNTIME_BUILD_ENABLED` is `true`. The build fails if any hash differs.
- **The next worker waits for the last one.** Each worker holds a browser lock that is freed only when it is really gone, so two runtimes never need memory at once.
- **Finished work survives.** After each combination, the worker sends the page a partial result. If the worker has to be ended, that part is checked and kept. After a wrong answer, nothing is kept.
- **Private notes.** Memory use and partial results travel in two small messages outside the ML01 contract. ML01 did not have to change.

## What the browsers showed

| | Chromium | WebKit |
|---|---|---|
| Stop between fits | Keeps the worker and the finished work | Same |
| Stop during a long fit | Worker gone about 2 seconds later | Worker gone when the fit ends |
| Stop during an endless loop | Worker gone about 2 seconds later | **Never gone.** The next job is refused, with advice to reload the page |

- **WebKit needs `worker-src 'self'`** in the worker's own policy. With `'none'`, the worker does not load.
- **Sparse tables change Ridge.** scikit-learn then uses an approximate solver that stops at 1e-4. One score moved by 5e-5, in ordinary Python too. **ML08 must set a strict tolerance.**

## Still needed before ML Studio is switched on

1. **Enforce the page policy.** Today it is only reported. A full Chromium run of PyPlot found one blocker: `vendor/plotly-gl2d` builds code from text. It needs Plotly's strict build, or a policy exception that the owner accepts.
2. **Check the page policy on the live site,** with real sign-in and both Supabase projects. The test server has neither.
3. **Real Safari, Windows and Mac computers, slow networks and low-memory computers.** None are tested here.
4. **A licence review by a person.** The bundle keeps every package's own licence files. Nobody has reviewed them.
5. **Turn on the runtime build,** and check download size and hosting cost.

## For the next packages

- **ML06:** open the final test in the ledger only after `lane.holds(modelId)` says yes. Call `lane.clear()` when another project opens. If the page closes during a final test, mark it abandoned.
- **ML08:** add the engine and one worker entry file **in `pyplot/core/ml/runtime/`**, because the policy covers only that folder. An engine works in steps; each step should be one fit. `encoded-size` must be checked in every fold, as `ridge_probe.py` does.
- **ML10:** pass `mlFactory` to the session. Say plainly that a very long fit can only be stopped by ending the worker, which also loses trained models.

## Limits

- JavaScript files of the runtime are checked, then loaded again by the browser from the same address. A server that changed between the two reads would not be noticed. WebAssembly, Python and the packages are used from the checked copy.
- Memory limits are checked before and between jobs. During a job, only the browser's own limit applies: the out-of-memory test took the page above 4 GB before it failed cleanly.
- A worker that WebKit cannot end keeps using one processor core until the page is reloaded.

## Repeat it

```
node scripts/pyplot-ml-runtime-browser.mjs --out tests/fixtures/pyplot-reference/ml/runtime/evidence.json
node --test tests/pyplot-ml-runtime-*.test.js
python tests/fixtures/pyplot-reference/ml/runtime/make_reference.py
```

The browser run needs Playwright, and `WebKitWebDriver` or `PYPLOT_WEBKIT_DRIVER=playwright`. Set `PYPLOT_ML_ASSET_SOURCE` to a folder with the same files to skip the download. `evidence.json` names the exact code it checked; if that code changes, the tests ask for a new run.

## File claims

`.github/workflows/pyplot-ml-claims.yml` checks every pull request. One that changes ML Studio files must name its package and an end time:

```
- **Package:** ML04
- **Lease expires:** 2027-01-01T06:00:00Z
```

It then checks, using the rules on `main`, that the package may start, that every changed file belongs to it, and that no earlier open pull request changes the same file. A finished package must be recorded as `proposed` again before it is changed. ML00 stays open for records.
