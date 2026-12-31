# ML04: worker and security foundation

The part of ML Studio that runs Python in the browser safely. **Nothing here is switched on.** PyPlot does not use it, there is no worker entry file, and the public site does not include the runtime.

## Files

| File in `pyplot/core/ml/runtime/` | Runs on | Job |
|---|---|---|
| `job-lane.mjs` | Page | One worker, one job at a time, up to 3 waiting. Stops, time limits, memory, trained models, and asking before every step whether the sign-in and project are still the same |
| `worker-host.mjs` | Worker | Checks each request, runs an engine in small steps, listens for "stop" between them |
| `python-runtime.mjs` | Worker | Loads checked files, starts Python, sets its memory ceiling, then closes the network |
| `python-loader.mjs` | Worker, build | Pyodide's own loader, an unchanged copy (MPL-2.0) |
| `asset-list.mjs` | Both | Every runtime file, pinned by size and hash |
| `budgets.mjs` | Both | Time and memory limits, and the check of each engine's cost estimate |

`pyplot/core/session.mjs` offers `runML`, `finalTestML`, `holdsML`, `releaseML` and `clearML`. Without an `mlFactory`, which is how the product runs today, starting is refused.

This folder holds the test model (`ridge_probe.py`, `ridge-engine.mjs`), its answers from ordinary Python (`ridge-probe.json`, made by `make_reference.py`), the test page, deliberate faults, the results (`evidence.json` and `endurance.json`) and the software inventory (`sbom.cdx.json`). The test model proves the worker. It is not the product's training engine; ML08 builds that.

## Decisions

- **Packed packages (29.2 MB) instead of the published ones (21.6 MB).** ML02 measured 5 seconds less Python start-up. The extra 7.6 MB costs less than that on any connection faster than about 12 Mbit/s, and only on the first download. This is arithmetic, not a test on a real network.
- **Runtime files are built, never committed.** `scripts/build-pyplot-ml-runtime.mjs` runs in the site build only if `PYPLOT_ML_RUNTIME_BUILD_ENABLED` is `true`. The build fails if any hash differs.
- **Access is asked for three times:** when a job is accepted, when it is sent to the worker and when its answer is handed over. The answer is refused if the sign-in, session, account or project is no longer the one that started the job. While the workspace is locked, the answer waits.
- **One runtime in the whole browser.** Each worker holds one browser lock, shared by every PyPlot tab, that is freed only when the worker is really gone. A second tab waits, and is refused after a minute. Two runtimes never need memory at once.
- **A stop is a stop.** Once a stop is accepted, no trained model and no final scores are given, even if the fit ends a moment later. Combinations that were already finished are kept and marked partial.
- **Two clocks.** Starting Python has its own limit. The job's limit starts when the job itself does, and nothing that happens later extends it. An answer that arrives after it is refused.
- **Memory has a ceiling inside the worker.** Python cannot grow past 1 GB; it gets a memory error. Before a job starts, the engine must estimate what it needs (`cost()`). A job without an estimate, or over a limit, is refused.
- **Finished work survives.** After each combination, the worker sends the page a partial result. If the worker has to be ended, that part is checked and kept. After a wrong answer, nothing is kept.
- **Private notes.** Memory use and partial results travel in two small messages outside the ML01 contract. ML01 did not have to change.

## What the browsers showed

| | Chromium | WebKit |
|---|---|---|
| Stop between fits | Keeps the worker and the finished work | Same |
| Stop during a long fit | Worker gone about 2 seconds later | Worker gone when the fit ends |
| Stop during an endless loop | Worker gone about 2 seconds later | **Never gone while the browser is open.** The next job is refused, with advice to quit the browser |
| Reload the page after that | The next job runs | Still refused |
| Quit the browser after that | Nothing is left running | Same |

- **Accepting a stop and ending the worker are two things.** The page answers a stop at once. The evidence records separately when the worker was really gone, using the browser lock, not a guess.
- **Closing the tab did not end the loop in WebKitGTK** either, when tried by hand. The process kept using one processor core until the browser was quit. Safari may differ and is not tested.
- **So long steps are limited, not only stopped.** An engine must state its longest step, and a job with a step over 60 seconds is refused (`stepSeconds`). An engine that states it wrongly can still loop.
- **WebKit needs `worker-src 'self'`** in the worker's own policy. With `'none'`, the worker does not load.
- **Sparse tables change Ridge.** scikit-learn then uses an approximate solver that stops at 1e-4. One score moved by 5e-5, in ordinary Python too. **ML08 must set a strict tolerance.**

### WebKit can crash, so it is refused for now

In Playwright's WebKit, which GitHub uses, ending a busy worker by force crashed the whole page (`SIGABRT`, `SIGSEGV`), about once in 13 rounds and sometimes the first time. A crash loses unsaved worksheet work. It is a fault inside the browser: memory was steady at about 1 GB. The system browser used locally, WebKitGTK, never showed it. Forty rounds of each kind of ending were repeated on GitHub:

| How the worker is ended | Rounds | Crashes |
|---|---|---|
| By force while busy | 94 | 7, in 7 of 8 runs. Each run stopped at its first crash |
| Asked to stop, ended only when it says it is idle, and the next one made only when it is gone | About 430 | 2 |

The second way is what the lane does in WebKit. The same WebKit sometimes breaks its own compiled code while Python starts (`access to a null reference`, `Unreachable code should not be executed`). It did so in 2 of 2 later runs of all checks, each time in another check. The job then fails with a message and the page lives on. On GitHub, `scripts/pyplot-ml-runtime-webkit.mjs` repeats a WebKit check once if, and only if, the browser reported one of these faults, and puts a warning on the run. Every other failure counts at once, and Chromium gets no second try.

Two is not none, so **the lane refuses ML jobs in WebKit** (`ML_BROWSER_UNSUPPORTED`) unless it is made with `allowWebKit: true`. Only the test page does that. This covers Safari, and every browser on iPhone and iPad. Real Safari has not been tested, and may or may not have the fault.

## Still needed before ML Studio is switched on

1. **Enforce the page policy.** Today it is only reported. A full Chromium run of PyPlot found one blocker: `vendor/plotly-gl2d` builds code from text. It needs Plotly's strict build, or a policy exception that the owner accepts.
2. **Check the page policy on the live site,** with real sign-in and both Supabase projects. The test server has neither.
3. **Decide about Safari.** Keep refusing it, or test real Safari with many repeated stops and then set `allowWebKit`.
4. **Real Safari, Windows and Mac computers, slow networks and low-memory computers.** None are tested here.
5. **A licence review by a person.** `sbom.cdx.json` lists every pinned part with its version, hash, licence and licence files, and the libraries found inside compiled code. It says it is incomplete: the packages do not name everything that was compiled into them. Licences of those inner libraries were filled in by hand, not read from the files.
6. **Turn on the runtime build,** and check download size and hosting cost.

## For the next packages

- **ML06:** open the final test in the ledger only after `session.holdsML(modelId)` says yes. `job.done` always resolves; look at `status` (`completed`, `tested`, `cancelled`, `failed`, `refused`). A run ID can be used once. A model ID comes from the worker, not from the request. A model may be dropped to save memory, so ask each time. If the page closes during a final test, mark it abandoned.
- **ML08:** add the engine and one worker entry file **in `pyplot/core/ml/runtime/`**, because the policy covers only that folder. An engine works in steps; each step should be one fit. The engine must supply `cost()`: the largest memory, the total time and the longest single step. `encoded-size` must be checked in every fold, as `ridge_probe.py` does.
- **ML10:** show the message of `ML_BROWSER_UNSUPPORTED` before anyone builds a model, not when they press Run. Pass `mlFactory({gate})` to the session, and give the gate to the lane. Without a gate there is no lane. Tell people that one ML job can run at a time in all tabs, and what to do if the browser cannot end one. Say plainly that a very long fit can only be stopped by ending the worker, which also loses trained models.

## Limits

- **One gap is left in the file check, and the owner has to accept or refuse it.** WebAssembly, Python and the packages are used from the checked copy. The loader is part of this site. One file, `pyodide.asm.mjs`, has to be loaded by the browser itself, because running it from checked bytes needs `blob:` or `unsafe-eval` in the policy. It is therefore read and checked before, its running code is compared with the pinned hash, and the file is read again afterwards. What can still get through: a server on our own site that sends a changed file for exactly the one middle read, with the change outside the main function. Such a server could also change PyPlot itself. The check `swap-once` shows this gap on purpose.
- The memory ceiling covers Python's memory. The browser needs more on top of it for the page and the compiled code.
- Whether an engine's estimate is right is not checked before it runs. Memory and time are still limited while it runs.
- The ten-minute job is synthetic: each of its fits keeps a processor busy for a fixed time, so it lasts as long on every computer. It shows that time limits, messages, partial results and the worksheet hold up, not how fast real training is.

## Repeat it

```
node scripts/pyplot-ml-runtime-browser.mjs --out tests/fixtures/pyplot-reference/ml/runtime/evidence.json
node scripts/pyplot-ml-runtime-browser.mjs --endurance --out tests/fixtures/pyplot-reference/ml/runtime/endurance.json
node scripts/pyplot-ml-runtime-sbom.mjs --out tests/fixtures/pyplot-reference/ml/runtime/sbom.cdx.json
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

It then checks, using the rules on `main`, that the package may start, that every changed file belongs to it, and that no pull request opened earlier uses the same file. It does not matter which of the two is ML work. `- **Reserves:** `file`, `file`` holds files before they are changed. A finished package must be recorded as `proposed` again before it is changed. ML00 stays open for records.

Every open pull request is checked again after each push to any of them, after each merge and every three hours. Each gets a status called **ML Studio claim**. Before merging, also run:

```
node scripts/pyplot-ml-runtime-claims.mjs --pr NUMBER --before-merge
```

It fails if the branch does not contain the newest `main`. **GitHub enforces this only when the owner sets it:** in the rules for `main`, require the status "ML Studio claim" and "branches to be up to date before merging".
