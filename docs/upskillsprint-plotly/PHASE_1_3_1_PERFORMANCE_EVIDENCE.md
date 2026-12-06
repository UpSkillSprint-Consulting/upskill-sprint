# Phase 1.3.1I performance evidence and independent review handoff

Measured PR head: 34c20c7f126f4344b06013150ec33af900cb81be.
Browser workflow 47576349688, ingestion-benchmark job 145850424274: success.
Core workflow 47576349686: 191/191 native, 11/11 navigation.
Full regression 47576349796 was still running at evidence capture.

| Rows | Columns | Cells | Chromium ms | WebKit ms | Chromium incremental sampled PSS bytes | WebKit incremental sampled PSS bytes |
|---:|---:|---:|---:|---:|---:|---:|
| 10000 | 10 | 100000 | 49.1 | 54 | 21965824 | 58843136 |
| 50000 | 10 | 500000 | 98.8 | 126 | 24723456 | 71873536 |
| 100000 | 10 | 1000000 | 162.3 | 218 | 34332672 | 97249280 |
| 500000 | 10 | 5000000 | 430.1 | 766 | 90483712 | 209654784 |
| 2500 | 2000 | 5000000 | 1298.2 | 1569 | 268829696 | 333889536 |

All ten numeric transport and post-progress cancellation cases passed. Maximum main-thread timer gap 22 ms, cancellation notification-to-result 0–1 ms (timer resolution). All recorded samples were complete; maximum sampling gap approximately 66.4 ms. PSS is sampled Linux whole-browser process-tree proportional memory, not an exact instantaneous peak or isolated worker heap. Wide cases cost substantially more than tall cases; 5M cells alone is not a safe memory bound. Largest absolute sampled PSS 616074240 bytes (WebKit wide). No production memory ceiling approved. Retain existing structural limits as test boundaries only. Mixed/string-heavy, archive expansion, low-memory devices and repeated-run variability remain unmeasured. No parser performance claims.

## Independent reviewer assignment (not an independent review)
Review exact candidate head and current main. Verify R130-01–07; reproduce core, browser, capacity and regression results. Specifically test schema extras/sparse arrays, sender ACK causality (queued batches), cancellation during hashing, deadline after validation, ZIP local/central/descriptor agreement, canonical collision and hierarchy, decompression bounds/CRC, repeated entry extraction, actual memory accounting including metadata, and production session/registry isolation. Confirm all findings have severity, reproduction, disposition, fix commit and regression tests. Do not mark accepted until independently verified, production authorization boundary resolved, resource policy approved, and fresh exact-head CI passes. No merge/deployment or actual-import activation authorized. Phase 1.3.2 remains gated.


## High-cardinality text evidence (head 90d034e; workflow 47579170876, job 145859413215)
All six cases passed with cancellation. Values below are milliseconds and incremental sampled whole-browser PSS bytes.
| Shape | Chromium ms | WebKit ms | Chromium PSS delta | WebKit PSS delta | Metadata units |
|---|---:|---:|---:|---:|---:|
| 10000 x 10 | 124.9 | 220 | 43471872 | 113599488 | 700040 |
| 14000 x 10 | 171 | 314 | 51249152 | 85237760 | 980050 |
| 70 x 2000 | 240.7 | 362 | 64977920 | 143852544 | 990000 |

## Browser archive evidence (head c141d7c; workflow 47579728299, job 145861181650)
18/18 scenarios passed on the pre-remediation candidate. Total time includes fixture fetch; memory includes the entire browser process tree, excludes the fixture server, and is sampled rather than instantaneous.
| Expanded MiB / method | Chromium total ms | WebKit total ms | Chromium incremental PSS bytes | WebKit incremental PSS bytes |
|---|---:|---:|---:|---:|
| 1 stored | 47.4 | 90 | 19972096 | 68938752 |
| 16 stored | 476.1 | 706 | 69153792 | 297188352 |
| 32 stored | 896.3 | 1428 | 120451072 | 474996736 |
| 16 deflated | 151.7 | 436 | 37990400 | 128523264 |
| 64 deflated | 429.8 | 1612 | 65933312 | 341804032 |
| 200 deflated | 1362.6 | 4713 | 137338880 | 589246464 |

Both engines rejected a 1028.6:1 compression-ratio fixture and 201 MiB expanded fixture before delivering output. At 200 MiB WebKit reached 873885696 bytes absolute sampled PSS. WebKit delivered 64 MiB in one chunk in the 64 MiB case; cancellation of 16 MiB delivered all 16 MiB before abort, versus 65536 bytes in Chromium. Largest observed main-thread timer gap was 485 ms (WebKit 32 MiB stored); maximum sampling gap 154.5 ms. No partial samples recorded in these 18 cases.

### Self-audit findings and remediation (not independent acceptance)
- ZIP-01 high: engine-dependent chunk sizes and delayed downstream cancellation. Fix baafb76 caps consumer delivery at 65536 bytes, checks abort between deliveries and copies chunks to isolate backing storage. Regression tests 7b1e969; browser assertions fb67ba3. Verification pending on the new head.
- ZIP-02 medium: concurrent entry extraction could multiply active decompression allocations. Fix baafb76 serializes per-archive extraction, invalidates on extraction or consumer failure and releases active state in finally. Regression tests 7b1e969. Verification pending.
- ZIP-03 high, unresolved: native decompression allocations are not bounded by downstream slice size; WebKit memory and responsiveness remain concerning. Evaluate a bounded decoder or conservative engine/device resource policy before activation. No ceiling increase or production approval.
- ZIP-04 outstanding: synthetic single-entry tests do not demonstrate actual parser, multi-entry aggregate memory, low-memory device or repeated-run behavior. Keep parser and production activation gated.
Independent review, current-head CI and owner approval remain required. No production activation, deployment or merge authorized.

## Post-remediation evidence (head fb67ba3; workflow 47580257232, job 145862843883)
18/18 cases passed. Maximum downstream delivery 65536 bytes in both engines; WebKit first-chunk cancellation delivered 65536 instead of 16777216 bytes, and total case time fell from 422 to 66 ms. Both rejection cases delivered zero bytes. At 200 MiB, Chromium total 1266.2 ms, absolute sampled PSS 353923072 bytes; WebKit 3447 ms, absolute PSS 916910080 bytes. Maximum main-thread timer gap 370 ms (WebKit stored 32 MiB). These are single runs, not controlled estimates of improvement. ZIP-01 downstream bound verified; ZIP-02 native regression passed on fb67ba3. ZIP-03 remains open: native allocations are not bounded by downstream chunk size.

### Resource qualification increment
69558e2 extends browser fixtures to eight-entry 200 MiB aggregate success, three-entry 201 MiB aggregate rejection and three repeated 32 MiB eight-entry imports in the same browser/page with fresh workers, recording before/after-500ms PSS. 7da2638 replaces whole-entry Blob streams with pull-driven 64 KiB source slices, including stored entries; a7fb579 adds native source-slice and aggregate-limit regression tests. This bounds individual input reads and downstream delivery, not the native inflater's allocations, inspection's whole-source buffer, or total heap. No new dependency or production ceiling change. A bounded-output decoder or fail-closed policy still needs qualification for ZIP-03; repeated runs are not proof of absence of leaks. CI and independent review pending. No activation.

## Bounded DEFLATE qualification candidate
891ed85 implements a separate RFC 1951 candidate with 32 KiB history, 64 KiB output chunks and bounded per-tree lookup tables; rejects invalid tree/block/distance/length, truncation, trailing bytes and expansion past the exact declaration. f543ca1 checks cancellation immediately on iterator resume. be5634f and da9d9b0 add 35 configuration/data differential cases plus 64 deterministic corpus cases against Node zlib and targeted malformed-stream/cancellation checks. All are pending CI verification.
1b9ae9e adds browser-only comparative qualification for native versus candidate decoding: 16/64/200 MiB single-entry, 200 MiB eight-entry, cancellation and repeated 32 MiB eight-entry runs. Candidate fixture verifies CRC and length and retains the existing ZIP inspection policy. It reads a whole compressed entry bounded by source policy; this is not a constant-space input reader. Decoder heap, cumulative allocation/GC, CPU work on hostile block streams, cancellation fairness, input retention, real-world interoperability and dependency-free implementation security require independent review. Candidate is NOT wired into production or the active ZIP extraction path. Do not close ZIP-03 until qualified and independently accepted. No resource ceiling change.

## Comparative qualification evidence (3a55510)
Workflow 47581146134, browser archive job 145865630710: 44 execution attempts passed; all five candidate workflows passed. 99 differential cases passed with core validation. Native versus candidate incremental sampled whole-browser PSS bytes and total milliseconds:
| Browser | Workload | Native bytes | Candidate bytes | Native ms | Candidate ms |
|---|---|---:|---:|---:|---:|
| Chromium | 16 MiB | 45692928 | 24068096 | 213.5 | 507.9 |
| Chromium | 64 MiB | 83553280 | 34493440 | 616.6 | 1980.1 |
| Chromium | 200 MiB | 102318080 | 66896896 | 1709.6 | 6000.2 |
| Chromium | 200 MiB / 8 entries | 105509888 | 77329408 | 1904.6 | 6635.2 |
| Chromium | 32 MiB repeated | 81652736 | 33324032 | 310.4 | 1094 |
| WebKit | 16 MiB | 76906496 | 101991424 | 418 | 809 |
| WebKit | 64 MiB | 143757312 | 172685312 | 1535 | 3298 |
| WebKit | 200 MiB | 266646528 | 331661312 | 4820 | 11742 |
| WebKit | 200 MiB / 8 entries | 253734912 | 296557568 | 4891 | 8610 |
| WebKit | 32 MiB repeated | 112299008 | 129483776 | 827 | 1575 |

Repeated workload times are last iteration, peaks span all three. Both routes cancelled after 65536 delivered bytes. Native aggregate rejection delivered zero. After 500 ms on the third repeated run Chromium native/candidate retained absolute PSS 185345024/185831424 bytes and WebKit 359117824/363053056 bytes. These are not leak guarantees. Bounded decoder reduces Chromium sampled incremental PSS but increases WebKit sampled PSS and slows both. Unconditional replacement NOT accepted.

### Optimization and isolated integration
f489f82 halves lookup entry width, bulk copies eligible history runs, adds a 1M block ceiling and checkpoint callback. 67fcb26 exposes an internal qualification-only readZipEntryCandidate sharing archive state, CRC and fail-closed handling; default readZipEntry remains native. 60c791a benchmarks this integrated route rather than duplicate fixture code. 965d37b and ac132d9 add block/checkpoint and archive security regressions. Cooperative 300s candidate decoding deadline starts after compressed entry read; supervisor termination still required for stalled I/O, consumers or uninterruptible work. Candidate still allocates whole compressed entry. All new-head verification pending. ZIP-03 remains open; no production activation, limit increase or independent acceptance.

## Optimized integrated decoder evidence (ac132d9)
Browser job 145879666383, workflow 47585572466: 44 attempts passed; core validation 47585572422 passed. Times in ms, incremental sampled whole-browser PSS in bytes.
| Engine | Workload | Native ms | Bounded ms | Native PSS delta | Bounded PSS delta |
|---|---|---:|---:|---:|---:|
| Chromium | 16 MiB | 213.3 | 267.7 | 45518848 | 25239552 |
| Chromium | 64 MiB | 716.3 | 878.3 | 88608768 | 39680000 |
| Chromium | 200 MiB | 1806.9 | 2458.2 | 103609344 | 69665792 |
| Chromium | 200 MiB / 8 entries | 1703.6 | 2811 | 111284224 | 73655296 |
| Chromium | 32 MiB repeated | 279.6 | 341.8 | 85818368 | 35835904 |
| WebKit | 16 MiB | 437 | 443 | 74435584 | 93381632 |
| WebKit | 64 MiB | 1549 | 1728 | 141189120 | 164139008 |
| WebKit | 200 MiB | 4630 | 5418 | 274203648 | 321231872 |
| WebKit | 200 MiB / 8 entries | 4871 | 5470 | 269878272 | 288265216 |
| WebKit | 32 MiB repeated | 801 | 840 | 107763712 | 109471744 |

Repeated times are last iteration; peaks span all iterations. Optimized bounded decoding materially narrows the processing-time gap, but WebKit incremental PSS remains higher than native in these runs. Candidate peak absolute PSS on WebKit single-entry 200 MiB was 606255104 bytes. No device-independent heap claim. Proposed engineering selection: bounded decoder for future parser qualification because it enforces expansion before writing output, subject to independent review and explicit owner acceptance; do not switch default now. Native retained only as existing comparison path pending decision. ZIP-03 remains open for whole-source allocations, hostile input work, real parser and low-memory-device qualification. No ceiling increase.

DEF-01/02: d6b29fb core validation 47585782922 passed after cooperative empty-block checkpoints and deadline moved before compressed-entry read. Browser and full regression for that revision were outstanding at observation. No independent PR review submissions were present. Do not treat self-audit or CI as independent acceptance. The release gate remains closed; no new scope beyond closure requirements.

## Phase 1.3.2–1.3.8 end-to-end import capacity (head 3fa8954; workflow 47590959765)
Real pipeline: in-page generated source → workspace-worker SHA-256 fingerprint → ingestion child (adapter, typing, columnar encoding) → ACK transport → stage → atomic registry registration. The bootstrap with imports enabled is test-only. Each case ran in a fresh browser. Times are wall-clock in the page. Memory is the incremental sampled PSS of the whole browser process tree (all workers plus browser overhead, transient garbage included, polled every 50 ms). It is not an exact peak and not a JS heap measurement.

| Case | Source | Chromium discover / validate / import ms | WebKit discover / validate / import ms | Chromium Δ PSS | WebKit Δ PSS |
|---|---|---|---|---:|---:|
| CSV numeric 1M cells (100k×10) | ~8 MB | 362 / 543 / 1353 | 328 / 348 / 1397 | 215 MB | 340 MB |
| CSV numeric 5M cells (500k×10) | ~41 MB | 1665 / 2576 / 7084 | 1105 / 1632 / 7158 | 831 MB | 1279 MB |
| CSV mixed 1M (text 5,000 labels, booleans, blanks) | ~7 MB | 276 / 365 / 1249 | 231 / 251 / 1437 | 170 MB | 275 MB |
| JSON records 1M (100k×10) | ~12 MB | 619 / 641 / 1509 | 984 / 1026 / 2082 | 309 MB | 460 MB |
| CSV wide 2M (1,000×2,000) | ~11 MB | 630 / 815 / 2258 | 451 / 677 / 2825 | 342 MB | 529 MB |

End-to-end qualification (`import-e2e` job, both engines passed):
- CSV/TSV/JSON/manual/clipboard and real workbooks (table, workbook name, dynamic-array spill, 1904 dates, xlsm, custom A1 range) imported with exact values.
- An invalid value blocked the import with nothing registered.
- A 1M-cell import completed; cancellation took about 150–195 ms.
- Revocation discarded the workspace.
- Hostile workbooks were rejected: entity expansion, path traversal and legacy OLE. An oversized sparse sheet was flagged.
- The real wizard UI flow (file chooser through to summary) passed in Chromium and WebKit.

Full regression 47590959693: baseline main ae35c05, 3893 → 4024 tests, 173/173 existing failures, added/changed/missing/skipped 0, accepted:true.

Finding PERF-04 (high, open): incremental memory at the 5M-cell ceiling is 0.8–1.3 GB sampled PSS. It is driven by transient parse strings in the child, staged chunks, decoded rows and the row-based registry representation (Phase 1.1 design). The 5M ceiling is functionally achievable, but it is not safe for low-memory devices. Owner decision required: device-memory gating, a lower default ceiling, or a columnar registry in a later phase. No ceiling was changed.
