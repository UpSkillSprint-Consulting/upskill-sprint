# Phase 1.5 execution register

Branch `feature/pyplot-phase-1-5`, base `f7ed5a1ee5e4d4348727ac230550cbaba98e8e13`. PRs #440, #441 and #442 are integrated. Scope combines the Phase 1 roadmap, the two audit findings, and the owner-directed packages in the execution brief. Lifecycle is NOT STARTED → IN PROGRESS → IMPLEMENTED → TESTED → AUDITED → VERIFIED → CLOSED.

| Requirement | Package and source | Acceptance and dependency | Implementation and verification | Disposition |
| --- | --- | --- | --- | --- |
| TV-01 | 1.5.1, roadmap and brief §§7–9 | Deterministic pinned inference, bounded sampling, exact-count distinction | validation-values/service, native vectors and browser qualification | Implemented, hosted confirmation in PR |
| TV-02 | 1.5.2, brief §§10–13 | Five reconciled states, reason codes and bounded pinned inspection | validation-values/service, native invariants and browser navigation | Implemented, hosted confirmation in PR |
| TV-03 | 1.5.3, P3-01 and brief §§14–16 | Exact type/level preview and revision, original observations and prior versions retained | dataset, worker, validation view, native category and browser revision evidence | Implemented, hosted confirmation in PR |
| TV-04 | 1.5.4, brief §§17–19 | Explicit indicators, versioned defaults and precedence, provenance when available | validation-policy and typing, native and browser policy evidence | Implemented, hosted confirmation in PR |
| TV-05 | 1.5.5, P3-12 and brief §§20–25 | Correct bounds, inclusivity and provenance, historical lifecycle and no substitution | validation-values, ingestion, explorer, numeric access, native and browser evidence | Implemented, hosted confirmation in PR |
| TV-06 | 1.5.6, brief §§26–30 | Strict numbers and calendars, explicit locale and Boolean policy | validation-values and shared temporal/ingestion helpers, native and .NET references | Implemented, hosted confirmation in PR |
| TV-07 | 1.5.7, brief §§31–36 | Accessible explorer summary, policy and type revision, inspection, cancel and recovery | explorer/validation views and browser smoke. Live screen reader evidence unavailable | Implemented, hosted confirmation in PR |
| TV-08 | 1.5.8, brief §§37–43 | Worker, registry and wizard integration without changes to import gate or authorization freshness | workspace operations, worker entry, registry, wizard, import end-to-end and session regression | Implemented, hosted confirmation in PR |
| TV-09 | 1.5.9, brief §§44–53 | Synthetic, independent reference, property, browser and five-shape performance checks | test and benchmark scripts, [test strategy](PHASE_1_5_TEST_STRATEGY.md) | Exact candidate results in PR evidence |
| TV-10 | 1.5.10, roadmap and brief §§54–66 | 17 reviews, findings disposition, current-main comparison, exact-head CI and draft | [audits](audits/phase-1.5/), [findings](PHASE_1_5_TRACEABILITY_AND_FINDINGS.md), [final report](PHASE_1_5_FINAL_ACCEPTANCE_REPORT.md) | Exact candidate results in PR evidence |

The implementation and remediation commits are recorded by Git in the dedicated PR. Exact candidate SHA, completed workflow runs, comparison results and requirement closure are recorded in the stable PR acceptance evidence to avoid moving the tested revision. Run the documented tests and benchmark, reconcile specialist findings, inspect and checksum hosted comparison evidence, then update that PR record. Independent human approval and production activation are separate.
