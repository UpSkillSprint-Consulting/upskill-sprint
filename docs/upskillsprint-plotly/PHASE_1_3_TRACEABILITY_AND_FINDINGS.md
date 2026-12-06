# Phase 1.3 traceability matrix, findings register, limitations and dependencies

Branch `feature/pyplot-ingestion-protocol` (PR #441). Base: main ae35c05 (PR #440 merged).
Review status: the reviews below were run by **AI agents in separate contexts**. They are not human independent acceptance, and no approving human review has been recorded. Imports remain **disabled in production**: `dataset.worker.mjs` wires `ingestion-disabled.worker.mjs` and never passes `importsEnabled`.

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
| 1.3.1I | Performance/capacity qualification | `scripts/benchmark-pyplot-import.mjs`, CI `import-benchmark` | PHASE_1_3_1_PERFORMANCE_EVIDENCE.md | Measured; PERF-04 memory needs an owner decision |
| 1.3.1J | Closure: CI at the exact head, regression comparison | `.github/workflows/pyplot-browser.yml` (`import-e2e`, `import-benchmark`) | CI runs listed in §6 | Pending human acceptance |
| 1.3.2 | Excel parser (xlsx/xlsm), OPC safety, styles, dates 1900/1904 | `ingest/xlsx-adapter.mjs`, `ingest/xml-reader.mjs` | `pyplot-xlsx-adapter`, `pyplot-xml-reader`; hostile workbook e2e | Implemented |
| 1.3.3 | Excel locations: sheets, tables, ranges, names, spills; preview/config | `xlsx-adapter.mjs` discover, `import-wizard-live.mjs` (custom A1, oversize marking) | xlsx tests; e2e table/name/spill/custom range | Implemented |
| 1.3.4 | CSV/TSV: encodings, delimiter detection, quoting, blank lines | `ingest/delimited-adapter.mjs`, `ingest/text-decoder.mjs` | `pyplot-delimited-adapter`, `pyplot-text-decoder`; e2e | Implemented |
| 1.3.5 | JSON: depth 64, duplicate keys, prototype safety, precision | `ingest/json-reader.mjs`, `ingest/json-adapter.mjs` | `pyplot-json-reader`, `pyplot-json-adapter` | Implemented |
| 1.3.6 | Clipboard and manual entry | `import-wizard-live.mjs` (clipboard → delimited Blob; manual → JSON Blob) | `pyplot-import-wizard-live`; e2e | Implemented |
| 1.3.7 | Cross-parser security | xml-reader bounds, zip policy, preview bounds (SEC-01), null-proto (SEC-02), failure sanitising (SEC-06) | security tests in each adapter suite, `pyplot-activation-gate` | Implemented; AI-reviewed |
| 1.3.8 | End-to-end integration behind the activation gate | `worker-entry.mjs` (`importsEnabled`), wizard live mode, `scripts/pyplot-fixtures/live-import.worker.mjs` (test only) | `scripts/pyplot-browser-import-e2e.mjs` both engines; production gate check | Implemented; production activation not authorized |
| 1.3.9 | Multi-perspective audit and remediation | §2 register | separate-agent reports | AI audits done; human acceptance pending |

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
| SEC-09, SEC-10, SEC-12 | Low/Info | Documentation items from the security review | Documented in §3 (limitations) | this increment | — |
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
| DATA-13 | Low | Diagnostics give data row/column, not source byte offset or physical source line | Accepted limitation (§3) | — | — |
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
| ARC-10 | Low | Source hashed twice per validate/import (service fingerprint + transport verify) | Accepted: defence in depth; cost ≈ one extra SHA-256 pass (see performance evidence) | — | — |
| ARC-11 | Low | Status region not persistent (screen-reader announcements lost) | Fixed | 2aa3532 | live test |
| ARC-12 | Low | UI copy | Fixed | 2aa3532 | — |
| ARC-13 | Medium | Parser options changed after discovery ignored | Fixed: rejected | aec8e89 | service tests |

### Performance (capacity qualification)
| ID | Sev | Summary | Disposition | Commit |
|---|---|---|---|---|
| PERF-01 | High | Per-batch dictionaries exhausted metadata budget | Fixed: task-scoped dictionaries | 01d9a37 |
| PERF-02 | High | Raw CSV numeric text charged to dataset text budget | Fixed | 01d9a37 |
| PERF-03 | Medium | Wide validation reports exceeded message bounds | Fixed: counts-only report | 01d9a37 |
| PERF-04 | High | 0.8–1.3 GB sampled PSS at the 5M-cell ceiling | **Open: owner decision** (device-memory gating, lower default ceiling, or columnar registry) | — |

The verification audit on 1c9fd6a (§5) adds V-series findings.

## 3. Known limitations
- Memory at the 5M-cell ceiling (PERF-04) is unsuitable for low-memory devices. The row-based registry from Phase 1.1 is the main contributor.
- Diagnostics locate problems by data row and column, not by source byte offset or physical line (DATA-13). Multi-line quoted CSV fields can therefore differ from the editor's line numbers.
- Dataset and column names longer than 256 characters are clipped (DATA-14).
- The source is hashed in the workspace worker and verified again by the transport (ARC-10). This costs one extra hash pass per operation.
- Only xlsx/xlsm are supported. Legacy .xls (OLE) and .xlsb are rejected. Formulas use cached values only, so a formula with no cached value becomes missing and is counted.
- Memory figures are sampled whole-browser PSS. They miss transient peaks and do not isolate JS heaps.
- Performance figures come from GitHub-hosted Linux runners only. No mobile or low-end device measurements exist.
- Clipboard reading depends on browser permission. Paste-into-textarea is the fallback.

## 4. External dependencies and approvals outstanding
1. A human independent review and an approving GitHub review of PR #441. None is recorded, and AI agent reviews do not substitute for either.
2. Independent security acceptance of the bounded DEFLATE decoder and of the XML/ZIP parsers (SEC-08).
3. An owner decision on PERF-04 (the memory policy at the 5M-cell ceiling).
4. Owner authorization to activate production imports. Activation needs a reviewed change to `dataset.worker.mjs`, which is out of scope here.
5. Merge permission for PR #441. The branch is not merged.

## 5. Verification audit (AI, separate context) on 1c9fd6a
See `audits/phase-1.3/PHASE_1_3_VERIFICATION_AUDIT.md`.

## 6. CI evidence
Recorded in PHASE_1_3_IMPLEMENTATION.md (final qualification section) with run IDs at the exact head.
