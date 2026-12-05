# Phase 1.2 independent audit remediation tracker

Sources: [earlier independent audit](audits/phase-1.2/PYPLOT_PHASE_1_2_INDEPENDENT_AUDIT.md) at 4788d94 (70.1/100, historical) and independent close-out re-audit at 090631dfb0188d0052efd81277b83dec3bfd62ee (68.5/100). See [close-out findings and evidence index](audits/phase-1.2-closeout/README.md). Merge NO-GO at the audited head due to C13-01/G-02; correction committed at 59a9c4f, exact-current-head verification required. Parser development conditional after approved merge. Real imports NO-GO. Main 2f27b1b integrated at 237b1b6; recheck current main ancestry before merge. Current acceptance record: [FINAL_ACCEPTANCE_RECORD.md](FINAL_ACCEPTANCE_RECORD.md). Table reflects independent re-audit and verified correction evidence through 62048ac; chronological notes below are historical.

| ID | Severity | Finding | Deadline / package | Status |
|---|---|---|---|---|
| P12-01 | P1 | Total-duration watchdog destroys workspace | B design; C implementation before activation | Fixed for demonstration scope; progress-aware watchdog independently verified at 090631d; real parser isolation and timeout distinction C13-04 remain |
| P12-02 | P2 | Main-thread normalized input/clone | B before parser code | Open; 134–203 ms main-thread clone/timer gap at 5M cells locally; direct ingestion and authorized orchestration before activation |
| P12-03 | P3 | Wall-clock grace deadline | C before activation | Open; independent probe reproduced wall-clock deadline |
| P12-04 | P3 | Transient status/exception classification | C before activation | Open; policy decision |
| P12-05 | P2 | Thin single-location contract | B before parser code | Versioned source/location and per-location drafts independently verified; real adapter discovery and C13-05 before parsing |
| P12-06 | P2 | Counts-only validation; warnings not acknowledged | B contract; C enforcement | Structured diagnostics and warning gates independently verified; C13-03 full-scope enforcement before activation |
| P12-07 | P2 | Registration orchestration and reconciliation | C before activation | Open |
| P12-08 | P3 | Dirty draft gate only in DOM | B before parser code | Fixed and independently verified at 090631d |
| P12-09 | P3 | Cooperative yield overhead | E / 1.12 or watchdog implementation | Open; cooperative overhead measured, track in later benchmarks |
| P12-10 | P3 | Abort during authorization wait | C before activation | Open |
| P12-11 | P3 | Silent empty workspace after revoke | C before activation | Open |
| P12-12 | P3 | Focus on initial page load | D before activation | Fixed and independently verified at 090631d; initial load focus BODY |
| P12-13 | P3 | Visual and workflow issues | D before activation | Open; configuration step 2610 px tall at 320 px; visual improvements before activation |
| P12-14 | P3 | Forced colors, target size, error association | D before activation | Open; forced-colors selection not distinct and 17 px checkbox targets; manual AT not tested |
| P12-15 | P3 | Draft lost on temporary suspension | C owner decision | Open |
| P12-16 | P3 | Legacy commands dispatchable | B before parser code | Fixed and independently verified at binding and worker entry |
| P12-17 | P3 | Documentation drift | A before merge | B11.6: records reconciled to 3bc5e81 including the G-02 result; independent C13-02 verification done (see audits/phase-1.2-b11.6/) |
| P12-18 | P2 | Regression comparison masks changed causes/missing tests | B before parser code | C13-01 fixed at 59a9c4f and independently mutation-verified; B11.6-01 (tests introduced as skip/todo were accepted) fixed in 513f66f with a failing-without-fix test |
| P12-19 | P2 | Full-data profile absent | C before activation | Open |
| P12-20 | P3 | Configuration/metadata contract gaps | B before parser code | Configuration contract independently verified; C13-06 cross-reference checks and registry mapping before activation |
| P12-21 | P4 | Minor lifecycle and duplicated regex | E later | Partially fixed; closed subscription independently verified; regex duplication remains later |
| G-01 | Gate | Live non-admin denial and lifecycle matrix | C before activation | Unverified; owner Option B defers until before real imports, not shell merge |
| G-02 | Gate | Full regression on integrated head/current main | A before merge | PASSED at 3bc5e81: run 47535760395 baseline 2f27b1b = current main, 173/173 existing failures, added/resolved/changed/missing/skipped 0, accepted:true. Any later commit (including B11.6 corrections) requires a new passing run on that exact head; no waiver |
| B11.6-01 | P3 | Comparator accepted tests introduced as skip/todo | A before merge (tooling) | Fixed in 513f66f; latent at 3bc5e81 (0 skip/todo tests in candidate) |
| C13-10 | P4 | Benchmark evidence not tied to measured tree / PR head | E later | Fixed in 1a7b5f2 (measured commit, PR head/base, dirty flag) |
| B11.6-04 | P2 | G-02 job budget too small: 35-minute timeout cancelled two runs at dd22c16 mid-candidate (main baseline alone took ~19 min) | A before merge (tooling) | Job budget raised to 60 minutes; comparator, inputs and acceptance rule unchanged; exact-head G-02 must pass on the resulting head |

## Owner decisions and release conditions

Keep existing 120-second window, current transient classification, draft clearing and current dataset limits unchanged until the owner explicitly decides policy. Do not infer authorization to alter these from approval to proceed with Package A. No real imports, policy changes, public release or production merge. Required approving review and owner merge approval remain outstanding. Separate independent review of first parser PR and manual assistive-technology acceptance before activation.

## Evidence and limits

Auditor reported 88 native / 22 navigation passed on candidate and local main integration; local Chrome passed, WebKit from CI; 54 probes (35 verification, 2 defect reproduction, 17 observations); 48 screenshot captures and zero automated axe violations; N-03/N-04 live administrator verified. Local integration introduced no new failure identities. Original regression CI used stale base. Integrated CI core 47489524702 and browser 47489524878 passed; full comparison pending. These are historical test observations, not proof of future import safety. The 70.1 weighted score is not directly comparable with the previous unweighted 72.

## Regression evidence hardening

Comparator now preserves terminal pass/fail/skip/todo outcomes, nesting and multiplicity; fingerprints error type, code, message, application frame and nested causes; blocks missing tests and changed causes. Eight dedicated tests added. Baseline workflow requires current main ancestry, records exact revisions, uses equal test concurrency of two. Conservative matching may flag flaky failures or changed messages; inspect raw artifacts rather than waive failures. Duplicate same-name/same-depth tests are still compared as multisets, not uniquely identified by parent path. Final integrated CI pending. This limited CI hardening is advanced from Package B into closeout; no parser or import activation work.

## P12-01 first watchdog implementation

P12-18 core CI 47490082703 verified 96/96 native and 11/11 navigation; browser CI 47490082696 passed. Full strengthened comparison pending. Registration now runs cooperatively regardless of caller signal; progress refreshes inactivity, absolute budget remains bounded, cancellation grace precedes termination. Seven focused tests added. Development defaults 30s idle / 300s total / 5s cancellation grace retain existing idle threshold and add bounded extension; owner approval and benchmark tuning required before activation. No guarantee of survival of genuinely crashed or unresponsive workspace worker. P12-02 parser isolation and transport remain open. No imports enabled or authorization policy changes.

## P12-02 first architecture package

Watchdog core and browser CI passed on 4585d4b (47490607013 / 47490606991). Full regression pending. Added worker-side ingestion design and a parser-independent child preparation supervisor with six unit tests. Child failure/cancel/timeout cannot directly mutate registry; fake-worker unit tests only, not a real nested worker acceptance test. No actual adapter, file parsing or workspace command connected. See INGESTION_ARCHITECTURE.md. Defaults provisional; no owner policy change. P12-01 remains open for end-to-end fault isolation and benchmarks.

## P12-05 source-location foundation

Ingestion supervisor core CI 47490831585 passed; browser/full regression pending at inspection. Added source-location.mjs and eight dedicated tests: immutable source identity, file fingerprint, Excel worksheet/table/name scope/cell/spill selectors, duplicate prevention and ordered multiple selections. Existing synthetic wizard remains single-location; next migrate to per-location drafts before parser code. No actual imports or policy changes. See SOURCE_LOCATION_CONTRACT.md.

## P12-05 controller integration

Source-location core CI 47491044523 passed. Wizard controller now accepts versioned ordered selections, preserves unchanged per-location drafts, invalidates affected drafts on descriptor/source changes, requires all selected locations to complete each stage and binds pending task tokens to location identity. Seven native tests added. Existing single-location synthetic UI remains compatible; no real file selection or import activation. CI pending on controller changes. P12-06/P12-20 and P12-08 remain open.

## P12-06 structured diagnostics

Multi-location core CI 47491228286 passed. Added versioned immutable diagnostics with bounded entries/text/occurrences, zero-based row/column indices, explicit scope and completion, aggregate omitted counts, location binding, warning acknowledgement and controller progression checks. Eight tests added; existing warning-flow test strengthened. Demo counts compatibility marked scope=demo; real import remains disabled. Full parser verification and authorization-bound commit gate remain Package C. CI pending.

## P12-20 / P12-08

Added versioned import configuration with independent column identity, role, unit, precision, levels, temporal and parser options, explicit missing tokens, source/order reference, subgroup/stage and user-entered specifications. Import draft only; no actual sort, coercion, token replacement or registry persistence. Legacy demo configure calls remain compatible. Controller dirty gate blocks forward/back/restart/location switching until apply/discard; demo view marks dirty on input without rebuilding fields and supplies discard buttons. Six focused tests added. CI pending. No parser activation or owner policy change.

## P12-16 transport isolation

Explicit workspace command allowlist now enforced at both authorized binding and actual worker entry. Legacy preview/analysis stay internal to service compatibility tests; arbitrary commands rejected before auth RPC or worker dispatch. Two focused tests added. No role policy changes, no parser activation. Full regression and browser CI remain mandatory.

## B9.1 nested worker integration

Prior head c675429 passed core, browser, stateless test bank and smart search CI. Full comparison still running at inspection. Added actual browser nested-worker fixture exercising supervisor and registry together, with six scenarios and state/ledger/transfer assertions in both browser engines. Fixtures reside in scripts, served only by test HTTP server. New browser CI pending. Production authorization/parent watchdog integration remains open; no imports enabled.

## B9.2 lifecycle integration

B9.1 browser run 47492410485 passed Chromium nested assertions but failed pageerror collection (intentional child crash propagated as null); WebKit not reached. Supervisor now prevents default propagation of handled child errors rather than filtering page errors. Added real WorkspaceSession/DatasetWorkerClient test with nested CI-only transport for cancellation, failure, temporary suspension and recovery, revoke, identity switch, sign-out, parent error and no silent recreation. Test role provider is simulated. Fixture maps register to staging only; production parser transport remains disabled. CI pending; child termination on parent termination follows browser lifecycle and is not independently instrumented. No role policy changes.

## B9.3 multi-location demonstration UI

Excel demonstration now offers five synthetic locations (worksheet/table/workbook name/custom range/saved spill). Explicit apply/discard, per-stage active dataset selector, independent previews across manufacturing/sales/finance/quality/inventory, per-stage completion count and all-location progression gates, dirty-switch rejection with selection restored, aggregate disabled import review. Native DOM and real browser regression coverage added. Non-Excel synthetic flow unchanged. B9.2 core CI passed (47492698473); browser and full regression pending at inspection. No file picker, actual workbook fingerprint or parser, no registration enabled. New CI pending.

## B9.4 advanced configuration and diagnostics UI

B9.3 core/browser CI passed (47492898462/47492898465). Added native collapsible per-column configuration editor, versioned schema apply, roles, units, precision, JSON arrays for ordered category levels and missing tokens, engineering specifications, temporal options, ordering, subgroup/stage and parser declarations. Synthetic preview diagnostics show structured type mismatch, missing observations, duplicate display names and demo-only information. No actual parsing, sorting or coercion. Added DOM regression covering persistence and error gate; latest CI pending. Full parser validation, advanced browser acceptance and registry metadata mapping remain outstanding.

## B9.5 comprehensive browser dirty-state coverage

B9.4 core failure 47493406666 was a test setup defect: it switched a configured numeric column to text without clearing numeric-only decimal precision; the apply correctly failed and the test then validated the old configuration. Fixed test to clear incompatible precision and assert apply success before expecting TYPE_MISMATCH. B9.4 browser smoke 47493406665 passed. Expanded Chromium/WebKit test for dirty name/header, measurement units, decimal precision, type, role, levels, missing tokens, specification limits, ordering/subgroup/stage, parser encoding, invalid temporal metadata; each checks next disabled, Back/Restart and dataset switch denied, retained input, explicit discard/apply, independent dataset metadata, and authorization loss while dirty. No production imports enabled. New CI pending.

## B9.6 browser command isolation

Prior B9.5 core CI 47493625834 passed, including the corrected B9.4 DOM test; browser/full comparison pending at inspection. Added browser tests using real binding, session, client, facade and production dataset worker: 13 legacy/malformed/arbitrary operations denied at each boundary, no RPC or dispatch on binding rejection, registry and registration ledger unchanged, modern numeric projection remains usable, invalid protocol denied, facade excludes generic and legacy commands and simulated non-admin list denied. A raw worker owns a separate local registry, so command allowlisting is not a server-side auth boundary. No production command changes or imports enabled. New CI pending.

## B9.7 benchmark implementation

Prior head a8ba8ff core CI passed; browser run 47493785273 passed Chromium B9.6, B9.1/B9.2 then failed B9.5 locator timeout. Corrected relative locator scope for advanced panels; no assertion removed. New production-limit six-size core and Chromium/WebKit benchmark suite, range/projection limits, cooperative cancellation with registry/ledger invariants, main-thread timer gap and clone dispatch, transferable round-trip/detachment, memory snapshots where available and archived JSON evidence. Browser benchmark separate job. No performance claims until measured. Timing metrics observational; no owner-approved latency or memory thresholds. CI pending.

## B9.8 browser accessibility correction and benchmark evidence

At fd08787, core CI 47494084943 passed 142 native and 11 navigation tests; all six core and twelve browser benchmark cases passed (browser job 145593131247). Chromium registration 31.9–4130.6 ms; WebKit 22–4832 ms; cancellation 2–3 ms, registry preservation all cases. Largest timer gaps 141.6/271 ms respectively; browser memory unsupported in WebKit and constant coarse values in Chromium, not usable as peak memory. Browser smoke failed locating exact Data type label because wrapping label includes select options; explicit aria-labelledby points at standalone caption, and stable column index identifies panel. Added DOM regression, preserved all smoke assertions. Full comparison 47494085028 still running at inspection. New candidate requires CI verification; no imports enabled.

## B9.8 authorization teardown event race

Browser run 47494565554 advanced beyond prior field locator failure but failed final pageerror assertion with Wizard is closed or locked. Focused dirty input can emit change while authorization removes its panel. Guard editor/location dirty callbacks against hidden, disposed, detached, locked, closed and pending state; hidden actions fail closed. Add DOM and browser tests for late events from revoked/obsolete controls. No pageerror filtering or acceptance assertion removal. Latest CI pending.

## Current closeout (supersedes historical pending statuses)

At de86da5, 144/144 native, 11/11 navigation and both browser engines passed; B9.1–B9.7 synthetic integration and benchmarks passed. G-02 full comparison 47494840579 still running. Current main 2f27b1b verified ancestor. See FINAL_INTERNAL_PERSONA_REVIEW.md and INDEPENDENT_REVIEW_HANDOFF.md. Closeout fixes stale actions, initial focus, failed synthetic task recovery and closed subscription; latest CI required. P12-05/06/08/16/20 demo paths verified on prior candidate, production mapping/full validation remain open. P12-01/02 direct authorized ingestion remains open. G-01 live role matrix deferred only until activation under Option B. P12-17 documentation reconciled pending independent review. No final merge approval or import activation.

## Independent close-out re-audit (090631d) — current acceptance record

Fresh weighted score 68.5/100; 146 native, 11 navigation, 23 new probes, local Chromium smoke and CI WebKit passed. 48 automated axe scans zero violations; manual assistive technology and live role matrix not tested. Required comparison failed with 96 path-only changed causes in 19 files, 173 failures on each side, no added/resolved/missing tests. Local comparison after root normalization identified no PR-attributable regression; two unrelated test-file OOM kills and one pre-existing flake are not waived by CI. C13-01 fix at 59a9c4f passes explicit checkout roots and preserves filenames, unrelated absolute paths, error types/codes/messages/frames/nested causes and missing/skipped/changed gates. Four focused tests added; fresh exact-head CI pending. No current-head pass claimed. C13-02 status drift reconciled here and in DATASET_CORE. A10-03 failed-task recovery UI path still needs targeted coverage. See [close-out index](audits/phase-1.2-closeout/README.md) for all C13 findings. No activation-policy changes or import enablement.

## B11.2 / A10-03 targeted UI recovery coverage

Four new JSDOM tests drive actual view buttons and real controller validation, injecting malformed completion data for preview and validation and simulating revocation between schema rejection and UI recovery in both paths. Assert aborted token, pending cleared, correct feedback, controls restored, no stale completion, preservation of other draft/configuration/validation, retry without restart, disabled final import, and no page errors. Guard feedback against late writes after revocation/closure. No production parser hooks or authorization policy changes. Exact-head CI required; tests not yet verified at commit preparation.

## B11.4 archival evidence verification

Both original audit ZIPs now accessible. CRC checks passed (74/94 ZIP entries, 69/85 actual files); closeout SHA-256 manifest 84/84 passed. Four standalone reports match closeout ZIP. Fourteen selected original files in public repository verified byte-for-byte by Git blob ID (12 closeout + 2 historical), including reproduction and benchmark JSON evidence. See audits/phase-1.2-closeout/ARCHIVE_MANIFEST.json. Raw TAP logs include an email address; full ZIPs, signed-in screenshots and other unreviewed material not public. Private full-evidence retention remains outstanding. Exact functional candidate da7d456 passed 154 native, 11 nav, both browser engines, all four A10-03 tests; G-02 still running at inspection. Archive-only changes do not substitute for exact final-head CI. No merge approval or import activation.

## B11.5 current acceptance documentation (supersedes earlier pending statuses)

See FINAL_ACCEPTANCE_RECORD.md for revision-pinned evidence and checklist. At 62048ac, core 47535217921 passed 154 native and 11 navigation tests, including all four new comparator and all four A10-03 recovery tests. Browser 47535217645 passed. Full comparison 47535218229 in_progress at inspection; no G-02 acceptance claimed. Main 2f27b1b verified ancestor, zero behind. Original audit score 68.5/100 applies to 090631d only. B11.1/2 automated verification complete; B11.3 open; B11.4 public-safe archive complete, private full retention open; B11.5 reconciled, B11.6 focused independent review and B11.7 approval outstanding. Subsequent doc commit requires exact-head CI; no imports enabled.


## B11.6 focused independent verification (supersedes B11.5 pending statuses)

Verified at 3bc5e81 against main 2f27b1b (0 behind): C13-01 and A10-03 fixes mutation-verified; G-02 accepted:true (run 47535760395); all other checks green including Chromium and WebKit smoke; 14 archived originals byte-identical to source ZIPs. Corrections 513f66f (B11.6-01) and 1a7b5f2 (C13-10) add 5 tests (native 159/159). Fresh score 72.6/100 with the 090631d method. Verdicts: shell CONDITIONAL GO for the exact passing head subject to required review and owner authorization; Phase 1.3 CONDITIONAL GO after merge; real imports NO-GO. See [audits/phase-1.2-b11.6/](audits/phase-1.2-b11.6/README.md).
