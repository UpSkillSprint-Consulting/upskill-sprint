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


## Integrated candidate review — 2026-12-04 CST

Supersedes the earlier partial-validation status above. Reviewed implementation at commit `39798d51873538f071a91a2d651914614ad2c099`. This is an administrator-only integration candidate, not a public release or proof of full Phase 1 completion.

### Verified execution evidence

- [PyPlot native CI run 47460241144](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47460241144): 34 tests executed, 34 passed, zero failed. Native Node 22; covers dataset, worker service/client, session and workspace lifecycle bindings. Includes regression for superseded hanging authorization.
- [Prior integration CI run 47460001281](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47460001281): 33/33 passed before the authorization cancellation correction.
- GitHub combined commit status confirms Netlify deploy-preview success for reviewed commit. [Preview](https://deploy-preview-437--upskillsprint.netlify.app/pyplot/).
- Material checker, stateless test bank, Excel Formula Sprint and exam access foundation workflows completed successfully on reviewed commit. Smart lesson search and individual tool access were in progress at last inspection. This is not a complete npm test result.
- Branch comparison: zero commits behind main at time of review.
- Actual authenticated browser testing blocked: connected browser tool reports missing originating browser context. Do not substitute mock authorization tests for live role verification.

### Native benchmark evidence (latest run)

| Rows | Columns | Registration ms | Projection ms | Heap delta MB (decimal) |
|---:|---:|---:|---:|---:|
| 1000 | 10 | 14.59 | 1.16 | 1.63 |
| 10000 | 20 | 44.09 | 7.25 | 8.99 |
| 50000 | 30 | 190.85 | 40.24 | 56.61 |
| 100000 | 50 | 367.93 | 48.20 | 123.80 |

Node process heap deltas are not peak browser memory. Larger 500k x 50 and 1m x 50 cases skipped by five-million-cell benchmark budget. Worker clone costs and browser responsiveness not measured.

### Seventeen scoped persona re-audits

Each row represents a separate AI code/contract review for this milestone. PASS below means the indicated narrow check is supported, not independent human certification or signoff on the entire platform. BLOCKED and DEFERRED are intentionally not passes.

| # | Persona | Evidence / finding | Disposition |
|---:|---|---|---|
| 1 | Software architect | Versioned dataset schema, worker protocol and adapter/rendering separation; worker owns registry | PASS — foundation scope |
| 2 | Frontend engineer | Dedicated worker, bounded preview and one in-flight command; structured clone overhead not measured | BLOCKED — browser performance check |
| 3 | Backend/database engineer | No new server endpoints, persistent stores or schema migrations; existing role RPC used | DEFERRED — server/RLS design when services added; verify live RPC |
| 4 | Data engineer | Atomic registration, row/column identity, lineage and configurable workspace budgets; parser byte and decompression guards absent | PASS — normalized input contract; parser gates Phase 1.3 |
| 5 | Data scientist | Null, blank, invalid and numeric zero distinguished; no silent casting | PASS — scalar policies; inference and profiles deferred |
| 6 | Applied statistician | Version-pinned paired projection, row order and exclusion attribution tested | PASS — projection only; no estimator certification |
| 7 | Quality engineer | Stable row identities and sequence retained; future SPC needs subgroup/order rules | PASS — foundation scope |
| 8 | UI/UX designer | Administrator status, connectivity button, explicit temporary-data notice; no upload wizard yet | BLOCKED — live usability and focus check |
| 9 | Accessibility specialist | Native button and role=status; hidden member section; keyboard/screen-reader contrast and focus not live tested | BLOCKED — browser acceptance |
| 10 | Cybersecurity specialist | Fail-closed role checks, request revalidation, timeout, supersession and revocation tests; static assets public | BLOCKED — real role/account matrix; no public release |
| 11 | Privacy/governance specialist | Volatile isolated registry, worker disposal, no raw-data telemetry or cloud persistence in new code | PASS — source review; live logout/identity verification still gate |
| 12 | Performance engineer | Native benchmarks through five million cells, workspace and response budgets | BLOCKED — browser/clone/peak memory and stress testing |
| 13 | QA engineer | 34/34 native tests, deterministic regression for hanging superseded auth | PASS — automated suite; full browser and repo regression pending |
| 14 | Educational technology specialist | No educational analysis output in this package; diverse examples and clear teaching conventions required in later milestones | DEFERRED — no learner-facing feature |
| 15 | Deployment engineer | Successful Netlify status on reviewed SHA, no new external package dependencies | PASS — preview build only; verify live page and remaining checks |
| 16 | Maintainability reviewer | Documented modules and errors, CI commands, explicit lifecycle; cancellation now settles and clears timers | PASS — foundation scope |
| 17 | End-user workflow reviewer | Minimal connectivity probe, not an import workflow | BLOCKED — administrator acceptance; full import workflow Phase 1.2 |

### Corrections and retesting

- Workspace allocation and cell text budgets, bounded worker output and per-session worker ownership were implemented after first desk review.
- Account changes/logouts terminate the affected worker; revalidation on operation, focus, visibility and 60-second interval. Superseded hanging authorization checks settle promptly and clear local timers. Actual network RPC itself may continue; stale outcomes ignored.
- Latest native 34-test run passed after these changes. No claim of live authenticated acceptance.
- Operational limitation: worker timeout or hard cancellation discards all unsaved datasets; no granular task cancellation yet. Future import implementation must avoid using hard cancellation for ordinary wizard navigation.
- Derived dataset parent links may outlive deleted source; decide durable lineage policy before transformations/persistence. Temporal semantic validation deferred to parsers. Limits are cell and UTF-16 code-unit counts, not total heap or serialized-byte budgets.

### Acceptance checklist before merge approval

- [x] Core Node tests and bounded benchmark on reviewed implementation.
- [x] Successful deploy preview status on reviewed implementation.
- [x] Seventeen scoped persona reviews documented, findings classified.
- [ ] Remaining repository regression workflows and required checks verified.
- [ ] Open actual preview in browser; verify anonymous redirect and all non-admin roles denied; administrator connectivity returns zero datasets for new workspace.
- [ ] Verify logout, account switch, role revocation, timeout/error, back/forward restoration, keyboard and screen-reader status in browser.
- [ ] Verify worker startup, browser memory and response behavior using representative synthetic input; no personal or production data.
- [ ] Confirm owner approval before merging. Keep administrator-only policy.

Status: automated foundation validation passed; browser acceptance blocked by unavailable browser context. PR #437 remains draft and unmerged. Phase 1.2 is next after foundation acceptance; Phase 1 overall remains in progress.

## Owner-assisted browser acceptance — 2026-12-04 CST

Owner reported signing in as administrator and supplied screenshots of the deployed PyPlot landing page. Initial screenshot showed the older landing page without connectivity control; after opening the PR #437 preview and refreshing, the updated page displayed the temporary-data notice and Check workspace connection button. Final screenshot after clicking shows the exact response: "Workspace connected. 0 datasets registered." This is user-supplied real-browser evidence of successful administrator happy-path initialization and worker registry round trip. The screenshot does not include the address bar or console; exact deployed commit, browser console health, unauthorized role matrix, revocation, accessibility and browser stress performance are not independently verified. No credentials collected. Primary browser connectivity blocker resolved; remaining acceptance checks must retain their outstanding status. Keep administrator-only access and do not merge without owner approval.
