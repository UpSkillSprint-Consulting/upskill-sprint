# Phase 1.3.0 — Direct ingestion contract and threat model

Status: proposed architecture and pure contract hardening on draft PR #440. Dependency PR #439 merged; main 5cf2d03 integrated in this branch. Exact-head acceptance remains pending. No actual parser, file input, public ingestion command or activation. P12-02 design only; real transport, memory measurements and authorized orchestration remain unimplemented. P12-20 pure mapping plan and ID binding only; atomic persistence of the sidecar remains open.

## Transport and ownership
1. UI captures immutable File/Blob only after administrator authorization, retains opaque source ID and session epoch. Never constructs complete row arrays or reads entire files on main thread. File/Blob clone is preferred; transfer raw ArrayBuffer ownership only when necessary. Browser structured clone of Blob is not claimed to be zero-copy.
2. Workspace worker owns one registry and ledger. Private fixed-module child receives immutable source, bounded options, request ID, epoch, descriptor and SHA-256 verification requirements. No arbitrary script URL, imports, network, macros or formula execution. File size/format validation before expensive processing.
3. Child discovers supported selectors and returns bounded descriptors/preview; full preparation uses ordered bounded batches, ACK/backpressure, explicit byte/cell/string/metadata counters and a fixed progress total for each task. Child output is untrusted. No unbounded whole-row clone or registry access. Parent checks sequence, bounds, identity, epoch and cancellation on each batch.
4. Parent stages only within independently enforced resource budgets. Full validation must be scope full, complete, errors zero and warnings acknowledged. Recheck current session authorization before commit; discard on cancellation/epoch mismatch. Atomic registry and metadata-sidecar commit with stable idempotency key; late cancellation after commit reports actual committed truth. No automatic mutation retry.
5. UI receives bounded previews, diagnostics, metadata, progress and committed identifiers only. Cancel destroys child and stage; revocation/logout/identity change destroys session workspace. Temporary suspension behavior remains existing owner policy. No network or persistence by default.

## Resource limits and acceptance
Existing dataset cap: 500k rows, 2k columns, 5M cells, 16M UTF-16 string units, 1M metadata units; workspace 32 datasets, 10M cells, 32M string units, 4M metadata units, 100 versions per current contract. These are structural counts, not byte/heap guarantees. Preview 50 rows/10k cells/100k text units. Proposed provisional adapter ceilings (not implemented or owner approved): compressed source 50 MiB, total expanded 200 MiB, 10,000 entries, 100:1 per-entry ratio, JSON nesting 64, 1 MiB batch encoded payload, one unacknowledged batch; enforce both compressed and actual expanded byte counts, abort before allocation. Reject unsupported/oversized files explicitly. Benchmark peak worker/process memory, long tasks, clone cost, cancel latency and staged memory at representative limits before activation; no invented pass thresholds. Progress must strictly increase completed units with stable total and increasing sequence; per-task 30s idle/300s absolute/5s grace remain existing defaults, no extension by heartbeat. Future multi-stage protocol uses separate task identities.

## Threat register
| Threat | Required mitigation / negative test before parser acceptance |
|---|---|
| ZIP bomb, nested archives, forged sizes | bounded streaming expansion, reject nested archives/oversize entries, verify actual bytes and aggregate limits |
| ZIP path traversal, duplicate names, symlinks | no filesystem extraction; canonical package names, reject traversal/duplicates/links |
| XML entities/DTD, malformed relationships | disallow DTD/entities, no external resolution/network, bounded depth and node/text counts |
| XLSM VBA, external links, DDE, formulas | never execute; cached values only with explicit diagnostics, reject unsupported links or unavailable cache; no recalculation |
| CSV/TSV huge fields, quoting, encoding | strict bounded state machine, explicit encoding/delimiter, reject malformed quoted rows, cap records/fields |
| JSON prototype pollution, deep or huge values | own keys, safe maps, explicit shape and depth/node limits, reject dangerous keys and unsupported nested shapes |
| Misleading types, dates and formulas | preserve identifiers/leading zeros, explicit date system/timezone, no silent coercion, null/missing policy, flag stale formula cache |
| XSS and spreadsheet formula injection | text rendering, no HTML interpolation; future export neutralization and regression tests |
| Forged adapter messages, stale epoch, replay | private fixed child, allowlist, request/epoch identity, strict progress/batch limits, parent validation, cancellation and stable ledger |
| Resource exhaustion or child crash | one task, bounded budgets, timeout/kill child only, clear staged resources; registry and ledger preservation tests |
| Data leakage | no network, no telemetry containing data, no raw bytes in logs, clear on revoke, private evidence only |

## Metadata mapping (P12-20)
The pure plan maps only fields supported by current registry (name/type/roles/unit/levels/temporal sourceFormat/timezone); retains full draft configuration as explicit sidecar including source header/index, draft IDs, stage/order role, display precision, specs, missing tokens, duration unit, parser options and header decision. Registry assigns IDs; bind by validated ordered columns and verify metadata. Sidecar is not yet persisted and no API may claim it is; future atomic commit/duplicate/revise/version/deletion semantics and metadata budget must include it. No sorting or coercion performed. Before activation require full validation, canonical temporal conversion, and tests of atomic mapping across versions.

## Exit gates
C13-05/06/07 code and tests, P12-20 mapping plan tests, design review of this threat model, exact-head CI against integrated main after dependency merge, independent review. Actual adapter and transport code remains Phase 1.3.1 onward. Live role matrix, manual AT and remaining activation findings remain mandatory. 

## Internal review and remediation

See [PHASE_1_3_0_REVIEW.md](PHASE_1_3_0_REVIEW.md). Mapping plans are same-realm immutable capabilities produced by the pure planner; do not serialize and reuse a forged plan across workers. Recreate from validated pinned draft and preview at the registry owner. Temporal metadata is canonicalized; signed-zero category levels preserved. Cross-selection worksheet identity checked. Exact-head acceptance pending.

## Independent design and security review (Phase 1.3.0, Claude Code)

Independent of the internal review above. Reviewed against the code at the verified head; nothing here is implemented transport code, and no ceiling below is owner-approved.

### Architecture requirements to add before Phase 1.3.1 transport code
| ID | Requirement | Why |
|---|---|---|
| R130-01 | Progress units for a task are source bytes (or archive entries), fixed when the task starts; rows/cells are reported separately in batch counters | Streaming CSV/JSON/XLSX row totals are unknown until parsed, so "fixed total" cannot be rows |
| R130-02 | The parent counts cells, string units, metadata units and encoded bytes from each received batch itself and aborts on the first overrun; child-reported counters are informational only | Child output is untrusted; budgets must not rely on the child's arithmetic |
| R130-03 | Each batch carries requestId, epoch, taskId and a contiguous sequence starting at 1; the parent ACKs by sequence; a gap, duplicate, stale epoch or second unacknowledged batch is a protocol violation that terminates the child and discards the stage | Makes the "one unacknowledged batch" rule enforceable and replay-proof |
| R130-04 | Parent validates every batch and the final result against an exact schema before staging; `runIsolatedPreparation` currently returns the child's `value` unvalidated (independent probe) | Structured clone strips prototypes but not holes, extra keys, detached buffers or oversized values |
| R130-05 | Source SHA-256 is verified before commit. `crypto.subtle.digest` is not incremental, so either hash the whole bounded source buffer (≤ the compressed ceiling) or ship a reviewed incremental SHA-256; state which | Fingerprint check is part of identity, and the memory cost must be counted |
| R130-06 | ZIP reader rejects encrypted entries, multi-disk archives, ZIP64 fields beyond limits, data-descriptor size mismatches and duplicate canonical names; decompression uses `DecompressionStream('deflate-raw')` and fails closed where unsupported (Chrome 103+, Safari 16.4+, Firefox 113+) | Closes gaps in the ZIP threat row; avoids a hand-written inflater |
| R130-07 | Staging is columnar (typed arrays for numeric/temporal, string tables for text) and child buffers are transferred, not copied; measure peak child + parent memory at 5M cells | Prevents a second whole-row copy in the worker (P12-02 goal) |

### Proposed ceilings — review
| Ceiling | Assessment | Recommendation |
|---|---|---|
| 200 MiB total expanded | A 5M-cell XLSX sheet is roughly 25-35 bytes of XML per cell, about 120-170 MiB before shared strings and styles, so a legitimate maximum-size workbook can approach or exceed this ceiling | Keep as provisional, but either raise to 256 MiB or document that the byte ceiling, not the 5M-cell cap, binds for XLSX; decide from measured fixtures |
| 100:1 per-entry ratio | Repetitive numeric sheets can legitimately exceed 100:1 (e.g. long constant columns), while tiny entries reach high ratios trivially | Apply the ratio only to entries above 1 MiB expanded; rely on the aggregate expanded ceiling for the rest |
| 50 MiB compressed / raw | Adequate for XLSX and CSV at the cell cap; row-oriented JSON repeats keys and can exceed 50 MiB well below 5M cells | Keep; document that JSON hits the byte ceiling first |
| 10,000 entries, nesting 64, 1 MiB batch, 1 unacknowledged batch | Reasonable and conservative | Keep; derive the batch size from measured clone cost |

### Contract findings corrected during verification
V130-01 role/reference consistency, V130-02 unpaired surrogates in names, V130-03 levels versus type, V130-05 Excel table/defined-name syntax without trimming, V130-06 table identity conflicts. See `PHASE_1_3_0_REVIEW.md`.
