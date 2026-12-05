# Remaining Phase 1.3 and activation requirements — PR #439

Status after B11.6 focused verification. These requirements are not waived by a Phase 1.2 shell merge.

## Before Phase 1.3 parser code lands (Phase 1.3 gate)

| ID | Requirement | Evidence of gap |
|---|---|---|
| C13-05 | Validate worksheet names against Excel rules (no `: \ / ? * [ ]`, at most 31 characters, no silent trimming) | 090631d close-out probe 15 |
| C13-06 | Cross-check role references: `subgroupId` must name a subgroup-role column; ordering column type rules | close-out probe 17 |
| C13-07 | Supervisor liveness must require meaningful progress (strictly increasing), matching the worker client | close-out probe 22 |
| P12-02 | Direct ingestion transport design (no main-thread normalisation/clone of full datasets) | 134–203 ms main-thread clone at 5M cells (local Chromium, 090631d) |
| P12-20 | Map the versioned configuration onto registry metadata | tracker |
| — | Parser threat model (formula injection, zip bombs, oversized shared strings, external links, macros in `.xlsm`) before any real parser is introduced | not yet written |

## Before real imports are activated (activation gate)

| ID | Requirement |
|---|---|
| G-01 | Live non-administrator denial and lifecycle matrix (owner Option B defers this only until activation) |
| C13-03 | Activation path must require `scope:'full'` diagnostics; `validationReady()` accepts `demo` today |
| C13-04 | Distinct error code for watchdog timeouts (currently `ABORTED`, same as user cancel) |
| P12-02 | Direct ingestion implemented and benchmarked; worker/process peak memory measured |
| P12-03 | Monotonic clock for the 120 s suspension grace (`session.mjs` uses `Date.now()`) |
| P12-04 | Transient status/exception classification (owner policy decision) |
| P12-07 | Registration orchestration and reconciliation |
| P12-10 / P12-11 | Abort during authorization wait; visible state after revocation |
| P12-13 / P12-14 | Configure-step length at 320 px; forced-colors selection, 24 px targets, error association |
| P12-15 | Draft retention on temporary suspension (owner decision) |
| P12-19 | Full-data validation profile |
| — | Manual assistive-technology review (screen reader, keyboard-only, zoom, forced colors) |
| — | Real file lifecycle (fingerprint, re-read, revocation of file handles) and owner activation approval |

## Tracked infrastructure items (no release gate)

| ID | Item |
|---|---|
| C13-08 | Full suite can be OOM-killed at concurrency 2 in 8 GB environments |
| C13-09 | Pre-existing order-dependent dead-link test (`tests/steel-phase-workflow.test.js:351`) |
| P12-09 | Cooperative yield overhead (track in benchmarks) |
| P12-21 | Duplicated regex and minor lifecycle cleanup |
