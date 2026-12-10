# Independent WebKit registry memory investigation

Reviewed application revision: `37fe226c333c476723bbf1da9e947ced704903f9`. This is a separate-context engineering review. The reviewer did not author the memory benchmark, registry or ingestion path. The outcome is **open: one demonstrated threshold overrun with no established cause**. This record is evidence for independent disposition, with no residual-risk or merge approval.

## Reconstructed observations

Recomputed directly from three SHA-256-verified GitHub artifact ZIPs. The reference in these artifacts is the historical row-registry revision `2de5c073bad2ea5c1a9e4bfc5ef57ba65b5465dc`, independent of the repository-wide current-main comparison.

| Exact candidate series | Two-cycle PSS growth, MiB | Exceedances at 96 MiB |
| --- | --- | --- |
| WebKit original | 102.691, 41.367, 73.418 | 1/3 |
| WebKit same-head retry | 40.012, 5.496, −7.727 | 0/3 |
| Chromium control | −6.445, 2.007, −4.707 | 0/3 |

| Series | Fresh processes | Minimum | Median | Maximum | Mean | Sample standard deviation | Empirical exceedance |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Candidate WebKit, both batches | 6 | −7.727 | 40.689 | 102.691 | 42.543 | 41.179 | 1/6 |
| Candidate Chromium | 3 | −6.445 | −4.707 | 2.007 | −3.049 | 4.463 | 0/3 |
| Historical WebKit reference, both batches | 6 | −114.930 | 11.733 | 96.552 | 5.181 | 67.822 | 1/6 under candidate limit |

These are small descriptive samples, including runs on two separate CI attempts. The exceedance ratios describe what was observed. A tail percentile or a dependable probability of recurrence cannot be inferred from these observations. The established comparator applies the two-cycle limit to the candidate. Scoring the reference values against the same arithmetic is a diagnostic control only.

The wide fixture has 2,500 rows, 2,000 columns and 33,270,470 source bytes. Every process carried out the initial import, recovery warm-up and two measured recovery imports with valid geometry and zero invalid input cells. Each recovery import was followed by deletion. Candidate logical registry bytes and cells were zero after every delete. The failing process started at 376.8 MiB PSS, reached 693.6 MiB sampled initial-peak PSS and remained at 640.0 MiB after the initial import. Its four absolute post-delete readings were 602.9, 570.0, 620.9 and 672.7 MiB. The gate measures the delta from the second reading to the fourth. Both individual cycle deltas pass their own 96 MiB bound. The two-cycle delta fails even though the last post-delete reading is below the initial import peak.

Both WebKit attempts reported Ubuntu 24.04.5, runner image version 20261129.29.1 and WebKit 26.0. The workflow uses GitHub-hosted Ubuntu 24.04 and Playwright 1.58.2. CPU model and physical runner allocation were unavailable in the reviewed logs. The first candidate import took 9.19–9.40 s in the original run and 5.62–5.70 s on retry. That throughput difference is evidence of run-level variation, without enough telemetry to isolate CPU, memory pressure, page-cache or host effects.

The JSON preserves raw bytes, initial and post-operation memory, sampled peak, four post-delete readings, logical counts, initial import elapsed time, two recovery peaks and cycle outcomes, plus tall, mixed, text-heavy, repeated create/delete and cancellation observations. The source harness neither records whole-trial elapsed time nor samples after workspace worker termination. It closes every fresh browser in `finally`. Missing measurements are recorded as null.

[Original WebKit job](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/48487966786/job/148951489500) · [Original raw artifact](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/48487966786/artifacts/16375451753) · [Passing retry](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/48487966786/job/148966188741) · [Retry raw artifact](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/48487966786/artifacts/16375989186) · [Chromium raw control](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/48487966786/artifacts/16375016697)

## Causal review

- **Data ownership and registry cleanup.** The source Blob is fetched, then held through discover, validation and import. The fixture clears its `window.__pending` before awaiting import. Nested worker payloads include the Blob and bounded typed-array batches. Batch transfer preserves exclusive ownership, including the receiver stage’s transfer-list detachment. Successful staging splices its chunk list. Terminal error or cancellation discards it. The column store adopts the typed-array values as segments and nulls consumed chunk entries. Dataset deletion removes registry entries and dependency, lineage, replacement and usage state. The worker service also invalidates analysis, profiling and validation caches. These observable ownership boundaries and zero logical usage support functional cleanup. Browser-retained backing memory may outlast logical deletion. [Source paths](https://github.com/UpSkillSprint-Consulting/upskill-sprint/tree/37fe226c333c476723bbf1da9e947ced704903f9/pyplot/core)
- **Promises, listeners and worker lifecycle.** The ingestion transport removes its child listeners and timeout/abort subscription on terminal completion, terminates the ingestion child and drops the handle. The main worker intentionally remains live during all recovery cycles. Client close terminates it, rejects pending requests and clears their timeout state. These source checks found no retained application owner sufficient to explain 102.691 MiB. The fixture did not record detached-buffer lifetimes or prove WebKit worker heaps returned memory to the OS at the sampling instant.
- **Workspace buffers and history.** The failing fixture does not run workspace save, restore, portable archive serialization or IndexedDB. It uses a fresh numeric dataset per import, deletes the current version and has no user-authored history. Archive, IndexedDB and saved-history backing buffers are therefore outside the failing workload's exercised path. Separate exact-head persistence and supplemental browser records cover wide and tall save/restore, export/import, mixed and text composition, multiple revisions and cancellation. These functional or latency measurements cannot resolve the registry PSS discrepancy.
- **Browser and OS measurement.** The benchmark samples whole-browser Linux process-tree PSS through `/proc/*/smaps_rollup`. Each value includes browser and worker overhead and proportional shared pages. Polling at 50 ms can miss peaks. The harness calls Playwright `page.requestGC()` and waits 1,500 ms before post-delete samples. This does not establish collection completion for each WebKit process, memory decommit or consistent subprocess membership at every sample. A large signed swing also appears in the historical reference. The evidence permits temporary backing allocations, allocator retention, GC or process timing and OS accounting changes. It does not isolate any one mechanism.

## Independently executed controls

On the reviewed application head, the transport, ingestion lifecycle, real-ingestion workspace, Worker, storage Worker and registry comparator suites passed 18/18 on local Node. The checked-in test comparator was included to verify malformed or weakened evidence fails as expected. These tests cover functional lifecycle and cleanup. Linux PSS is unavailable on this Windows workstation, which has no WSL distribution or Linux container runtime.

```powershell
node --test tests/pyplot-ingestion-transport.test.js tests/pyplot-ingestion-lifecycle.test.js tests/pyplot-ingestion-workspace.test.js tests/pyplot-worker.test.js tests/pyplot-storage-worker.test.js tests/pyplot-registry-comparator.test.js
```

## Disposition and further measurement

Keep the original failing trial in the record. No source fix is indicated by the present causal evidence. The three passing retry processes do not close the memory concern. Current evidence provides six independent historical WebKit processes and three Chromium controls. The separate final-head focused diagnostic is designed for ten fresh WebKit processes across two runners and three fresh Chromium controls, under the unchanged strict 96 MiB single- and two-cycle and 500 MiB recovery-peak limits. Do not pool historical and new Git revisions into one acceptance sample. If further isolation is needed, separately instrument per-process lifetime and post-worker-close PSS, with diagnostic sampling kept out of the unchanged acceptance measurement. Independent acceptance and any owner risk disposition remain open.
