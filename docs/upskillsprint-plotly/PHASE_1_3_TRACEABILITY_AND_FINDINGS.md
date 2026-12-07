# Phase 1.3 traceability matrix, findings register, limitations and dependencies

Branch `feature/pyplot-ingestion-protocol` (PR #441). Base: main ae35c05 (PR #440 merged).
Review status: the reviews below were run by **AI agents in separate contexts**. They are not human independent acceptance, and no approving human review has been recorded. Imports remain **disabled in production**: `dataset.worker.mjs` wires `ingestion-disabled.worker.mjs` and never passes `importsEnabled`.

## Current-head reconciliation (2026-12-06)

- Base/merge-base: `ae35c05a722075114d49687ab147a759c3c94b45`; arrival head: `c4e6b77576186f307f154827f1909e1b84489f2d`.
- Arrival-head native baseline: 354/354. Remediation code commit `9b0707ebe320d0dbb546a7878c3da4870d9f1c06`: 358/358 with zero failures, skips or cancellations.
- Focused current results: DEFLATE/ZIP 22/22, XLSX 16/16, real ingestion stack 10/10, comparator 1/1.
- Current remediation and role-specific dispositions are recorded in `PHASE_1_3_EXECUTION_REGISTER.md` and `audits/phase-1.3/PHASE_1_3_SPECIALIST_AUDITS.md`.
- The browser and full regression workflows passed at handoff revision `6b368941`. The execution register links each workflow and limits the PERF-04 disposition to the measured hosted-Linux workload. Original security-corpus evidence and independent human acceptance remain open.

## 1. Requirement traceability matrix

| Req | Requirement (mandate) | Implementation | Automated evidence | Status |
|---|---|---|---|---|
| 1.3.1A | Protocol v1: prepare/progress/batch/ACK/terminals, exact schemas | `ingestion-protocol.mjs`, `ingestion-transport.mjs`, `ingestion-sender.mjs` | `pyplot-ingestion-protocol`, `pyplot-ingestion-transport`, `pyplot-ingestion-supervisor` tests; browser e2e | Implemented |
| 1.3.1B | Source integrity: worker-side SHA-256, re-verify on validate/import | `source-verification.mjs`, `ingestion-service.mjs` (fingerprint, `Source changed since it was opened`) | `pyplot-ingestion-service`; e2e | Implemented (ARC-10: hashed twice per op, documented) |
| 1.3.1C | Progress in source-byte units, monotonic, reaches total | `ingestion-protocol.mjs`, `worker-entry.mjs` (total = 2×size), `worker-client.mjs` | protocol/supervisor tests; e2e progress | Implemented |
| 1.3.1D | Independent accounting: cells, bytes, dictionary metadata | `ingestion-stage.mjs`, `createDictionaryState` (task scope) | stage/protocol tests; capacity benchmark | Implemented |
| 1.3.1E | ACK with random receipts, bounded in-flight | `ingestion-sender.mjs`, `ingestion-transport.mjs` | transport tests | Implemented |
| 1.3.1F | Columnar encodings (numeric/boolean/text/mixed) | `ingest/batch-encoder.mjs` | `pyplot-ingest-typing`, protocol tests | Implemented |
| 1.3.1G | ZIP container + bounded DEFLATE within owner ceilings | `zip-container.mjs`, `deflate-bounded.mjs`, `ingestion-policy.mjs` | `pyplot-zip-container`, `pyplot-deflate-bounded`; archive browser scenarios | Implemented; owner approval recorded in source (SEC-08); independent security acceptance pending |
| 1.3.1H | Authorization: session binding, revocation, termination | `ingestion-lifecycle.mjs`, `worker-entry.mjs`, `session.mjs` | `pyplot-session`, `pyplot-cancellation`; e2e revoke → STALE_SESSION | Implemented |
| 1.3.1I | Performance/capacity qualification | registry/import benchmark scripts, CI `registry-benchmark` | Schema-v7 comparators passed on both engines at `6b368941` | Verified for the hosted-Linux matrix |
| 1.3.1J | Closure: CI at the exact head, regression comparison | `.github/workflows/pyplot-browser.yml` (`import-e2e`, `import-benchmark`) | historical runs listed in §6 | New-commit exact-head CI and human acceptance pending |
| 1.3.2 | Excel parser (xlsx/xlsm), OPC safety, styles, dates 1900/1904 | `ingest/xlsx-adapter.mjs`, `ingest/xml-reader.mjs` | `pyplot-xlsx-adapter`, `pyplot-xml-reader`; hostile workbook e2e | Implemented |
| 1.3.3 | Excel locations: sheets, tables, ranges, names, spills; preview/config | `xlsx-adapter.mjs` discover, `import-wizard-live.mjs` (custom A1, oversize marking) | xlsx tests; e2e table/name/spill/custom range | Implemented |
| 1.3.4 | CSV/TSV: encodings, delimiter detection, quoting, blank lines | `ingest/delimited-adapter.mjs`, `ingest/text-decoder.mjs` | `pyplot-delimited-adapter`, `pyplot-text-decoder`; e2e | Implemented |
| 1.3.5 | JSON: depth 64, duplicate keys, prototype safety, precision | `ingest/json-reader.mjs`, `ingest/json-adapter.mjs` | `pyplot-json-reader`, `pyplot-json-adapter` | Implemented |
| 1.3.6 | Clipboard and manual entry | `import-wizard-live.mjs` (clipboard → delimited Blob; manual → JSON Blob) | `pyplot-import-wizard-live`; e2e | Implemented |
| 1.3.7 | Cross-parser security | xml-reader bounds, zip policy, preview bounds (SEC-01), null-proto (SEC-02), failure sanitising (SEC-06) | security tests in each adapter suite, `pyplot-activation-gate` | Implemented; AI-reviewed |
| 1.3.8 | End-to-end integration behind the activation gate | `worker-entry.mjs` (`importsEnabled`), wizard live mode, `scripts/pyplot-fixtures/live-import.worker.mjs` (test only) | `scripts/pyplot-browser-import-e2e.mjs` both engines; production gate check | Implemented; production activation not authorized |
| 1.3.9 | Multi-perspective audit and remediation | persistent register and specialist compendium | 16 role records plus native regressions | In progress; browser/PSS/corpus/CI findings and human acceptance pending |

## 2. Findings register

Fields: ID, source, severity, summary, disposition, commit, test/evidence. "AI" means a separate-context agent reviewer.

### Security (AI security review)
| ID | Sev | Summary | Disposition | Commit | Evidence |
|---|---|---|---|---|---|
| SEC-01 | Medium | Preview text not bounded at the trust boundary | Fixed: `PREVIEW_TEXT_LIMITS` in child and parent | aec8e89 | protocol tests |
| SEC-02 | Medium | Preview objects carried prototypes; `__proto__` keys | Fixed: null-prototype previews, keys validated, `__proto__` rejected | aec8e89 | protocol tests |
| SEC-03 | Medium | Number-format classification quadratic; format codes uncapped | Fixed: linear scan, ≤255 chars, ≤4096 formats | aec8e89 | xlsx tests |
| SEC-04 | Medium | Named-range collectors unbounded | Fixed: ≤512 collectors, row-indexed | aec8e89 | xlsx tests |
| SEC-05 | Low | `_xHHHH_` escapes produced XML-forbidden control characters | Fixed: mapped to U+FFFD | aec8e89 | xlsx tests |
| SEC-06 | Medium | Child could claim ABORTED/TIMEOUT; bidi text in failures | Fixed: codes restricted; bidi/format chars stripped | aec8e89 | protocol tests |
| SEC-07 | Low | Validation report schema loose | Fixed: exact schema | aec8e89 | protocol tests |
| SEC-08 | Info | Bounded DEFLATE decoder approval not recorded | Documented: owner approval for qualification recorded in `deflate-bounded.mjs`; independent security acceptance still required | this increment | source comment |
| SEC-09, SEC-10, SEC-12 | Low/Info | Documentation-only items from the security review; original text not retained in repo | Unverifiable (see V-series note) | — | — |
| SEC-11 | Medium | An empty stage could be registered | Fixed: never registered | aec8e89 | service tests |

### Data integrity (AI data review)
| ID | Sev | Summary | Disposition | Commit | Evidence |
|---|---|---|---|---|---|
| DATA-01 | High | Encoding/separator could not be chosen before discovery (mis-decoded files) | Fixed: selectors before reading; options passed to discovery | 2aa3532 | live test "CSV files offer encoding and separator" |
| DATA-02/11 | Medium | Date cells accepted in number columns; 1900 serial 0 | Fixed | aec8e89 | typing tests |
| DATA-03 | Low | Serials in mixed columns uncounted | Fixed: `dateAsNumber` counter | aec8e89 | typing tests |
| DATA-04 | Low | Duration rounding | Fixed | aec8e89 | typing tests |
| DATA-05 | Medium | Missing tokens did not match numeric/boolean cells | Fixed | aec8e89 | typing tests |
| DATA-06 | Medium | Blank delimited lines dropped silently | Fixed: kept as missing records, counted, explained | 2aa3532 | delimited tests |
| DATA-07 | Medium | Header drift compare mishandled blank/whitespace/synthetic headers | Fixed: `ingest/headers.mjs` | 1c9fd6a | `pyplot-activation-gate` header test |
| DATA-08 | Medium | Trimming applied to quoted fields | Fixed: unquoted fields only, adapter option | aec8e89 | delimited tests |
| DATA-09 | Medium | Digits beyond exact double precision accepted | Fixed: invalid | aec8e89 | typing tests |
| DATA-10 | Low | Fractions rounding to 24:00 | Fixed: roll over | aec8e89 | typing tests |
| DATA-12 | Low | -0 lost in text | Fixed: '-0' | aec8e89 | typing tests |
| DATA-13 | Low | Diagnostic coordinates differ for multiline and multibyte input | CSV syntax and ragged-record messages already include physical line. Confirmed by multiline CRLF regression. A raw byte offset is outside the adapter contract. | handoff follow-up | delimited adapter tests |
| DATA-14 | Low | Trailing empty manual rows; long names clipped | Rows fixed (2aa3532); name clipping at 256 documented | 2aa3532 | live tests |
| DATA-17 | Low | Detected conditions not explained in UI | Fixed: `discoveryNotes` | 2aa3532 | live test |

### Architecture (AI architecture review)
| ID | Sev | Summary | Disposition | Commit | Evidence |
|---|---|---|---|---|---|
| ARC-01 | Medium | Eager preview row copies | Fixed: lazy row view | 2aa3532 | service tests |
| ARC-02 | Medium | Batch messages did not renew transport liveness | Fixed | 2aa3532 | transport tests; e2e 1M import |
| ARC-03 | Medium | No import progress in UI | Fixed: `<progress>` in persistent status region | 2aa3532 | live test |
| ARC-04 | Low | Manual grid rebuilt on each edit | Fixed: in-memory, incremental | 2aa3532 | live test |
| ARC-05 | Low | Docs out of sync with code | Fixed: this document, checkpoint and register updated | this increment | — |
| ARC-06 | Medium | Capacity benchmark not in CI | Fixed: `import-benchmark` job | 3fa8954 | CI |
| ARC-07 | High | No regression test for the production activation gate | Fixed: static tests + browser check of production worker | 1c9fd6a | `pyplot-activation-gate`; e2e `productionGate` |
| ARC-08 | Medium | e2e too weak | Strengthened: exact values per format, invalid-blocks-import, cancel, revoke, hostile workbooks, real UI flow, production gate | be8dcce…1c9fd6a | e2e |
| ARC-09 | Low | Duplicated prepare path | Fixed: `prepareInternal` delegates to `prepareTask` | 1c9fd6a | service tests |
| ARC-10 | Low | Source hashed twice per validate/import (service fingerprint + transport verify) | Historical duplicate pass removed. The transport verifies actual source bytes against the expected fingerprint. | `df9043eb` | source-verification and transport tests |
| ARC-11 | Low | Status region not persistent (screen-reader announcements lost) | Fixed | 2aa3532 | live test |
| ARC-12 | Low | UI copy | Fixed | 2aa3532 | — |
| ARC-13 | Medium | Parser options changed after discovery ignored | Fixed: rejected | aec8e89 | service tests |

### Performance (capacity qualification)
| ID | Sev | Summary | Disposition | Commit |
|---|---|---|---|---|
| PERF-01 | High | Per-batch dictionaries exhausted metadata budget | Fixed: task-scoped dictionaries | 01d9a37 |
| PERF-02 | High | Raw CSV numeric text charged to dataset text budget | Fixed | 01d9a37 |
| PERF-03 | Medium | Wide validation reports exceeded message bounds | Fixed: counts-only report | 01d9a37 |
| PERF-04 | High | 0.8–1.3 GB historical sampled PSS at the 5M-cell ceiling | Columnar registry implemented; strict comparator added; current before/after Linux/browser evidence still open | 49d72140 + 9b0707eb |

### Verification audit (AI, separate context) on 1c9fd6a — V-series
Full report: `audits/phase-1.3/PHASE_1_3_VERIFICATION_AUDIT.md`. No Critical/High. Remediation commit: see §6.
| ID | Sev | Summary | Disposition | Evidence |
|---|---|---|---|---|
| V-01 | Medium | Trimming chosen in Configure tripped header drift | Fixed: headers compared after trimming (`ingest/headers.mjs`) | `pyplot-ingestion-stack` real-stack trim test |
| V-02 | Medium | Excel preview cut at 200 columns; later columns unnamed/suggested text | Fixed: header-candidate row spans 2,000 columns within the 10,000-cell cap; unpreviewed columns suggested `mixed` | xlsx sparse test; stack test |
| V-03 | Medium | Discovery offered every cell to every table/spill collector | Fixed: rectangle router with column buckets; tables limited to remaining location budget. Probe t4000: 22.9 s → 5.8 s (Node); residual cost is parsing table parts, bounded by ZIP entry ceiling | probe p03 rerun |
| V-04 | Medium | Discovery notes read keys the CSV adapter never emits | Fixed: notes read `raggedRows`, `duplicateHeaderIndices`, `emptyHeaderIndices` | stack test with the real adapter |
| V-05 | Medium | Integration seams tested only against fakes; benchmark never failed | Fixed: `tests/pyplot-ingestion-stack.test.js` runs the real child worker, entry, transport, stage, client and API; benchmark exits non-zero on inexact imports | new tests; benchmark |
| V-06 | Low | Single-column CSV ending in a blank line adds a missing row | Remediated. Trailing unquoted padding is ignored. Interior single-column blanks remain missing records. | delimited adapter suite |
| V-07 | Low | `time` column drops date part of Excel datetimes | Explicit time-only projection. A datetime column preserves the date component. | typing and Excel date tests |
| V-08 | Low | Service accepted `nested:'error'`, adapter `'reject'` | Fixed: service accepts `'reject'` | — |
| V-09 | Low | Headers >4,096 chars always failed drift check | Fixed: prefix comparison | stack test |
| V-10 | Low | No UI heartbeat after last source byte (gaps 2–3 s observed, limit 30 s) | Open, documented | — |
| V-11 | Low | Discovery/validation progress stops near 50 % | Open, documented (bar completes at terminal) | — |
| V-12 | Low | Dead O(width²) scan in batch encoder | Fixed | suite |
| V-13 | Low | `setTimeout(0)` yields per 64 KiB | CSV and JSON share a worker task yield. Prefer `MessageChannel` in browsers and `setImmediate` on Node. Each chunk still checks cancellation before proceeding. | queued-cancellation test and browser import benchmarks |
| V-14 | Low | Failure sanitiser passed C1 controls and U+2028/2029 | Fixed for failure text (replaced by spaces); workbook labels are rendered with `textContent` only | — |
| V-15 | Low | Validation report counters not cross-checked | Remediated. Per-column outcomes and aggregate invalid counts are cross-checked. | ingestion typing/protocol tests |
| V-16 | Low | Stale docs | Fixed: checkpoint, register and this document updated | — |
| V-17 | Low | Live preview labelled "Demonstration dataset"; chatty progress text | Fixed: "Source preview"; announced text in 10 % steps | — |
| V-18 | Info | Static gate tests are pattern checks | Accepted: complemented by the runtime production-gate check in browser e2e | e2e `productionGate` |

Prior-ID re-verification: DATA-13 retains the byte-offset limitation. The worker reports missing formula caches and the wizard displays them as warnings (DATA-03). Qualification approval is recorded in `deflate-bounded.mjs` and `zip-container.mjs` (SEC-08). The original descriptions of SEC-09, SEC-10, SEC-12 and ARC-14 were not retained. Replacement audits cover the current requirements separately.

## 3. Known limitations
- Historical row-based memory at the 5M-cell ceiling motivated the columnar registry (PERF-04). Current results qualify the tested browser workloads on hosted Linux. Mobile and low-memory devices remain outside that evidence.
- CSV lexical failures include logical record, field and physical line. Wrong-width records include logical record and physical line. Decoding failures and other parser diagnostics have their own coordinate conventions. Exact raw byte offsets are outside DATA-13.
- Dataset and column names longer than 256 characters are clipped (DATA-14).
- Only xlsx/xlsm are supported. Legacy .xls (OLE) and .xlsb are rejected. Formulas use cached values only, so a formula with no cached value becomes missing and is counted.
- Memory figures are sampled whole-browser PSS. They miss transient peaks and do not isolate JS heaps.
- Performance figures come from GitHub-hosted Linux runners only. No mobile or low-end device measurements exist.
- Byte-based progress can hold between parser phases. Worker liveness and terminal completion are validated separately (V-10/V-11).
- Discovery caps table parsing to the location budget. A targeted table read can resolve its selected part directly (XS-09).
- Clipboard reading depends on browser permission. Paste-into-textarea is the fallback.

## 4. External dependencies and approvals outstanding
1. A human independent review and an approving GitHub review of PR #441. None is recorded, and AI agent reviews do not substitute for either.
2. Independent security acceptance of the bounded DEFLATE decoder and of the XML/ZIP parsers (SEC-08).
3. Current Linux/browser PSS evidence for PERF-04 and an owner decision on the resulting memory policy.
4. Owner authorization to activate production imports. Activation needs a reviewed change to `dataset.worker.mjs`, which is out of scope here.
5. Merge permission for PR #441. The branch is not merged.

## 5. Verification audit (AI, separate context) on 1c9fd6a
See `audits/phase-1.3/PHASE_1_3_VERIFICATION_AUDIT.md`.

## 6. CI evidence
Recorded in PHASE_1_3_IMPLEMENTATION.md (final qualification section) with run IDs at the exact head.
