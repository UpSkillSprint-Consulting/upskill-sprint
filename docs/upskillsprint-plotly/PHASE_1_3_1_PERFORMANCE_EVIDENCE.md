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
