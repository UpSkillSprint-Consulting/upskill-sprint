# Phase 1.4 execution register

Branch `feature/pyplot-phase-1-4`, based on `f3d1122890fcba3334d577252bfd565c053786f8`. Lifecycle: NOT STARTED → IN PROGRESS → IMPLEMENTED → TESTED → AUDITED → VERIFIED → CLOSED.

| ID | Source | Requirement / acceptance | Priority | Dependency / architecture | Files / tests planned | Status / commit / evidence | Blocker / disposition |
|---|---|---|---|---|---|---|---|
| EX-01 | Roadmap, Phase 1 explorer | Display a bounded virtual grid with row and column navigation | High | Authorized versioned worker reads | explorer worker/UI and browser test | TESTED locally in both engines | Hosted CI pending |
| EX-02 | Roadmap, Phase 1 explorer | Filter, sort and search a pinned dataset without mutation | High | Worker query and isolated view state | explorer query tests and browser | TESTED native and local browser | Hosted CI pending |
| EX-03 | Roadmap, Phase 1 explorer | Edit a cell explicitly with intact source data and lineage | High | Existing registry ceilings, sparse versioned edit | registry, worker and browser | TESTED by native fixtures and actual workers | Hosted CI pending |
| EX-04 | Roadmap, Phase 1 explorer | Override declared types without coercion | High | Metadata revision and version checks | worker and browser | TESTED locally in both engines | Hosted CI pending |
| EX-05 | Roadmap, Phase 1 explorer | Expose basic dataset/column profiles | Medium | Worker, existing cell classification | profile reference tests | TESTED for counts, boundary values and responsiveness | Hosted CI pending |
| EX-06 | Roadmap, privacy/performance; Phase 1.4 mandate | Preserve authorization, cancellation, bounds and responsiveness | Critical | Phase 1.3 gates, existing session | worker, lifecycle, policy and benchmark | AUDITED, local benchmarks pass | Linux process-tree PSS and CI pending |
| EX-07 | Roadmap, Phase 1 test; Phase 1.4 mandate | Accessible, responsive, error-recoverable integrated explorer | High | Existing workspace and design tokens | Chromium/WebKit | AUDITED, local keyboard and responsive tests pass | No live screen-reader verification |
| EX-08 | Architecture audit P2-05 | Avoid redundant RPCs for rapid view paging while preserving revocation | High | Authorized worker and bounded view reuse | access integration and browser request count | TESTED for cached paging and revocation | Original TTL target needs owner acceptance of alternative or authorization to change access freshness |
| EX-09 | Phase 1.4 mandate, Parts E–H | Complete test/audit records and exact-revision CI against current main | High | EX-01–08 | tests, CI and reports | AUDITED initial implementation and remediations locally | Exact-candidate hosted CI pending |

Next executable task: run hosted CI on the dedicated PR, check the latest main SHA, inspect regression and browser artifacts, and record the final evidence against the tested commit in the PR. If a finding or test fails, remediate and rerun. Production file imports are disabled.
