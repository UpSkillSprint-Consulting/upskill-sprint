# Phase 1.3 specialist-role audit compendium

Date: 2026-12-06

Reviewed branch: `feature/pyplot-ingestion-protocol`

Arrival head: `c4e6b77576186f307f154827f1909e1b84489f2d`

Review target: remediation code commit `9b0707ebe320d0dbb546a7878c3da4870d9f1c06`

Nature of review: AI technical review in separate role-focused passes; **not independent human acceptance**

## Shared evidence

The original role notes below describe the evidence available at their review revision. Subsequent handoff CI at `6b368941` passed Chromium/WebKit browser smoke, import and memory benchmarks, plus the full main comparison. See the [execution register](../../PHASE_1_3_EXECUTION_REGISTER.md) for links and revision boundaries. This updates the evidence gaps in Audits 01, 03, 07, 09, 10, 12, 14 and 16 for the scope of those workflows. It does not supply independent human acceptance, an original corpus replay, device-wide performance qualification or a general assistive-technology audit.

The handoff follow-up also confirms physical CSV line diagnostics across multiline CRLF and replaces the CSV per-chunk timer with the same worker yield used by JSON. This consolidates scheduling for Audit 15 and preserves queued cancellation for Audit 11. Normal workbook tests independently exercised worksheet, table and defined-name discovery and exact reads for Audits 06 and 07. Audit 05's metadata residual applies only while archive comments and extra fields are inert, names are used for exact internal lookups, and no filesystem extraction, filename rendering or forwarding of hidden metadata is added. Reassess that boundary if any of these assumptions change.

- Exact arrival-head native baseline after dependency installation: 354 tests passed, 0 failed, 0 skipped.
- Current working-tree native suite: 358 tests passed, 0 failed, 0 skipped, 0 cancelled, in 10.16 seconds on Node 24.22.3.
- Focused results: DEFLATE/ZIP 22/22; XLSX 16/16; real ingestion stack 10/10; registry comparator 1/1.
- Portable probes passed for the XML reader, trust boundary, precision, session handling, production activation gate, text/JSON boundaries, and clipboard validation.
- Browser Chromium/WebKit, Linux PSS, exact-head GitHub CI, and the generated adversarial fixture corpus were not available in this checkout. They remain gates, not implied passes.

## Audit 01 — Principal Architecture

Scope: protocol, child/parent worker boundary, staged registration, column store, activation gate, and Phase 1.3 records.

Findings and disposition:

- High, remediated earlier: imports are routed through a single raw-cell and typing contract, then staged before atomic registration.
- High, verified: production imports remain fail-closed. The activation probe returned `IMPORTS_DISABLED`, constructed no ingestion child, and rejected non-cancellable source operations.
- Medium, verified: rollback and retry-ledger behavior is covered by the existing stack/service tests; late CRC failure now has a real-stack regression proving that zero datasets and cells are published.
- Medium, open evidence: architecture is implemented, but browser lifecycle and current-head CI parity have not been rerun here.

Affected areas: `pyplot/core/ingestion-protocol.mjs`, `worker-entry.mjs`, `ingestion.worker.mjs`, registration/service modules, and the activation bootstrap.

Acceptance: engineering design is auditable; release acceptance remains pending browser and CI evidence.

## Audit 02 — Senior JavaScript

Scope: module boundaries, error normalization, null-prototype data, asynchronous failure contracts, and testability.

Findings and disposition:

- Low, fixed: duplicated worker failure classification allowed drift and lost resource exhaustion. Both worker entries now use `normalizeIngestionFailure`; `RangeError` maps to `DATASET_LIMIT` and unexpected failures stay generic.
- Info, fixed: discovery/plain data no longer regains `Object.prototype`; protocol tests assert null prototypes.
- Info, fixed: the portable probes no longer contain checkout-specific absolute paths.
- Low, open: a small amount of historical duplication remains in adapter constants and audit probes; no correctness defect was reproduced.

Verification: protocol regression tests, syntax checks, full 358-test suite.

## Audit 03 — Browser Compatibility

Scope: worker APIs, Blob/stream use, compression fallback, clipboard validation, Chromium/WebKit workflow declarations.

Findings and disposition:

- Medium, verified in Node emulation: the production gate, Blob ingestion seams, UTF decoding, worker message contracts, and cancellation paths are portable Web APIs.
- Low, fixed: cross-parser probes resolve repository modules from their own location instead of Linux-only paths.
- High, open evidence: Playwright is not installed in this checkout, so Chromium/WebKit e2e and browser-specific native `DecompressionStream` parity were not rerun.

Release implication: browser compatibility is **not closed** by the native suite alone.

## Audit 04 — Application Security

Scope: untrusted source boundary, prototype pollution, path traversal, metadata injection, failure disclosure, and activation control.

Findings and disposition:

- High, verified: source operations stay disabled in the production bootstrap.
- Medium, fixed: followed OPC relationship targets accept valid percent-encoded UTF-8 but reject malformed encoding, encoded separators, schemes, traversal, query/fragment, controls, and colon-based ambiguity. Unused relationship types are inert.
- Info, fixed: plain discovery data remains null-prototype.
- Info, fixed: resource failures are classified without leaking exception text.
- Medium, residual/accepted for current design: ZIP trailing-dot/space and Unicode-normalization aliases are not collapsed. Entries are never extracted to a filesystem and internal lookups use exact canonical names. Any future filesystem export or user-visible filename feature must reopen this threat model.

Verification: ZIP/XLSX/protocol suites, trust-boundary and activation probes.

## Audit 05 — DEFLATE/ZIP Specialist

Scope: bounded inflater, ZIP central/local consistency, deadlines, expansion accounting, CRC, filename policy, and rollback.

Findings and disposition:

- Medium, changed but not fully qualified: the fast Huffman root was reduced from 10 to 8 bits. Focused tests improved materially, but the original generated dynamic-Huffman corpus and browser comparison are unavailable; DZ-01 remains open evidence.
- High, fixed/tested: workbook deadline and expansion accounting are cumulative across archive passes.
- Medium, fixed/tested: the extraction-version matrix now requires version 20 for DEFLATE or data descriptors, permits version 10 for simple stored entries, and requires exact local/central agreement.
- High, fixed/tested: a real stack test corrupts CRC while preserving source identity and proves no dataset publication before a clean retry.
- Medium, residual: comments and extra fields are parsed only for structural bounds and are never rendered/extracted. Filename normalization residuals are documented under Audit 04.

Verification: DEFLATE/ZIP 22/22, stack 10/10. DZ-01/DZ-02 generated-corpus reruns and native browser parity remain pending.

## Audit 06 — XML/Excel Security Specialist

Scope: XML tokenizer, metadata trees, OPC relationships, XLSX locations, limits, and formula/value interpretation.

Findings and disposition:

- Low, fixed/tested: generic XML trees default to 100,000 nodes and XLSX metadata parts to 50,000 nodes.
- Info, fixed/tested: literal `]]>` is rejected across chunk boundaries; comments close only on exactly two hyphens. `<!---> x -->` is retained as valid XML; the earlier report's blanket rejection expectation was incorrect.
- Info, fixed/tested: valid encoded relationship targets work and hostile encoded separators/traversal fail; malformed unused relationship targets are not followed.
- Medium, verified earlier and retested: table/name collisions, scope normalization, text amplification, parse caps, and precision behavior remain bounded.

Verification: XLSX 16/16, XML tests in the full suite, XML and text/JSON probes. Generated structural fixtures remain unavailable for a full probe replay.

## Audit 07 — Data Integrity

Scope: immutable source identity, exact value transport, staged commit, CRC, registration, and rollback.

Findings and disposition:

- High, verified: SHA/source identity, CRC validation, staging, and registration form a fail-closed chain.
- High, newly tested: late CRC failure publishes zero datasets/cells; a subsequent valid import succeeds and deletion returns usage to zero.
- Medium, verified: raw cells share one contract and invalid/missing categories are preserved through typing and columnar encoding.
- Low, accepted limitation: CSV diagnostics identify data row/column rather than exact source byte offset for multiline records.

Acceptance: native integrity behavior is verified; browser workflow evidence remains pending.

## Audit 08 — Numerical Correctness

Scope: JSON numeric precision, Excel serials, typing, invalid values, and columnar parity.

Findings and disposition:

- High/Medium, verified: declared typing and column encodings preserve exact booleans, missing values, numbers, and invalid counts.
- Low, verified: unsafe JSON integers, silent 17-digit rounding, overflow, and underflow are rejected; `-0` is preserved.
- Low, accepted: Excel `time` projection discards a date component when the user explicitly chooses a time-only type; the behavior is documented.

Verification: precision probe plus typing, JSON, XLSX, columnar, and stack tests in the 358-test suite.

## Audit 09 — Performance

Scope: parser complexity, DEFLATE throughput, benchmark workload coverage, comparator gates, and UI responsiveness.

Findings and disposition:

- High, implemented but not remeasured in browser: columnar registry addresses PERF-04; current Linux PSS evidence is absent.
- Medium, fixed/tested: benchmark coverage now includes 2M numeric and 1M sparse cases; repeat imports validate exact dimensions, invalid counts, and zero post-delete registry cells.
- Medium, fixed/tested: the comparator rejects empty engines/cases/trials and malformed reports instead of false-green success; it enforces exact commits, workloads, trial identities, cancellation, responsiveness, and deletion recovery.
- Medium, open evidence: concurrency, replacement workflows, long sessions, and current browser/PSS measurements are still required.
- Medium, open evidence: the fast Huffman change needs the original adversarial corpus before accepting its throughput/security tradeoff.

Verification: comparator regression test and native parser timing only. No release performance claim is made.

## Audit 10 — Memory

Scope: metadata caps, cumulative expansion, column storage, deletion recovery, repeats, and five-million-cell limits.

Findings and disposition:

- Low, fixed: XML metadata node caps prevent the previously unbounded default tree.
- High, implemented/tested at contract level: cumulative workbook expansion cannot reset between ZIP inspection passes.
- High, open evidence: peak/retained PSS at 5M cells, recovery after deletion, repeated cycles, concurrency, and low-memory device behavior need Linux/browser measurements.

Acceptance: bounds are encoded and comparator gates are fail-closed; quantitative memory closure remains pending.

## Audit 11 — Worker Concurrency and Lifecycle

Scope: cancellability, ACK receipts, session binding, termination, deadlines, progress, and retry.

Findings and disposition:

- High, verified: source operations require cancellation context; the production probe rejected non-cancellable discovery.
- High, verified in native tests: random receipts, bounded in-flight batches, cancellation, revocation, task-scoped accounting, and retry-safe registration are exercised.
- Medium, fixed/tested: XLSX helpers now share the absolute workbook deadline and cumulative expansion budget used by the production path.
- Low, open: browser heartbeat/progress cadence after the source-read phase remains a known UX/lifecycle limitation.

Verification: transport, session, stage, stack, XLSX, and activation tests/probes.

## Audit 12 — UX and Accessibility

Scope: wizard state, progress semantics, source preview, error display, clipboard fallback, keyboard/screen-reader behavior.

Findings and disposition:

- Medium, previously fixed and retained: persistent status/progress region and source preview wording.
- Low, verified: clipboard rejects unpaired surrogates before Blob construction and offers the textarea path when permission-based reading is unavailable.
- Low, accepted: progress is phase-weighted rather than byte-exact and may pause visually during CPU-heavy post-read work.
- High, open evidence: current Chromium/WebKit accessibility and real wizard flows were not rerun locally.

Acceptance: native contracts pass; browser UX/a11y remains a release gate.

## Audit 13 — Error and Recovery

Scope: error taxonomy, disclosure, asynchronous failures, partial import cleanup, and retry.

Findings and disposition:

- Info, fixed/tested: one shared normalization function preserves safe public codes; allocation-like `RangeError` is `DATASET_LIMIT`, while unexpected exceptions become generic worker failure.
- High, fixed/tested: corrupt CRC and malformed imports do not publish partial data; clean retry succeeds.
- Medium, verified: ZIP policy failures reject asynchronously and invalidate unsafe archive state.
- Low, open: browser-native decompression exception parity still needs Chromium/WebKit evidence.

## Audit 14 — QA and Regression

Scope: baseline comparison, focused suites, negative paths, probe portability, and CI observability.

Findings and disposition:

- Baseline: 354/354 at the arrival head.
- Candidate remediation commit: 358/358, including new protocol, CRC rollback, XML, ZIP version, XLSX budget/deadline, and comparator coverage.
- Focused suites and portable probes named in Shared evidence passed.
- High, open: exact-head GitHub workflows are not observable without authenticated GitHub access; browser tests and generated fixture corpus are absent locally.

Acceptance: native regression is green; exact-head CI is not self-certified.

## Audit 15 — Maintainability and Technical Debt

XS-15 follow-up: Consolidated source, clipboard and selection limits, allowed text encodings/delimiters, Excel error values, and A1 column conversions. Removed the unreferenced location wrapper. Kept existing adapter exports used by tests and the production option and source contracts. The shared worker error normalization already replaced the dead branch in the original finding.

Scope: shared policies, duplicated logic, portable tooling, benchmark contracts, and documentation drift.

Findings and disposition:

- Low, fixed: worker error-code policy is centralized.
- Low, fixed: all XML/Excel probes use a shared repository-root resolver.
- Medium, fixed: benchmark/comparator reports now use a strict versioned schema with tested rejection paths.
- Low, remediated in this increment: the implementation, traceability, security reports, checkpoint, and persistent register distinguish historical evidence from current-head evidence.
- Low, residual: generated fixture builders are committed but their output is not, making some audits environment-dependent; a future follow-up should make deterministic fixture generation part of CI.

## Audit 16 — Release and Production Readiness

Scope: exact base/head, production gate, required evidence, documentation, CI, review, merge, and activation constraints.

Findings and disposition:

- Verified: `main`/merge base is `ae35c05a722075114d49687ab147a759c3c94b45`; PR arrival head is `c4e6b77576186f307f154827f1909e1b84489f2d`.
- Verified: production imports remain disabled and no deployment, access-policy change, or merge was performed.
- Green native evidence: 358/358 tests at the remediation code commit.
- Blocked external evidence: exact-head GitHub CI/review, Chromium/WebKit e2e, Linux PSS benchmarks, generated security corpus reruns, and independent human security acceptance.

Release verdict: **NOT READY TO MERGE OR ACTIVATE**. Engineering remediation is substantially complete, but Phase 1.3.9 remains `IN PROGRESS` until the external and browser/performance gates above are recorded at the committed head.
