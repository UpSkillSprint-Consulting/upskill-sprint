# Phase 1.1 validation record

Date: 2026-12-04. Scope: core at commit 9b867abf0d201476bd2086c1634f7248de66f8f1 and administrator landing gate on main. Status: partial validation; not release-ready.

## Executed checks

Fetched actual GitHub source and test file; executed all 16 test callbacks in an isolated V8 runtime using the source with export keywords removed and a small assertion/AbortController substitute. All 16 passed. This is supplemental execution evidence, not a run of Node's native test runner. Direct Git clone failed due to DNS resolution; GitHub reported no workflow runs or combined statuses for the tested commit. Full npm test and build remain unverified.

Ran synthetic registration and two-column listwise projection in the same isolated runtime with deterministic sequential IDs rather than production UUIDs. One run per size; Date.now millisecond timing; input construction excluded from timing; heap/RSS unavailable. Not browser capacity or latency guarantees.

| Rows | Columns | Registration ms | Projection ms | Included | Excluded |
|---:|---:|---:|---:|---:|---:|
| 1000 | 10 | 3 | 1 | 979 | 21 |
| 10000 | 20 | 26 | 10 | 9793 | 207 |
| 50000 | 30 | 164 | 48 | 48969 | 1031 |
| 100000 | 50 | 469 | 91 | 97939 | 2061 |

All four conserved row counts. Larger targets not run. Production UUID costs, memory, worker responsiveness and repeated trials remain unmeasured. Default limits: 500k rows, 2k columns, 5m cells per dataset; these are provisional and not aggregate workspace or string-byte limits.

Executed actual main pyplot/access.js with mocked DOM, role RPC and timers. Eight of eight scenarios behaved as expected: anonymous redirected to sign-in; public, registered, premium and special denied; administrator allowed; RPC error and timeout denied. Not live Supabase, browser, or direct asset authorization testing. Navigation PR #436 is closed and administrator-only code and roadmap policy are present on main.

## Seventeen persona desk reviews

These are separate scoped code/contract reviews, not independent human signoffs or completed platform audits.

| Persona | Finding and disposition |
|---|---|
| Software architect | Rendering-independent registry and adapter boundary appropriate; future APIs must use versioned contracts. |
| Frontend engineer | Synchronous 5m-cell registration can block UI; worker integration required before uploads. |
| Backend/database engineer | No persistence or server APIs; authorization/RLS and account isolation deferred, not passed. |
| Data engineer | Stable row/column IDs and atomic imports tested; file byte budgets and parser contracts pending. |
| Data scientist | Numeric strings deliberately not cast; explicit blank and invalid policies added; tools must select strict policies. |
| Applied statistician | Listwise alignment and counts tested; no statistical estimator implemented, independent estimator validation deferred. |
| Quality engineer | Row ordering preserved; subgroup and time-sequence policies pending. |
| UI/UX designer | No workspace interface in this PR; future preview and actionable errors required. |
| Accessibility specialist | No core UI; keyboard, screen-reader and focus testing deferred to workspace. |
| Cybersecurity specialist | Stale imports rejected after clear; static assets public, client gate not true server authorization; live access tests pending. |
| Privacy/governance specialist | No network or persistence in core; workspace must wire clearing to role/identity changes; retained references cannot be forcibly erased. |
| Performance engineer | Four timing samples recorded; limits added before allocation; aggregate memory/string budget, browser and stress tests pending. |
| QA engineer | 16/16 supplemental tests passed; native runner, regression and end-to-end tests outstanding. |
| Educational technology specialist | No teaching UI or sample library yet; diverse examples and clear policy explanations deferred. |
| Deployment engineer | No CI status; clone DNS failure; build and deploy preview not verified. |
| Maintainability reviewer | Pure module and stable error codes useful; document policy precedence and future schema migrations. |
| End-user workflow reviewer | Data lifecycle tested at API level; actual import/undo/workspace flow not yet implemented. |

## Release blockers

Native Node tests, full repository regression/build, measured memory/production UUID benchmarks, browser and live auth integration, workspace identity lifecycle, aggregate byte budget, worker design, and independent review. No change to administrator-only policy. Do not merge or claim Phase 1.1 fully validated based on this record alone.

Blank exclusions are attributed after missing and invalid exclusions, once per row. Error policies are evaluated before exclusions. Defaults preserve values; numeric analytical consumers must explicitly choose policies. The core currently classifies temporal values without validating temporal semantics; parsers and downstream validation must address this. Derived source links can outlive a deleted parent; durable lineage/deletion rules require a later design decision.
