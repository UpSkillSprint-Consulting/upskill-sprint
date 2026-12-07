# Phase 1.3.1–1.3.9 implementation register
Dependency PR #440 merged at `ae35c05a722075114d49687ab147a759c3c94b45`. PR #441 targets main. See the [execution register](PHASE_1_3_EXECUTION_REGISTER.md) for revision-specific workflow results and acceptance gates.

## 2026-12-06 continuation at arrival head c4e6b775

The status table below contains historical evidence from earlier commits. It does not make those runs evidence for the current remediation. A fresh arrival-head run passed 354/354 native tests; remediation code commit `9b0707ebe320d0dbb546a7878c3da4870d9f1c06` passes 358/358. ZIP extraction-version consistency, cumulative XLSX budgets/deadlines, late-CRC rollback, XML limits/well-formedness, OPC target handling, null-prototype output, shared error normalization, portable probes, and a strict registry benchmark comparator were added or hardened.

The arrival-head record below is historical. At the handoff revision `6b368941`, Chromium/WebKit e2e, hosted-Linux registry benchmarks and all five workflows passed. The [execution register](PHASE_1_3_EXECUTION_REGISTER.md) tracks the follow-up revision, original-corpus evidence gaps and independent human security acceptance. Production imports are disabled.

| Package | Status / acceptance (updated 2026-12-05, head after 1c9fd6a) |
|---|---|
| 1.3.1A–F | Protocol v1, source integrity, progress, accounting, ACK, columnar encodings implemented and tested (unit and browser) |
| 1.3.1G | ZIP container + bounded DEFLATE implemented within owner ceilings; owner approval for qualification recorded; independent security acceptance pending |
| 1.3.1H | Session binding, revocation and termination integrated; e2e revoke → STALE_SESSION |
| 1.3.1I | Column store implemented; current browser/PSS measurement and expanded workload evidence pending |
| 1.3.1J | Historical CI is recorded; exact-new-commit CI and human acceptance pending |
| 1.3.2–1.3.3 | Excel xlsx/xlsm adapter and locations (sheets, tables, names, spills, custom A1) implemented |
| 1.3.4 | CSV/TSV implemented (encodings, delimiter detection, blank lines) |
| 1.3.5 | JSON implemented (depth 64, duplicate-key policy, prototype safety, precision) |
| 1.3.6 | Clipboard and manual entry implemented |
| 1.3.7 | Cross-parser security remediated (SEC-01..07, SEC-11) |
| 1.3.8 | End-to-end integration behind the activation gate; production remains disabled |
| 1.3.9 | 16 AI role reviews recorded; remediation native-green; browser/PSS/corpus/CI findings and human acceptance pending |

Full traceability, findings register, limitations and outstanding approvals: PHASE_1_3_TRACEABILITY_AND_FINDINGS.md.

Wire payload bytes are structural estimates of typed buffer bytes and UTF-16 dictionary storage, not structured-clone heap or actual wire byte measurements. No arbitrary metadata accepted in this first protocol subset. Numeric null bitmap uses 0/1, boolean encoding 0 null/1 false/2 true, text code 0 null and positive 1-based dictionary index. No coercion. Temporal values require later canonical type validation, mixed/unknown values require a tagged encoding. Caller supplies explicit provisional test limits; no production default byte limits. Parent must actually verify immutable source independently; result hash comparison alone is not verification. Stage is not a registry mutation API. No production callers or network/persistence introduced. Final acceptance requires all R130-01..07, current-main exact-head regression, real Chromium/WebKit worker tests, independent review and owner approval. Do not begin production parser code before transport acceptance.

## Transport integration increment

Internal fixed-child transport verifies Blob hash before dispatch, binds task identity, enforces exact message validation, acknowledges accepted batches, owns buffers by transfer, independently charges dictionary metadata and terminates on malformed messages, abort, deadline or failed authorization check. Fake-child integration tests added; actual nested-browser worker, source hash cancellation during WebCrypto, cumulative allocation/heap calibration, true sender-side ACK discipline and production authorization wiring remain pending. No parser or registry mutation introduced. CI pending.

## Phase 1.3.1I–J capacity and closeout increment
Previous head 2cdede2: 191 native, 11 navigation, actual Chromium/WebKit nested worker success for 10k/100k cells and revocation. New capacity benchmark runs 100k, 500k, 1M, 5M tall and 5M wide numeric cells, fresh browser per case, samples whole browser process-tree proportional resident memory (PSS) using Linux /proc; includes both workers and browser overhead. Polling misses instantaneous peaks and cannot isolate JS heaps. Reports throughput inputs, transport time, responsiveness, post-progress cancellation and sample quality. No numerical production ceiling adopted until measured evidence and review. Source verification caller-visible deadline/abort bounded; WebCrypto itself not interruptible. Actual production session/registry wiring remains disabled and is a distinct outstanding gate. Independent auditor must verify all implementation, test and resource claims before phase acceptance; no parser code or activation authorized.

## Verified capacity results
See PHASE_1_3_1_PERFORMANCE_EVIDENCE.md for measured results on 34c20c7: all ten numeric capacity cases passed, including both 5M shapes, with cancellation and sampled PSS evidence. Numeric capacity evidence gate passed on that revision; mixed/text/archive workload calibration, production resource policy, production lifecycle integration and independent review remain open. Full regression was still running at capture.

## Resource policy and lifecycle audit increment (2026-12-05)
Head 5d413887: core validation 198 native / 11 navigation passed; browser workflow 47577949150 passed both engines, including 14 ingestion and six archive scenarios. Mixed 5M tall Chromium 970.7 ms / 100125696 incremental PSS bytes, WebKit 389 ms / 238911488 bytes; mixed 5M wide Chromium 5285.5 ms / 454365184 bytes, WebKit 3310 ms / 598952960 bytes, highest absolute sampled PSS 882915328 bytes. The 200 MiB archive stress case used a deliberately relaxed ratio of 1000, not the proposed production ratio of 100. Node archive timings are not browser heap guarantees. PSS misses transient peaks and includes browser overhead.

Provisional engineering policy: source 50 MiB, expanded ZIP 200 MiB, 10000 entries, ratio 100:1 at or above 1 MiB; staged encoded payload 80 MiB and batch 1 MiB; existing dataset row/cell/column/string/metadata ceilings retained. The 80 MiB envelope covers measured mixed payload of 66360000 bytes with headroom; it does not guarantee physical memory availability, or cover every theoretical string-heavy combination. Width, source, timing and structural limits are constrained at the private workspace entry. The bounded ZIP wrapper is available for future adapters; raw ZIP primitive remains for stress tests. JSON depth 64 is a reserved future parser requirement, not implemented JSON validation. Policy is not owner approval, and imports remain disabled. Explicit invalid lifecycle input no longer wedges the busy lock; disposed registration replies suppressed.

Remaining: exact-head CI, high-cardinality text and browser archive measurements, parser-integrated memory/ZIP limits, actual role matrix and independent review. No live parser or registry registration is enabled. The private worker-local generation is not the external authorization epoch; the session owns external revocation via worker termination. Do not claim live authorization or audit acceptance from these tests.

## High-cardinality calibration increment
Add unique six-character text values, with 100k and 140k tall and 140k wide cells, in both browser engines. The current metadata cap of 1M units constrains fully unique six-character dictionaries to fewer than 142857 cells even when the 5M cell ceiling is not reached. Each unique value costs seven metadata units plus column overhead; encoded cost is 20 bytes per cell. Tests assert exact bytes, strings and first value and require cancellation. The fixtures are synthetic transport workloads, not actual file parsing. Browser archive measurements and independent review remain outstanding. Core validation on 291262c passed; new benchmark CI pending.

## Browser archive calibration and remediation increment
High-cardinality evidence on 90d034e and browser archive evidence on c141d7c are now recorded in PHASE_1_3_1_PERFORMANCE_EVIDENCE.md. All 18 pre-remediation browser archive scenarios passed, but native WebKit chunk size, memory and responsiveness exposed a high-severity downstream delivery issue and unresolved native allocation risk. baafb76 bounds delivered chunks to 64 KiB, serializes extraction, and fails closed; 7b1e969 and fb67ba3 add native and browser regression assertions. New-head CI must verify these fixes. Existing ceilings remain provisional; no increase or owner approval. Native decompression memory, aggregate multi-entry workload and independent review remain open. Phase 1.3.2 and actual imports remain gated.

## Post-remediation verification and resource qualification
On fb67ba3 all 18 browser archive scenarios passed; 64 KiB delivery and first-chunk abort verified in both engines; core validation passed. WebKit 200 MiB archive absolute sampled PSS was 916910080 bytes and maximum main-thread timer gap 370 ms. ZIP-01 delivery and ZIP-02 concurrency regression verified on that revision; ZIP-03 native allocation remains open.
69558e2 adds aggregate 200 MiB success, aggregate 201 MiB rejection and repeated 32 MiB imports with recovery sampling; 7da2638 bounds individual source reads to 64 KiB using a pull-driven stream; a7fb579 adds native regressions. See performance evidence for provenance. New-head CI, multi-entry measurements, bounded native decompression qualification, independent audit and owner approval remain pending. No resource ceiling increase, merge or activation. Phase 1.3.2 gated.

## Bounded decoder qualification increment
ZIP-03 remains open. 891ed85 introduces a separate bounded-output raw DEFLATE candidate; f543ca1 strengthens cancellation on iterator resume. Differential/adversarial tests be5634f and da9d9b0 cover 99 zlib comparison cases plus malformed-stream and cancellation checks. 1b9ae9e extends browser qualification to comparative native/candidate single-entry, aggregate, cancellation and repeated imports (36 scenarios, 44 execution attempts across both engines). Active ZIP extraction is unchanged; candidate has no production caller. Qualification still requires actual CI evidence, memory/CPU and interoperability review, independent audit, and explicit owner approval before any switch or phase closure. Existing ceilings and import gate remain unchanged.

## Integrated decoder security and fairness increment
Comparative evidence on 3a55510: 44 browser attempts and five CI workflows passed, but candidate sampled PSS increased in WebKit and processing time increased in both engines. See performance evidence for measurements. Do not select the candidate unconditionally.
f489f82 optimizes history copies and lookup tables and introduces block limits. 67fcb26 integrates a qualification-only route with shared archive integrity and ownership checks; 60c791a benchmarks it directly. Core validation on ac132d9 passed; optimized browser evidence pending. Self-audit DEF-01: empty blocks could delay event-loop cancellation without output. 8d43d35 adds cooperative checkpoints every 64 blocks, 282d744 handles them without delivering data and starts the cooperative deadline before compressed-entry reading, 6291d3e adds regression tests. Supervisor termination remains required for stalled I/O or consumer callbacks. Latest CI, optimized performance review, independent audit and owner approval are outstanding. Default extraction unchanged; no imports, deployment or merge.

## Final qualification decision record
Optimized integrated decoder on ac132d9 passed 44 browser attempts and core validation; measurements recorded in performance evidence. Propose bounded decoder for future parser qualification on security grounds (pre-write expansion enforcement), not because of universal PSS improvement. WebKit still consumes more sampled incremental PSS in paired cases. Default unchanged; explicit owner approval and independent acceptance required. d6b29fb core passed after fairness remediation. Exact-head browser/regression evidence and independent audit are pending. No review submissions observed on PR #441. Retain provisional ceilings and closed activation gate; phase 1.3.2 remains gated. No further feature expansion required to prepare independent review.
