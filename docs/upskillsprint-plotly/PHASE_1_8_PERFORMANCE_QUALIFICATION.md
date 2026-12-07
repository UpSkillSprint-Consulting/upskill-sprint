# Transformation performance qualification

Five shape cases run in Chromium and WebKit. They include 10,000×10, 50,000×20, 100,000×20, 500,000×10 and 2,500×2,000. The output records each operation's exact input and output dimensions, preflight time, preview time, execution including atomic commit, deletion, response size and registry counts. High-expansion and wide-output verification records expected resource-limit rejection independently from successful execution. Narrowing a fixture preserves its height when testing ordinary derived width near the input limit.

| Measurement | Gate established before qualification |
| --- | --- |
| Ordinary preview and execute including commit | Below 10 and 15 seconds |
| Sort, imputation, standardization, pivot and aggregation | Below 20 seconds preview and 25 seconds execution including commit |
| Planning | Below 15 seconds for admitted workload |
| Main-thread gap and cancellation | Below one second |
| Fixture response size | Below 256 KiB |
| After deletion | Zero tracked resources |

The gates leave headroom under the existing worker idle budget and use the current registry limits. Computation time excludes browser installation and fixture registration. Ordinary admitted operations run three times. The repeat-filter sequence runs twice, with a distinct projection setup measured once per shape. Workload results present observed medians and maxima. Remaining timings separate front-end request latency, worker evaluation and commit. PSS samples whole browser process trees on Linux, including allocator and browser overhead. Tracked bytes and logical cells use their separate registry definitions. Final measurements and digest appear in the PR acceptance evidence.
