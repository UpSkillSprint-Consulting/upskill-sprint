# Independent audit remediation tracker

Source: [Independent audit](INDEPENDENT_ARCHITECTURE_AUDIT.md), audited SHA `1bf96f4`. All findings remain open until corrective tests and evidence are recorded. Original probes characterize old behavior; do not treat them as passing regression gates after correction.

Owner policy: retain attractive visible navigation, administrator-only workspace; no public release or merge without explicit approval. Both 1.1a and 1.1b must finish before merge consideration. Existing unrelated repository failures are tracked separately; do not mask them.

| ID | Severity | Finding | Target (audit) | Status |
|---|---|---|---|---|
| P1-01 | P1 | Missing, blank and invalid policies default to `preserve`, returning `null`, `''` and strings in numeric columns. | B | Automated regression passed; safe defaults and numeric projection |
| P1-02 | P1 | Any re-verification (focus, visibility, 60 s timer, another request) bumps `revision` and makes the in-flight request fail with `STALE_SESSION` for the **same** administrator, although the worker committed the operation. Overlapping requests both fail (`STALE_SESSION`, `WORKER_BUSY`); simultaneous ones report `ACCESS_DENIED` to an administrator. | M | Lifecycle and keyed-registration regressions passed; import wizard must supply stable keys |
| P1-03 | P1 | Row-object storage (`rows[i].{id,values}`) is the public contract for snapshots, preview pages and projections. | B | Read adapter parity and transferable buffers verified in Node; legacy/write store migration deferred |
| P1-04 | P1 | No canonical temporal representation; `date/time/datetime/duration` accept any scalar (booleans, `'2026-02-30'`, `-1e300`) as valid; no time-zone, epoch or precision metadata. | B | Temporal regression passed; full import parsing deferred |
| P2-01 | P2 | Analysis output limited to 100,000 cells: two-column projection refused above 50,000 rows. | 1.10 (design in B) | Worker-side computation design documented in API.md; implementation deferred 1.10 |
| P2-02 | P2 | Derived datasets regenerate all row and column IDs without provenance; parent deletion leaves dangling lineage; duplicates labelled `operation:'import'`. | 1.8 (design in B) | Duplicate provenance and parent protection retained; Phase 1.6 surfaces lineage and protects linked replacement relationships. General multi-parent transformations remain in 1.8. |
| P2-03 | P2 | No explicit observation-order key, subgroup/stage semantics, or documented-exclusion (row-state) layer. | 1.9–1.10 (design in B) | Ordering and row-state contract documented; implementation deferred |
| P2-03b | P2 | Dataset name, column names, units, levels and source strings are unbounded and not counted in text budgets. | 1.3 | Metadata budgets and history regression passed; actual byte/peak accounting deferred |
| P2-04 | P2 | Limits count cells and UTF-16 units, not bytes; text budget rejects 100 k × 50 short text; numeric workspace of 10 M cells implies ≈ 270–500 MB heap with current storage. | 1.12 | Open |
| P2-05 | P2 | One Supabase RPC per worker operation; adds latency per operation and gives no security benefit (client-side). | 1.4 | Open |
| P2-06 | P2 | Each re-check hides the workspace section, clears its result and rewrites the status live region; focused button is hidden. | M | DOM regression passed (CI 47469435492); real assistive technology pending |
| P2-07 | P2 | PyPlot does not use the existing server-enforced tool delivery (`tool-content` + `can_access_tool`); all assets public. | Before public release / before server APIs | Open |
| P2-08 | P2 | No CSP, frame, referrer or nosniff headers for `/pyplot/*`. | 1.3 | Open |
| P2-09 | P2 | Registration posts the whole input from the main thread; 5 M cells cost 147–898 ms of main-thread clone time even when the worker then rejects it. | 1.3 | Open |
| P2-10 | P2 | Benchmark uses small integers only, a single run, and measures heap delta including the input. | 1.12 | Open |
| P2-11 | P2 | No real Worker or browser tests; malformed-input test does not assert error codes; revalidation-during-request untested. | M (code predicates, F-LIFE tests) / 1.2 (browser) | 60 native tests passed including Node worker and keyed retries; browser harness committed; environment correction pending verification |
| P2-12 | P2 | PyPlot navigation (PR #436, on `main`) breaks 3 site-nav tests; no CI workflow runs `npm test`, so it went unnoticed. | M (PyPlot-caused 3), L (rest) | 11 site-nav tests passed; exam-practice-section seven-tab mismatch corrected; CI pending; unrelated baseline remains |
| P2-13 | P2 | Timeout or hard cancel terminates the worker and discards the entire workspace; no per-task cancellation. | 1.2 | Open |
| P2-14 | P2 | After a worker crash or timeout the session stays `ready`; the next request reports `ACCESS_DENIED`; the next re-check silently creates an empty workspace. | B | Automated regression passed |
| P3-01 | P3 | Type overrides and levels are not checked against data; no warnings. | 1.5 | Implemented with exact preview and revision evidence; final verification in Phase 1.5 PR |
| P3-02 | P3 | `operation` is not an enum; duplicates labelled `import`. | B | Operation enum and duplicate regression passed |
| P3-03 | P3 | Whitespace-only text semantics; single-reason exclusion attribution; error-before-exclusion precedence undocumented in UI-facing conventions. | 1.10 | Open |
| P3-04 | P3 | No guard against integers beyond 2^53 being parsed as numbers (IDs, heat numbers). | 1.3 | Open |
| P3-05 | P3 | Unhashed module URLs without cache policy; mixed-version module graphs possible after deploy. | 1.2 | Open |
| P3-06 | P3 | Expired JWT shows "Account verification is unavailable" instead of prompting sign-in. | 1.2 | Open |
| P3-07 | P3 | `/pyplot/` in sitemap, no `noindex`. | M | Source and indexing regression passed; live header and staged sitemap verification pending |
| P3-08 | P3 | No site header/footer; inline styles. | 1.2 | Open |
| P3-09 | P3 | PyPlot highlighted in primary navigation for all visitors. | M (owner decision) | Accepted design: visible attractive nav, restricted workspace |
| P3-10 | P3 | 4 high advisories in dev dependencies (pre-existing). | L | Open |
| P3-11 | P3 | Build rewrites and deletes tracked files. | L | Open |
| P3-12 | P3 | No representation for censored values (`<0.01`, below detection limit). | 1.5 | Implemented with stored bound tokens and pinned metadata; final verification in Phase 1.5 PR |
| P3-13 | P3 | Very dense code, no JSDoc or API reference. | B | API and error reference committed; formatting/JSDoc review remains |
| P3-14 | P3 | Stale PR description; status spread over several documents. | M | Roadmap, core docs and PR description updated; final candidate evidence pending |
| P4-01 | P4 | Unrelated site scripts share the PyPlot realm. | 1.11 | Open |
| P4-02 | P4 | No weights, frequency, grouping, pairwise deletion yet (roadmap). | 1.10 | Open |
| P4-03 | P4 | Generic failure message without code. | 1.2 | Open |

M = 1.1a merge-blocking remediation; B = 1.1b contract hardening; L = later repository maintenance. Targets from original audit; 1.1b design decisions required before wizard even where implementation deferred. See original report for reproduction and acceptance tests.

Lifecycle evidence: commit `46d0247`, [CI run 47467966991](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47467966991), 38/38 native tests and seven associated workflows passed; Netlify preview successful. Same-user checks preserve in-flight work; role loss revokes; worker loss is explicit. No full-suite or real-browser regression claim.

CI `47469435492` at `c9d3166`: 11/11 navigation tests and 40/40 PyPlot tests passed; Netlify success. Exam practice learner audit (both browser jobs) and smart lesson search failed the same six-tab expectation in `tests/exam-practice-section.test.js:121`; this is a PyPlot navigation regression, not unrelated. Updated expectation and exercised real nav controller; rerun required.

Verified CI: 47470094884 (44/44), 47470292431 (49/49), 47470545506 (54/54); each 11/11 site-nav tests. Latest verified preview success at 8542dc1. Cross-site workflows not yet all confirmed.

CI 47470847198 at 4a188b3: 56/56 PyPlot and 11/11 site-nav tests passed; Netlify preview success. Previous long-running cross-site workflows cancelled on newer commits; stable candidate needed. Do not claim full repository acceptance. Owner-assisted admin connectivity and independent anonymous redirect are historical evidence only.

CI 47471706020 at 02c459f: 60/60 PyPlot and 11/11 site-nav tests passed. Browser CI 47471705818 failed before tests: Playwright 1.58.2 does not support runner Ubuntu 26.04. Pin browser job to ubuntu-24.04; do not claim browser pass until rerun.
