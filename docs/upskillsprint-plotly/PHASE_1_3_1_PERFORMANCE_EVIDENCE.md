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

