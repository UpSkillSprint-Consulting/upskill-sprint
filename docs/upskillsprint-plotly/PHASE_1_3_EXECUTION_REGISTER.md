# Phase 1.3 persistent execution register

Branch: `feature/pyplot-ingestion-protocol` (PR #441)

Base observed in the fresh checkout: `main` at `ae35c05a722075114d49687ab147a759c3c94b45`

Implementation head observed on arrival: `c4e6b77576186f307f154827f1909e1b84489f2d`

Latest completed CI at handoff: `6b3689417d829603de3a242765b42d638080c35e`. Suite results below identify their tested revision. Verify the follow-up commit in GitHub before recording final engineering acceptance.

Register started: 2026-12-06

Production activation: **disabled and must remain disabled**

Lifecycle: `NOT STARTED -> IN PROGRESS -> IMPLEMENTED -> TESTED -> AUDITED -> VERIFIED -> CLOSED`.

This register is deliberately conservative. Existing code, reports, and earlier AI-generated results establish an implementation baseline, but they do not by themselves close a requirement at the current head. `CLOSED` requires current-head reproducible evidence plus reconciliation of the relevant audit. Human approval, merge, deployment, and production activation are separate external gates.

## Resume instructions and next action

1. Preserve the clean PR branch and read this register before changing code.
2. **Next actionable task:** check the handoff follow-up commit in all five required GitHub workflows, including CSV/JSON performance and the exact current-main comparison.
3. Use the finding dispositions below to review remaining original-corpus evidence and browser-specific security parity. Python 3.12 is available in the bundled runtime. A generated ordinary workbook verified exact worksheet, table and named-range imports. This does not qualify the original adversarial corpus.
4. Obtain independent human security acceptance and an approving GitHub review. The PR was open and in draft with zero submitted GitHub reviews when checked.
5. Push only verified logical increments. Do not merge or activate imports.

## 2026-12-06 current-working-tree evidence

- Arrival-head native baseline: 354/354 passed, zero failures/skips.
- Remediation code commit: 358/358 passed, zero failures/skips/cancellations, 10.16 seconds on Node 24.22.3.
- Focused: DEFLATE/ZIP 22/22, XLSX 16/16, real ingestion stack 10/10, registry comparator 1/1.
- Portable probes passed: XML reader, trust boundary, precision, session, production gate, text/JSON boundaries and clipboard validation.
- Browser/PSS and all five GitHub workflows passed in CI at the engineering revision above. See the linked results below for commit-specific evidence. The missing Python-generated workbook corpus is a separate evidence gap.
- Role-specific review records: `audits/phase-1.3/PHASE_1_3_SPECIALIST_AUDITS.md`.
- Latest working-tree remediation: 359/359 PyPlot tests passed. Wide staged arrays remain zero-copy segments and numeric batches share fully covered, disjoint backing buffers. Comparator schema v7 freezes the first-cycle peak before recovery work, requires an empty registry after every deletion, explicitly requests engine garbage collection before every post-delete PSS sample, performs one exact wide recovery warm-up, then measures two exact steady-state cycles. Each cycle keeps the 500 MiB peak cap and a 96 MiB single-cycle outlier cap; aggregate two-cycle growth must stay below 96 MiB (under 48 MiB per cycle on average).

### Exact-head CI continuation

At the [handoff review](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/441#pullrequestreview-6215575846), the documentation-only revision `6b3689417d829603de3a242765b42d638080c35e` passed [core](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47743642442), [stateless](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47743642548), [lesson search](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47743642495), [browser](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47743642441) and [current-main regression comparison](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47743642502). The current-main comparison workflow requires the PR base to equal fetched main before testing. The observed SHA was `ae35c05a722075114d49687ab147a759c3c94b45`.

### Handoff follow-up evidence

The [handoff regression archive](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47743642502/artifacts/16028961681) matches the published SHA-256. It reports 3,893 baseline tests and 4,078 candidate tests, with 173 unchanged failures on each side and zero added, resolved, changed, missing or skipped cases. The comparator accepted the candidate.

The [import end-to-end archive](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47748949358/artifacts/16029058615) matches the published SHA-256. It tested the merge ref for branch revision `b1e001a0` against `ae35c05a`. The merge ref and branch revision have the same Git tree. Chromium 145 and WebKit 26 recorded 21 outcomes each with zero unexpected browser errors or production registrations. This evidence applies to that revision and requires a new run for the XS-15 follow-up.

| Phase | Engineering disposition | Evidence or remaining gate |
|---|---|---|
| 1.3.1 | Transport, integrity, ACK, accounting, progress and session contracts tested. PERF-04 verified at handoff for hosted Linux. | Exact follow-up browser and regression runs. ZIP qualification retains the DZ dispositions below. |
| 1.3.2 | XLSX/XLSM parser, limits, date/style decoding and relationship policy tested. | Original generated corpus and XS-08 browser-specific metadata memory evidence remain open. |
| 1.3.3 | VERIFIED for supported locations. | Native fixtures verify worksheet, table headers/totals, global/local names, overlaps, cached spills, custom ranges and sparse boundaries. An ordinary generated workbook independently verified worksheet, table and name reads. |
| 1.3.4 | CSV/TSV contracts tested. | Shared task yield fixes timer clamping (V-13). Tests retain 64 KiB progress cadence and queued cancellation, and verify physical line diagnostics (DATA-13). Exact byte offsets remain outside the diagnostic contract. |
| 1.3.5 | Bounded JSON and precision tested. | JSON uses the shared yield with the existing cancellation and progress contracts. |
| 1.3.6 | Clipboard/manual paths tested. | Local wizard/stack and handoff import e2e. |
| 1.3.7 | Defensive controls implemented and tested. | Original historical corpus gaps and independent human security acceptance remain open. |
| 1.3.8 | Production denial and fixture-only import integration verified at handoff. | Both engines checked the production gate. |
| 1.3.9 | Specialist reports reconciled with follow-up evidence. | Final head CI and independent role/security review requirements remain distinct. |

All five workflows passed at `1cb3732d9f09219a7cc19b45428ffbb6c46e7054`: [core](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47731597285), [stateless](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47731597350), [lesson search](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47731597234), [browser](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47731597213) and [current-main regression comparison](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47731597336). The browser run passed all nine jobs, including the [Chromium](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47731597213/job/146341998621) and [WebKit](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47731597213/job/146341998533) schema-v7 registry comparators. Each comparator passed its tested five-million-cell peak, exact deletion, post-GC retention and responsiveness gates. PSS is sampled whole-browser memory on hosted Linux runners. Low-end and mobile devices remain outside this evidence.

Run `47662743277` on commit `9f3879f6b95e0bc928238f1b03f926a1e3c343f3` passed browser smoke, import e2e, import/browser/ingestion/archive/browser-archive benchmarks, and the WebKit registry matrix. Chromium failed only the repeat-memory gate: three five-cycle trials grew 56.5, 55.8 and 68.3 MiB from first to last post-delete PSS against a 64 MiB per-trial limit. Run `47662743063` (full regression comparison) and all other required workflows passed. The benchmark now performs one exact import/delete warm-up before establishing the repeat-case PSS baseline, so the unchanged 64 MiB gate measures steady-state retention rather than first-use worker/JIT/allocator initialization. Rerun evidence is pending.

The first warm-up rerun (`47690409440`) reached both engine comparators, then exposed a schema defect: post-delete PSS can legitimately be below the warmed baseline, but the v3 comparator treated every delta as non-negative. Relative retained/pre-import/post-delete PSS fields now accept finite signed values; absolute baseline bytes, peak increments, durations, samples, registry bytes and counts remain non-negative. A regression fixture covers below-baseline signed deltas. Exact-head rerun evidence is pending.

The next exact-head rerun (`47692693754`) confirmed that distinction and exposed one historical-schema compatibility case before applying the gates: baseline commit `2de5c073bad2ea5c1a9e4bfc5ef57ba65b5465dc` predates registry byte accounting, so its repeat records correctly contain `null` for `registryBytes`. The comparator now permits that absent measurement only in the historical baseline; candidate repeat registry bytes remain required, finite and non-negative. Regression fixtures reject missing or negative candidate registry bytes. Exact-head rerun evidence is pending.

Run `47694810214` on `84ea09a67bf2d7add2037770e2995f7e64ee386f` reached every browser job. All smoke, import e2e, import/browser/ingestion/archive/browser-archive benchmarks passed; the two registry comparators exposed real shape-specific qualification failures. Chromium reported tall registration-path PSS 186 MiB vs 309 MiB baseline, wide registration-path PSS 237 MiB vs 190 MiB baseline, and wide post-delete PSS 374 MiB vs 131 MiB pre-import. WebKit passed every criterion except wide post-delete PSS, 314 MiB vs 123 MiB. The common wide symptom was caused by merging already-owned staged segments into a second complete cell store and by treating a browser allocator high-water plateau as proof of live retention. The remediation removes that duplicate store and replaces only the unsound wide one-shot recovery assertion with stricter evidence: exact registry zero after deletion plus a second exact 5M-cell cycle whose post-delete PSS growth must remain below 64 MiB in every trial. Peak PSS remains capped at 500 MiB; all other one-shot recovery gates remain unchanged. The tall reference still requires at least a measured 35% registration-path reduction after accounting for the immutable source/staged-transfer floor. Exact-head rerun is pending.

Run `47722271215` on `499262efd48e48aa0be9e792126f1550a3b588b4` passed every short browser job and isolated two measurement/allocation findings in the registry matrix. Chromium wide reported 501 MiB peak and 209 MiB registration-path increment vs 183 MiB baseline. WebKit wide reported 522 MiB peak; its second-cycle post-delete growth was 35.6, 50.0 and 110 MiB. Inspection confirmed the global peak sampler incorrectly included the added recovery cycle, while the wide encoder still created values and validity ArrayBuffers for every numeric column in every batch. Schema v5 freezes the first-cycle peak, measures a post-warm-up third exact cycle independently, and keeps the per-trial 64 MiB steady-state growth and 500 MiB peak limits. The encoder now packs numeric views into two completely covered backing buffers per batch; the protocol deduplicates transfers while rejecting overlaps, aliases and unaccounted slack. Local verification is 359/359 with no failures, skips, cancellations or todos. Exact-head rerun is pending.

Run `47725508822` on `8efa57e5c34e04f7d5021e620c4eeb00b5537e70` passed Chromium and every non-registry browser job. Chromium qualified completely. WebKit passed first-cycle peak (267 MiB), registration-path memory (144 MiB vs 376 MiB baseline), all steady-state peaks (192–246 MiB), timing, responsiveness, exact deletion, and two of three single post-warm-up growth observations (41.7 and 45.6 MiB); one observation was 70.1 MiB against the provisional 64 MiB single-snapshot ceiling. A single fixed-delay PSS delta cannot distinguish one allocator arena step from continuing retention. Schema v6 therefore adds another exact import/delete observation instead of weakening to a one-shot tolerance: each measured cycle must remain below a 96 MiB outlier cap, both must empty the registry and stay below 500 MiB peak, and their aggregate growth must remain below 96 MiB, equivalent to under 48 MiB per cycle across the measured steady-state window. A continuing 70 MiB-per-cycle retention pattern fails the aggregate gate. Exact-head rerun is pending.

Run `47728713665` on `a7dbf2cf159b1ebbb2a36fbe5f4be49f4510dcd4` confirmed the schema-v6 distinction. WebKit kept the registry exactly empty and every measured steady-state peak below 240 MiB, but two trials accumulated 108 and 117 MiB over two cycles (single-cycle deltas 56.1/52.2 and 66.1/51.1 MiB); the third accumulated 89.3 MiB. This is not evidence of live registry reachability because the harness never requested collection: deletion made the stores unreachable, while WebKit's heuristic GC was free to retain an entire 5M-cell typed-array graph across the fixed delay. Playwright 1.58 exposes `page.requestGC()` specifically for memory-leak detection. Schema v7 now requests engine GC before every post-delete PSS sample for both baseline and candidate while preserving all exact-registry, peak, two-cycle and per-cycle gates. Exact-head rerun is pending.

Portable current-head evidence also passed XML well-formedness/limits, activation denial, trust-boundary/prototype safety, text/JSON boundaries, JSON precision, session isolation, clipboard safety, and 36/36 self-contained ZIP lifecycle cases. Python is unavailable on this host, so Python-generated workbook corpus probes could not be regenerated; the missing `xs-merged.xlsx` fixture is recorded as an environment evidence blocker rather than a product failure.

## Phase requirements

| ID | Phase | Description | Severity | Lifecycle | Affected files | Required corrective action | Regression / verification | Evidence / commit | Blocker | Final acceptance |
|---|---|---|---|---|---|---|---|---|---|---|
| R-1.3.1A | 1.3.1 | Exact ingestion protocol and schemas | High | TESTED | `ingestion-protocol.mjs`, transport/sender | Run browser parity and exact-head CI | protocol, transport, stack tests | 358-test run; shared failure normalization | browser/CI run | Pending |
| R-1.3.1B | 1.3.1 | Immutable-source integrity and hashing | High | IMPLEMENTED | `source-verification.mjs`, `sha256.mjs`, service | Reverify streamed hashing, change detection, cancellation | SHA, service, stack tests | `49d72140`, `df9043eb` | current-head run | Pending |
| R-1.3.1C | 1.3.1 | Monotonic progress, liveness and completion | Medium | IMPLEMENTED | protocol, client, entry, transport | Reverify discovery/validation/import/registration progress and watchdog | protocol, watchdog, browser e2e | `df9043eb`, `8e9c1476` | browser run | Pending |
| R-1.3.1D | 1.3.1 | Independent cumulative resource accounting | High | IMPLEMENTED | stage, service, ZIP/task context | Reverify task-scoped cells, bytes, metadata and expansion | stage, capacity, ZIP boundary tests | `507a572d` | current-head run | Pending |
| R-1.3.1E | 1.3.1 | Random ACK receipts and bounded in-flight data | High | IMPLEMENTED | sender, transport | Reverify replay/mismatch/timeout behavior | sender/transport tests | prior evidence | current-head run | Pending |
| R-1.3.1F | 1.3.1 | Columnar encodings and exact typing | High | IMPLEMENTED | batch encoder, typing, column store | Reverify parity and invalid-value handling | typing, columnar parity tests | `49d72140`, `df12949b` | current-head run | Pending |
| R-1.3.1G | 1.3.1 | Bounded ZIP and DEFLATE qualification | Critical | TESTED | `zip-container.mjs`, `deflate-bounded.mjs` | Rerun generated adversarial corpora and native browser parity | ZIP/DEFLATE suites and probes | 22/22 focused; 358/358 full | corpus/browser evidence | Pending |
| R-1.3.1H | 1.3.1 | Session binding, revocation and termination | High | IMPLEMENTED | lifecycle, entry, session | Reverify revoke/downgrade/termination and fresh worker | session/cancellation/e2e | prior evidence | current-head run | Pending |
| R-1.3.1I | 1.3.1 | Capacity and memory qualification | Critical | VERIFIED | column store, dataset, benchmarks | Preserve packed wide batches, zero-copy conversion and two-cycle recovery coverage | registry/import/browser benchmarks | `47731597213`, both engines; 359/359 local | none for tested Linux browser matrix | Gates passed at `1cb3732d` |
| R-1.3.1J | 1.3.1 | Exact-head CI and current-main comparison | High | VERIFIED | workflows, full repository | Recheck CI after each subsequent commit | required workflows | Five passing runs linked above | subsequent head requires fresh CI evidence | Passed at `1cb3732d` |
| R-1.3.2 | 1.3.2 | Safe XLSX/XLSM parser, OPC, styles and dates | Critical | TESTED | XLSX adapter, XML reader, ZIP | Rerun generated structural corpus and browser parity | XLSX/XML suites and probes | 16/16 XLSX; XML full-suite/probe pass | corpus/browser evidence | Pending |
| R-1.3.3 | 1.3.3 | Excel sheets, tables, ranges, names and spills | High | VERIFIED | XLSX adapter, wizard | Preserve exact discovery/read location agreement | XLSX fixtures, generated ordinary workbook and browser e2e | native adapter tests; browser `47743642441` | original XS corpus tracked separately | Supported location behavior verified |
| R-1.3.4 | 1.3.4 | CSV/TSV/TXT parser and encodings | High | IMPLEMENTED | delimited adapter, text decoder | Reverify malformed, boundary and clipboard cases | delimited/decoder/stack tests | prior remediation | current-head run | Pending |
| R-1.3.5 | 1.3.5 | Bounded JSON parser and precision | High | IMPLEMENTED | JSON reader/adapter | Reverify depth, duplicate keys, precision, prototype safety | JSON suites and XS precision probe | `df12949b` | current-head run | Pending |
| R-1.3.6 | 1.3.6 | Clipboard and manual entry | Medium | IMPLEMENTED | live wizard, delimited/JSON adapters | Reverify shared validation and permissions fallback | wizard/stack/clipboard probe | `df9043eb` | current-head run | Pending |
| R-1.3.7 | 1.3.7 | Cross-parser security and trust boundaries | Critical | AUDITED | all adapters, protocol, service | Obtain independent acceptance and exact-head browser/corpus evidence | security/adversarial/property tests | specialist compendium; 358/358 | human/browser/corpus | Pending |
| R-1.3.8 | 1.3.8 | End-to-end import behind a closed production gate | Critical | IMPLEMENTED | worker entry/bootstrap, wizard | Reverify real UI flow and production denial | activation-gate and browser e2e | prior evidence | browser run | Pending |
| R-1.3.9 | 1.3.9 | Specialist audits, remediation and acceptance record | High | IN PROGRESS | audit reports/register | Close browser/PSS/corpus/CI findings and obtain independent acceptance | audit-specific tests | 16 role records; 358/358 native | external evidence/acceptance | Pending |

## DEFLATE / ZIP findings

| ID | Phase | Description | Severity | Lifecycle | Affected files | Required corrective action | Regression / verification | Evidence / commit | Blocker | Final acceptance |
|---|---|---|---|---|---|---|---|---|---|---|
| DZ-01 | 1.3.1G | Dynamic-Huffman CPU amplification | Medium | IMPLEMENTED | `deflate-bounded.mjs` | Reproduce adversarial before/after and verify memory/cancel/deadline | `perf_probe*`, bounded tests | `df12949b`; committed result JSON | current-machine rerun | Pending |
| DZ-02 | 1.3.1G | HDIST/reference differential | Low | IMPLEMENTED | `deflate-bounded.mjs` | Rerun both differential corpora; explain zero residual divergence | `diff_deflate.mjs` | `df12949b` | corpus runtime | Pending |
| DZ-03 | 1.3.1G | Task-level deadline and idle budget | High | TESTED | ZIP, XLSX task context, transport | Verify native browser parity | ZIP/XLSX boundary tests | cumulative deadline regression; 358/358 | browser parity | Pending |
| DZ-04 | 1.3.1G | Aggregate expansion accounting | High | TESTED | ZIP, XLSX adapter | Verify native browser parity | ZIP/XLSX boundary tests | cumulative expansion regression; 358/358 | browser parity | Pending |
| DZ-05 | 1.3.1G | Native decompression error normalization | Medium | IMPLEMENTED | `zip-container.mjs` | Reproduce malformed native stream and invalidation | native probe, ZIP tests | `db8d8889`, `c4e6b775` | browser parity | Pending |
| DZ-06 | 1.3.1G | Filename and hidden-metadata security | Medium | IN PROGRESS | `zip-container.mjs` | Verify controls, normalization, case/trailing collisions, comments/extras; document residuals | crafted ZIP corpus | `45933134`, `ad907cb4` | threat-model decision for comments/extras | Pending |
| DZ-07 | 1.3.1G | Promise-only asynchronous error contract | Medium | IMPLEMENTED | ZIP policy wrapper | Verify no synchronous policy/config throws | ZIP lifecycle/tests | `399d9e06`, `6b57623c` | current-head run | Pending |
| DZ-08 | 1.3.1G | Extraction-version validation | Medium | TESTED | `zip-container.mjs` | Verify native browser parity | ZIP tests/corpus | local/central/minimum-matrix regression; 22/22 | browser parity | Pending |
| DZ-09 | 1.3.1G/1.3.8 | CRC verification and atomic rollback | High | TESTED | ZIP, stage, service/registry | Rerun in browser e2e | ZIP lifecycle + stack fault tests | real-stack late-CRC rollback; stack 10/10 | browser e2e | Pending |

## XML / Excel and cross-parser findings

| ID | Phase | Description | Severity | Lifecycle | Affected files | Required corrective action | Regression / verification | Evidence / commit | Blocker | Final acceptance |
|---|---|---|---|---|---|---|---|---|---|---|
| XS-01 | 1.3.2/3 | Quadratic spill/table router and cancellation stall | Medium | IMPLEMENTED | XLSX adapter | Rerun 16/64/256 anchors and cancellation probe | p03/p15, XLSX tests | `df12949b` | current-head run | Pending |
| XS-02 | 1.3.2 | Cumulative cell/shared-string text amplification | Medium | IMPLEMENTED | XLSX adapter | Verify early per-append rejection and bounded memory | p02, XLSX tests | `df12949b` | current-head run | Pending |
| XS-03 | 1.3.5 | JSON 17-digit silent rounding | Low | IMPLEMENTED | JSON reader | Verify shared precision policy | p11, JSON tests | `df12949b` | current-head run | Pending |
| XS-04 | 1.3.3 | Duplicate table IDs and preview/read divergence | Low | IMPLEMENTED | XLSX adapter | Reverify duplicate rejection and unique locations | p03, XLSX tests | `df12949b` | current-head run | Pending |
| XS-05 | 1.3.3 | Defined-name scope leading-zero bypass | Low | IMPLEMENTED | XLSX adapter | Reverify canonical scope and duplicate rejection | p03, XLSX tests | `df12949b` | current-head run | Pending |
| XS-06 | 1.3.7 | Bidi/format controls in displayed labels | Low | IMPLEMENTED | protocol, live wizard | Verify display sanitization without changing stored values | p06/p13, wizard tests | `df9043eb` | current-head run | Pending |
| XS-07 | 1.3.6/7 | Clipboard lone-surrogate contract gap | Low | IMPLEMENTED | live wizard, delimited adapter | Verify shared pre-Blob validation | p13, wizard tests | `df9043eb` | current-head run | Pending |
| XS-08 | 1.3.2 | XML metadata tree memory amplification | Low | TESTED | XML reader, XLSX adapter | Measure retained memory in browser corpus | p05 and tree tests | 100k generic/50k XLSX caps; p01/full suite | browser memory | Pending |
| XS-09 | 1.3.3 | Every table part parsed despite location cap | Low | IMPLEMENTED | XLSX adapter | Reverify parse cap, omitted count and targeted read | p03, XLSX tests | `df12949b` | current-head run | Pending |
| XS-10 | 1.3.2 | XML well-formedness gaps | Info | TESTED | XML reader | Rerun browser parity | p01 + XML tests | `]]>`/comment regressions; p01/full suite | browser parity | Pending |
| XS-11 | 1.3.2 | Over-strict unused/encoded relationship targets | Info | TESTED | XLSX adapter | Rerun generated OPC corpus | p03, XLSX tests | followed-only safe resolver; XLSX 16/16 | generated corpus | Pending |
| XS-12 | 1.3.7 | Prototype-bearing discovery objects | Info | TESTED | protocol | Verify browser structured-clone parity | p09, protocol tests | null-prototype regression; p09/full suite | browser parity | Pending |
| XS-13 | 1.3.7 | Failure truncation can create lone surrogate | Info | IMPLEMENTED | child/protocol | Verify code-point truncation and well-formed messages | p09, protocol tests | `df9043eb` | current-head run | Pending |
| XS-14 | 1.3.7 | Adapter option/error inconsistency | Low | IMPLEMENTED | adapters/service | Reverify shared schemas and unknown-option rejection | p16, adapter tests | `df12949b` | current-head run | Pending |
| XS-15 | 1.3.9 | Duplicated constants/dead/test-only paths | Info | TESTED | parser/protocol modules, location helpers, wizard | Share policy values and coordinate conversions, remove unused descriptor export, retain intentional test seams | static audit and native suite | handoff follow-up | CI on the consolidation commit | Local pass |
| XS-16 | 1.3.8 | Post-registration rollback and retry ledger | Low | TESTED | service, worker service | Rerun browser e2e | existing fault-injection/parity tests | implemented before arrival; 358/358 | browser e2e | Pending |
| XS-17 | 1.3.7 | Allocation failures lose resource classification | Info | TESTED | child/entry error mapping | Verify browser engine parity | protocol regression | shared normalization maps RangeError safely | browser parity | Pending |

## Existing review findings and performance

The detailed descriptions for SEC, DATA, ARC and V findings are preserved in `PHASE_1_3_TRACEABILITY_AND_FINDINGS.md` and the verification audit. The rows below ensure every retained ID has a current lifecycle disposition; their affected files and tests are those named in that traceability file.

| ID(s) | Phase | Description | Severity | Lifecycle | Affected files / action / regression evidence | Evidence / commit | Blocker | Final acceptance |
|---|---|---|---|---|---|---|---|---|
| SEC-01..07 | 1.3.7 | Trust-boundary, metadata, failure and report hardening | Medium/Low | IMPLEMENTED | Reverify protocol/XLSX security suites | `aec8e892` | current-head run | Pending |
| SEC-08 | 1.3.1G | Bounded decoder approval/qualification record | Info | AUDITED | Keep owner qualification distinct from independent acceptance | reports/source | human acceptance | Pending |
| SEC-09/10/12 | 1.3.7 | Original descriptions unavailable | Unknown | AUDITED | Preserve evidence gap; replacement qualification is XS-01..17 | replacement audit | unavailable originals | Cannot verify originals |
| SEC-11 | 1.3.8 | Empty stage registration | Medium | IMPLEMENTED | Reverify service rollback/empty-stage tests | `aec8e892` | current-head run | Pending |
| DATA-01..12 | 1.3.2-6 | Parser/data-integrity remediation | High-Low | IMPLEMENTED | Reverify adapter, typing, stack and UI tests | prior commits through `df12949b` | current-head run | Pending |
| DATA-13 | 1.3.4 | Diagnostic line/byte precision | Low | VERIFIED | Multiline CRLF tests confirm logical and physical line differ and both are reported. Raw byte offsets across source encodings are outside the diagnostic contract. | delimited adapter regression | none for current coordinate contract | Accepted byte-offset limitation |
| DATA-14 | 1.3.6 | Manual rows and clipped names | Low | IMPLEMENTED | Reverify wizard boundary tests | `2aa35327` | current-head run | Pending |
| DATA-17 | 1.3.8 | UI explanations | Low | IMPLEMENTED | Reverify live wizard notes | `2aa35327` | current-head run | Pending |
| ARC-01..13 | 1.3.1-9 | Architecture review findings | High-Low | IMPLEMENTED | Reverify stack, benchmark, activation and UI suites; ARC-10 single hash changed in `df9043eb` | commits in traceability | current-head/browser runs | Pending |
| ARC-14 | 1.3.9 | Original description unavailable | Unknown | AUDITED | Replacement qualification is XS-01..17 | replacement audit | unavailable original | Cannot verify original |
| PERF-01..03 | 1.3.1I | Dictionary/raw-text/report capacity defects | High/Medium | IMPLEMENTED | Reverify capacity and high-cardinality workloads | `01d9a37a` | benchmark run | Pending |
| PERF-04 | 1.3.1I | 0.8-1.3 GB PSS at five million cells | High | VERIFIED | Packed numeric batches and zero-copy wide segments. Schema v7 requests GC before post-delete samples and gates independent first/steady peaks, exact deletion, two-cycle wide retention, repeat cycles, cancellation and responsiveness | `1cb3732d`; `47731597213`, Chromium and WebKit | Measurement scope is hosted Linux browsers | Benchmark gates passed |
| V-01..05 | 1.3.2-9 | Header, preview, routing, notes and real-stack gaps | Medium | IMPLEMENTED | Reverify stack/XLSX/benchmark tests | `9d8eafe1` | current-head run | Pending |
| V-06/07 | 1.3.4/2 | Final blank record and Excel datetime semantics | Low | IMPLEMENTED | Reverify new explicit behaviors and UI diagnostics | `df12949b` | current-head run | Pending |
| V-08/09 | 1.3.5/4 | Option and long-header drift | Low | IMPLEMENTED | Reverify service/stack tests | `9d8eafe1` | current-head run | Pending |
| V-10/11 | 1.3.1C | Heartbeat and progress model | Low | IMPLEMENTED | Reverify watchdog and progress tests/browser flow | `df9043eb`, `8e9c1476` | browser run | Pending |
| V-12 | 1.3.1F | Dead quadratic encoder scan | Low | IMPLEMENTED | Reverify typing/encoder suite | `9d8eafe1` | current-head run | Pending |
| V-13 | 1.3.4 | Per-64KiB scheduling overhead | Low | TESTED | CSV and JSON use a shared task yield without nested browser timer clamping where MessageChannel is available. Preserve chunk cadence and cancellation. | queued-abort and adapter tests | follow-up browser benchmark | Local pass |
| V-14 | 1.3.7 | Failure/display control sanitization | Low | IMPLEMENTED | Reverify protocol/UI/security probes | `9d8eafe1`, `df9043eb` | current-head run | Pending |
| V-15 | 1.3.7 | Validation counter cross-checks | Low | IMPLEMENTED | Reverify stack report cross-checks | `df9043eb` | current-head run | Pending |
| V-16/17 | 1.3.9/8 | Stale docs and UI copy/progress chatter | Low | IN PROGRESS | Reconcile all docs at final head; recheck UI | prior commits + this register | final evidence | Pending |
| V-18 | 1.3.8 | Static production-gate checks | Info | IMPLEMENTED | Reverify runtime production gate in browser e2e | prior e2e | browser run | Pending |

## External gates (not engineering closure)

| Gate | Status | Required owner/human action |
|---|---|---|
| Independent human security acceptance | Outstanding | Review ZIP/DEFLATE and XML/Excel qualification evidence |
| Approving GitHub review | Outstanding. No submitted review observed on PR #441 | Complete an approving review after resolving remaining evidence gaps |
| Production activation | Explicitly unauthorized | Separate reviewed authorization after merge readiness; do not change in this PR |
| Merge | Explicitly unauthorized | Owner/human merges only after acceptance |
