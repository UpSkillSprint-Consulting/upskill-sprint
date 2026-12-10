# Independent WebKit memory disposition

The original registry recovery measurement exceeded the strict **96 MiB** two-cycle limit. The full focused repeat at the closure candidate passed on **10 fresh WebKit processes** and **3 fresh Chromium controls**. I found no established Phase 1.11 memory defect. I recommend accepting this scoped finding only with a recorded owner disposition for the historical exceedance and the possibility of recurrence. The technical review is complete. G01 remains open until that decision, and G11 remains open for the memory decision and any outstanding performance evidence outside this fixture.

## Review scope and provenance

A separate AI performance-review context independently checked the evidence for candidate `0e37d8ac044bd788853589cd952a092c35351af4` and the application revision `37fe226c333c476723bbf1da9e947ced704903f9`. This reviewer did not author the registry, storage implementation, benchmark or workflow. The reviewed Git diff established that `pyplot/core`, the benchmark and comparator are byte-identical across the two revisions. The closure revision adds focused CI qualification and documentation. This review reopened the original, retry and focused artifact ZIPs, verified all six SHA-256 digests against the captured GitHub run metadata, and recomputed the limits from the original byte values. It reused the prior ownership-path review and its 18 focused lifecycle/comparator passes. No new benchmark batches were necessary for this disposition. [Previous independent investigation](INDEPENDENT-MEMORY-REVIEW.md)

## Measurement and result

Each fresh process imported a 2,500 × 2,000 numeric fixture, deleted it, then ran a recovery warm-up and two measured import/delete cycles. All candidate imports had the requested geometry and zero invalid cells. Every candidate deletion left zero logical registry datasets, cells and bytes. Two-cycle growth is the second probe's post-delete PSS minus the warm-up's post-delete PSS. The unchanged comparator requires each single-cycle and two-cycle rise to be strictly below 96 MiB and each incremental recovery peak to be below 500 MiB.

| Series and exact revision | Two-cycle PSS growth in trial order, MiB | Threshold failures |
| --- | --- | ---: |
| WebKit original, application revision | 102.691, 41.367, 73.418 | 1/3 |
| WebKit same-head retry, application revision | 40.012, 5.496, −7.727 | 0/3 |
| Chromium control, application revision | −6.445, 2.007, −4.707 | 0/3 |
| WebKit focused shard 1, closure candidate | −16.017, 84.082, 32.392, 30.480, −14.469 | 0/5 |
| WebKit focused shard 2, closure candidate | −6.589, 24.016, 27.198, 5.141, 24.549 | 0/5 |
| Chromium focused control, closure candidate | −3.184, −4.560, −2.137 | 0/3 |

| Series | Minimum | Median | Maximum | Mean | Sample SD | Largest single-cycle rise | Largest recovery peak | Exceedances |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Application WebKit, 6 processes | −7.727 | 40.689 | 102.691 | 42.543 | 41.179 | 69.078 | 263.629 | 1/6 |
| Application Chromium, 3 processes | −6.445 | −4.707 | 2.007 | −3.049 | 4.463 | 1.535 | 167.160 | 0/3 |
| Closure WebKit, 10 processes | −16.017 | 24.282 | 84.082 | 19.078 | 29.558 | 68.164 | 264.715 | 0/10 |
| Closure Chromium, 3 processes | −4.560 | −3.184 | −2.137 | −3.293 | 1.215 | 1.699 | 167.551 | 0/3 |
| Historical WebKit row registry, 6 diagnostic processes | −114.930 | 11.733 | 96.552 | 5.181 | 67.822 | 107.567 | 539.149 | 1/6 |

All table measurements are MiB. The historical reference is `2de5c073bad2ea5c1a9e4bfc5ef57ba65b5465dc`. The original comparator applies the gate to the candidate. The reference row applies its arithmetic diagnostically. The reference's same trial reached 96.552 MiB over two cycles, 107.567 MiB in a single cycle and a 539.149 MiB incremental recovery peak. It demonstrates that the phenomenon can occur in the predecessor path.

The original failing candidate process started at 376.810 MiB PSS and reached a sampled initial peak of 693.646 MiB. Post-delete measurements were 602.881 MiB after the initial import, 570.025 MiB after warm-up, 620.908 MiB after the first probe and 672.717 MiB after the second. The two individual rises of 50.883 and 51.809 MiB passed. Their sum exceeded the two-cycle limit by 6.691 MiB. The freshest series' worst value was 84.082 MiB, 11.918 MiB below that limit.

Fresh processes within each shard shared a runner and browser build. The two WebKit shards also differed in initial import times, approximately 9.01–9.63 seconds versus 5.50–5.81 seconds. An illustrative one-sided exact 95% binomial upper bound for 0 exceedances in 10 independent equal-risk trials is 25.89%, from `1 − 0.05^(1/10)`. The runner clustering and limited environment make that assumption unverified. The rate describes the sample, and it does not establish a release-wide recurrence probability or a device-level memory guarantee. Historical and focused series remain separately identified.

## Causal assessment and impact

- **Application ownership.** The reviewed path passes the source Blob through discovery, validation and registry import. The benchmark clears its pending source before the import await. The ingestion transport transfers typed-array ownership, withdraws listeners and timers at completion, and terminates the ingestion child. The stage consumes or discards its chunk references. The column store adopts segments and clears consumed staging slots. Registry deletion removes the dataset's registry and dependency state and invalidates analysis, profile and validation caches. The source review and zero logical usage support successful application cleanup. These observations do not measure unreachable backing bytes still retained by a browser process. [Reviewed registry source](https://github.com/UpSkillSprint-Consulting/upskill-sprint/tree/37fe226c333c476723bbf1da9e947ced704903f9/pyplot/core)
- **PSS and allocator behavior.** The benchmark samples Linux proportional resident memory over the whole browser process tree at approximately 50 ms intervals. Shared mappings contribute proportionally. The samples can miss short peaks and do not attribute memory to particular workers, JS objects or buffers. The harness requests page GC and settles for 1.5 seconds before post-delete samples. It does not establish per-worker GC completion, allocator decommit or whether subprocess and mapping changes caused a PSS delta. The WebKit sample contains no usable per-worker heap or post-worker-close PSS record. Transient backing allocations, browser/allocator retention, GC timing and host/accounting variation remain plausible. None has been established as the cause. [Measurement source](https://github.com/UpSkillSprint-Consulting/upskill-sprint/blob/0e37d8ac044bd788853589cd952a092c35351af4/scripts/benchmark-pyplot-registry.mjs)
- **Scope and earlier phases.** The failing fixture exercises the shared ingestion and registry path established in earlier PyPlot phases and used by Phase 1.11. The original Phase 1.3 registry comparator and historical row-registry control make the finding relevant to predecessor memory evidence. They do not identify a newly introduced regression in a specific earlier phase. The fixture does not exercise save, restore, archive buffers, IndexedDB or workspace history. Exact-head workspace timing passed separately, including the wide shape. Low-memory physical-device behavior and the outstanding component, staged-memory and other performance requirements remain separate. [Phase 1.3 performance record](../../PHASE_1_3_1_PERFORMANCE_EVIDENCE.md) · [Exact-head workspace persistence artifact](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/48497769124/artifacts/16379580352)

## Technical disposition and owner decision

No durable leak, monotonic logical retention or specific source defect was demonstrated. The historical measurement is a valid failure and remains part of the record. Intentional threshold or feature changes are unsupported by this evidence. Repeating the same batch until it stays green would add little causal information. The existing verification and ownership evidence support a bounded acceptance recommendation for this finding only.

Ernest may record either of these dispositions in PR #449, identifying the reviewed revision:

- **Accept the residual memory risk for this candidate.** The historical 102.691 MiB exceedance remains in evidence. A wide WebKit import/delete sequence may exceed 96 MiB again even when registry cleanup is complete. Keep the exact fixture and limits. Require investigation of each new failure before any retry or future acceptance. This decision addresses only the memory finding. Separate performance requirements, physical-device and accessibility qualification, repository approval and production activation retain their own gates.
- **Require causal evidence before accepting the risk.** Keep G01 open and collect targeted data in the next informative diagnostic run. Break out PSS by process and process lifetime, sample before and after main-worker termination and browser exit, and retain a matched same-runner comparison with engine and host details. Keep that diagnostic separate from the unchanged acceptance measurement. A reproducible trend tied to an application ownership boundary warrants a fix and requalification.

The shared two-engine comparator remains the regression guard. The PR #449 focused runs add coverage and publish artifacts even after a failed score. Preserve the 96 MiB limits, 500 MiB recovery peak, the wide fixture and zero logical post-delete counts. No owner risk authorization is recorded here, and this technical recommendation does not close G01, G11 or requirement 148 by itself.

## Verified artifacts

| Artifact | Recomputed SHA-256 |
| --- | --- |
| [Original WebKit](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/48487966786/artifacts/16375451753) | `76a7daca809e0ce598f8fd6d4395603202e4c3c781013fe9d0378f45f99d3576` |
| [Same-head WebKit retry](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/48487966786/artifacts/16375989186) | `4192f8615fcfaa385f8209a022d5ab16e17ade6bab28bbd7fbf3b9c7425cf258` |
| [Original Chromium control](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/48487966786/artifacts/16375016697) | `cd5508c0eeca198e34e6ae5e60a02dc777b2f3e0f80673082d71f7fe52446815` |
| [Focused WebKit shard 1](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/48497769124/artifacts/16380165688) | `3a478280f437c25407a97c46cd4a22106b165f28e66d567865132948a93cab0b` |
| [Focused WebKit shard 2](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/48497769124/artifacts/16379481020) | `e507cee29a93ef8cdb702d77853b940304799b3425bfe89fd9c90789777150ed` |
| [Focused Chromium control](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/48497769124/artifacts/16379116114) | `08fe6f226f13da4ed44c5414753f139ac179190062bedeac6dc7d377b65a36a6` |
