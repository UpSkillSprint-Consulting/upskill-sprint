# Phase 1.3.1–1.3.9 implementation register
Dependency: PR #440 merged at ae35c05; current main integrated and PR #441 retargeted. Exact-head acceptance pending. No actual imports or access changes.

| Package | Status / acceptance |
|---|---|
| 1.3.1A | Internal v1 exact child batch/progress/result and parent ACK/cancel schemas implemented; tests pending |
| 1.3.1B | Worker-only bounded whole-Blob SHA-256 verification primitive; actual worker ownership wiring pending |
| 1.3.1C | Fixed source total progress validation; supervisor wiring pending |
| 1.3.1D | Independent numeric/text/boolean payload byte, cell and expanded-string counters; metadata budget and actual heap measurement pending |
| 1.3.1E | Receiver stage contiguous sequence and pending ACK invariant; real private channel and ACK dispatch integration pending |
| 1.3.1F | Columnar numeric/boolean/string dictionary chunks, exclusive transferable buffer validation; mixed types, full adapter mapping and actual transfer tests pending |
| 1.3.1G | ZIP security design R130-06 only; no ZIP reader yet |
| 1.3.1H | Stage authorization callback and discard primitive; actual session binding, child termination, timeout and ledger integration pending |
| 1.3.1I | Benchmarks and measured resource ceilings pending |
| 1.3.1J | Exact-head CI, integrated browser tests and independent audit pending |
| 1.3.2 | Excel parser pending transport acceptance |
| 1.3.3 | Excel locations pending Excel reader |
| 1.3.4 | CSV/TSV pending transport acceptance |
| 1.3.5 | JSON pending transport acceptance |
| 1.3.6 | Clipboard/manual pending transport acceptance |
| 1.3.7 | Parser security enforcement pending |
| 1.3.8 | End-to-end integration and regression pending |
| 1.3.9 | Independent audit and remediation pending |

Wire payload bytes are structural estimates of typed buffer bytes and UTF-16 dictionary storage, not structured-clone heap or actual wire byte measurements. No arbitrary metadata accepted in this first protocol subset. Numeric null bitmap uses 0/1, boolean encoding 0 null/1 false/2 true, text code 0 null and positive 1-based dictionary index. No coercion. Temporal values require later canonical type validation, mixed/unknown values require a tagged encoding. Caller supplies explicit provisional test limits; no production default byte limits. Parent must actually verify immutable source independently; result hash comparison alone is not verification. Stage is not a registry mutation API. No production callers or network/persistence introduced. Final acceptance requires all R130-01..07, current-main exact-head regression, real Chromium/WebKit worker tests, independent review and owner approval. Do not begin production parser code before transport acceptance.

## Transport integration increment

Internal fixed-child transport verifies Blob hash before dispatch, binds task identity, enforces exact message validation, acknowledges accepted batches, owns buffers by transfer, independently charges dictionary metadata and terminates on malformed messages, abort, deadline or failed authorization check. Fake-child integration tests added; actual nested-browser worker, source hash cancellation during WebCrypto, cumulative allocation/heap calibration, true sender-side ACK discipline and production authorization wiring remain pending. No parser or registry mutation introduced. CI pending.

## Phase 1.3.1I–J capacity and closeout increment
Previous head 2cdede2: 191 native, 11 navigation, actual Chromium/WebKit nested worker success for 10k/100k cells and revocation. New capacity benchmark runs 100k, 500k, 1M, 5M tall and 5M wide numeric cells, fresh browser per case, samples whole browser process-tree proportional resident memory (PSS) using Linux /proc; includes both workers and browser overhead. Polling misses instantaneous peaks and cannot isolate JS heaps. Reports throughput inputs, transport time, responsiveness, post-progress cancellation and sample quality. No numerical production ceiling adopted until measured evidence and review. Source verification caller-visible deadline/abort bounded; WebCrypto itself not interruptible. Actual production session/registry wiring remains disabled and is a distinct outstanding gate. Independent auditor must verify all implementation, test and resource claims before phase acceptance; no parser code or activation authorized.

## Verified capacity results
See PHASE_1_3_1_PERFORMANCE_EVIDENCE.md for measured results on 34c20c7: all ten numeric capacity cases passed, including both 5M shapes, with cancellation and sampled PSS evidence. Numeric capacity evidence gate passed on that revision; mixed/text/archive workload calibration, production resource policy, production lifecycle integration and independent review remain open. Full regression was still running at capture.
