# Final Independent Merge-Readiness Audit — UpSkillSprint PyPlot, PR #437

| Item | Value |
|---|---|
| Audit date | 2026-12-04, 21:45–22:45 CST (America/Regina) |
| Repository / branch | `UpSkillSprint-Consulting/upskill-sprint` · `feature/pyplot-dataset-core` |
| **Audited commit** | **`8b5a1fabb27117d30e43ec1e07354e1c3e4558a0`** (2026-12-04 21:21 CST, "test(pyplot): add full-suite baseline versus candidate regression comparison") |
| Previously audited commit | `1bf96f4c63f2cd934ecc4a6caac90f9fb10d6157` (original independent audit) |
| Change since previous audit | 22 commits, 46 files, +2,686 / −132 lines; PyPlot runtime grew from ≈29.6 KB to ≈49.5 KB across 12 files |
| Baseline (`main`) | `4e0513b00481af2b14117deceb84e4895823c37a` — branch is 0 commits behind `main` |
| PR state | Open, **draft**, unmerged, base `main` |
| Auditor | Independent AI audit (Claude). Not a human sign-off and not a release authorization. |

---

## 0. Scope, method and limitations

**Method.** Source inspection of every changed file; re-execution of all native suites; re-execution of my original 19 probes; a new 35-test adversarial probe suite; real-browser tests in local Chrome; a local full-repository baseline-versus-candidate comparison; inspection of every GitHub Actions run attached to the audited head; and, at the owner's request, a live administrator check on the Netlify preview after the owner signed in personally.

| Capability | Status |
|---|---|
| Source, tests, docs at `8b5a1fa` | Inspected (clone + fetch) |
| Native test execution | Node v22.23.5, Linux x64, 2 vCPU |
| Local real-browser tests | **Chrome for Testing 158 only** (headless, via `playwright-core` + system Chrome). WebKit not available locally; WebKit evidence comes from CI. |
| GitHub Actions results | Read from public GitHub pages in the owner's Chrome (API access denied to this session). Artifacts not downloadable. |
| Live administrator test | **Performed** on `deploy-preview-437` after the **owner signed in himself**. I did not see, type or handle credentials. |
| Live non-administrator roles (registered / premium / special access) | **Not performed** — no test accounts. Simulated in unit and browser tests only. |
| Assistive technology (NVDA/JAWS/VoiceOver) | **Not performed.** |
| Live security headers | Read with `fetch()` from the signed-in preview tab. |
| Code changes, merges, deploys | None. The branch was not modified. |

Probe-name convention used below: **RESOLVED** = original defect no longer reproduces; **VERIFY** = acceptance behaviour confirmed; **OPEN** = original finding still reproduces as expected for a deferred item; **DEFECT** = new defect reproduced; **OBSERVATION / BY DESIGN** = documented behaviour worth recording.

---

## 1. Audited commit SHA

`8b5a1fabb27117d30e43ec1e07354e1c3e4558a0`. All local results, CI results and live preview checks below refer to this commit. The Netlify preview was confirmed to serve post-remediation code (`/pyplot/core/temporal.mjs`, which does not exist at `1bf96f4`, is served).

---

## 2. Executed tests and actual results

### 2.1 Local execution

| # | Command / suite | Result | Notes |
|---|---|---|---|
| L1 | `npm run test:pyplot` | **64 / 64 pass**, 5.0 s | 12 PyPlot test files, incl. a real Node `worker_threads` worker running the shared browser worker entry. |
| L2 | `node --test tests/site-nav.test.js tests/exam-practice-section.test.js` | **22 / 22 pass** | The three PyPlot-caused site-nav failures from the original audit are fixed. |
| L3 | Repo browser smoke `scripts/pyplot-browser-smoke.mjs` (Chromium leg only, system Chrome 158) | **Pass** | Real module Worker, keyed retry, typed projection, role revocation, account isolation, logout, keyboard activation and focus retention (simulated role provider). |
| L4 | New real-Chrome binding probe (`binding-browser.mjs`) — real landing markup + `access-view` + `bindWorkspace` + `WorkspaceSession` + module Worker | Ran; **2 defects reproduced** | Keyboard activation ✅, focus retained across re-check ✅, result retained ✅; **N-03** and **N-04** reproduced (section 5). |
| L5 | Original audit probes (`probes.test.mjs`, 19) re-run on new head | 10 still hold, **9 no longer reproduce** | The 9 that flipped are exactly the defects claimed fixed (F-STAT-01, F-STAT-03, F-DATA-01/02/03, F-LIFE-01/02/04) plus F-DATA-04 (changed because defaults now error, not because type overrides are validated). |
| L6 | New final probes (`final-probes.test.mjs`, 35) | **35 / 35 executed and assert observed behaviour** | Incl. 2,000-case randomized parity test between legacy and typed selection; 2 new defects (N-03, N-04). |
| L7 | Full-repository baseline (`main` 4e0513b) vs candidate (`8b5a1fa`), `node --test tests/*.test.js`, failing-test identity comparison | **No added failures.** Baseline `main`: 3,719 tests, 3,543 pass, 176 fail. Candidate: 3,783 tests, 3,611 pass, 172 fail. **Added: 0.** Resolved: 4 (the three PyPlot-caused site-nav tests and one known-flaky link test). Every remaining candidate failure also fails on `main` (test-bank files missing `test-bank-question-registry.js`, steel-phase, etc.). Each tree ~18 min at concurrency 2. | Run locally because the CI comparison job is broken (N-01). |
| L8 | Reporter used by the CI comparison workflow | **SyntaxError** — `missing ) after argument list` at `scripts/pyplot-test-event-reporter.mjs:7`; `node --test` exits 7 with empty output | Root cause of CI failure N-01. |
| L9 | `npm run build:site` | **exit 0**, 31 s; `public-site/pyplot/core/` contains all 10 modules; generated `sitemap.xml` has no `/pyplot` entry | |
| L10 | `npm run benchmark:pyplot` | Runs; 4 sizes measured, 500 k × 50 and 1 M × 50 skipped by the cell budget. Timings inflated by a concurrent full-suite run; not used for conclusions | Script unchanged since `1bf96f4`. |

### 2.2 GitHub Actions at `8b5a1fa` (pull_request event)

| Workflow (run ID) | Job(s) | Result | Relevance |
|---|---|---|---|
| PyPlot core validation (47472766492) | validate (site-nav + `test:pyplot` + benchmark) | ✅ success | Native PyPlot and navigation regression |
| PyPlot browser smoke (47472766435) | browser-smoke (Chromium + WebKit) | ✅ success | Browser smoke, keyboard and focus retention |
| **PyPlot full regression comparison (47472766544)** | compare | ❌ **failure** after 6 s — baseline step: `SyntaxError: Unexpected end of JSON input` (empty NDJSON because the reporter failed to load) | **No baseline-versus-candidate evidence was produced** (N-01) |
| **Exam practice learner audit (47472766546)** | Exam practice (chromium), Exam practice (webkit) | ❌ **failure** on both engines (chromium job: 14 min 18 s, in "Audit learner journeys, layout, and contrast"). Log: `signed-out/unit-converter-320-light … FAIL` with the nav list including `PyPlot` | **PyPlot-attributable** — `scripts/exam-practice-browser.py:190` still expects six tabs (N-02) |
| Stateless test bank (47472766619) | Node 22 full suite | ✅ | Unrelated subset |
| DMAIC encyclopedia (47472766557) | browser-validation | ✅ | |
| Material checker (47472766552) | test | ✅ | |
| Excel Formula Sprint (47472766550) | validate | ✅ | |
| Material Specification Lookup (47472766523) | validate | ✅ | |
| Spread Lab (47472766519) | browser-validation, production-build | ✅ ✅ | Includes a production build |
| Individual tool access (47472766486) | permissions, Tools (chromium), Tools (webkit) | ✅ ✅ ✅ | |
| Signal or Noise (47472766450) | browser-validation, production-build | ✅ ✅ | |
| Exam access foundation (47472766449) | validate | ✅ | |
| Smart lesson search (47472766426) | validate | ✅ | |
| Netlify | Pages changed | ✅ completed; preview serves new code | |

Requested CI evidence vs. reality:

| Requested evidence | Status |
|---|---|
| Native PyPlot regression tests | ✅ CI + local (64/64) |
| Navigation regression tests | ✅ `site-nav.test.js` in CI and locally — ❌ but the Python learner audit still fails on the same nav change (N-02) |
| Chromium and WebKit browser smoke | ✅ CI; Chromium leg reproduced locally |
| Browser keyboard and focus-retention tests | ✅ CI; ✅ local Chrome; ✅ **live preview** (section 2.3) |
| Full repository baseline-versus-candidate comparison | ❌ CI job broken (N-01). Independently performed locally — see L7 |
| Netlify deployment | ✅ preview built and serving `8b5a1fa` code |

### 2.3 Live preview checks (`deploy-preview-437--upskillsprint.netlify.app`)

| Check | Identity | Result |
|---|---|---|
| Anonymous visit to `/pyplot/` | none | Redirected to `/sign-in?next=%2Fpyplot%2F` within the 10-second observation window. No console errors. |
| Administrator entry | owner-signed-in administrator | Workspace section visible; access status hidden. |
| "Check workspace connection" (mouse) | administrator | `Workspace connected. 0 datasets registered.` |
| Keyboard: focus button, press Enter | administrator | Same success message; focus stays on the button. |
| Window `focus` re-check with button focused | administrator | Focus retained ✅; result text retained ✅; workspace stays visible ✅ (P2-06 fixed live). |
| Window `focus` immediately followed by activation | administrator | **`Workspace check failed (REVALIDATING). Try again or reload.`** — N-03 reproduced against real Supabase RPC. A second activation ~0.5 s later succeeds. |
| Back/forward navigation (`/pyplot/` → `/about` → Back) | administrator | Page reloaded (navigation type `reload`), re-verified, fresh workspace, prior result cleared ✅ |
| Console errors during the whole session | administrator | None |
| `X-Robots-Tag` on `/pyplot/core/session.mjs` | — | `noindex, nofollow, noindex` (the trailing `noindex` is Netlify's preview header) ✅ |
| `Content-Security-Policy`, `X-Frame-Options` on `/pyplot/*` | — | Absent (P2-08, accepted deferral to 1.3) |
| `/sitemap.xml` lists `/pyplot` | — | No ✅ |
| Non-admin roles (registered, premium, special access) | — | **Not tested live** (no accounts) |
| Session expiry, live role revocation, account switch, logout | — | **Not tested live** (would require changing the owner's account state); covered by unit, Node-worker and browser tests with a simulated role provider |

---

## 3. Disposition of every original finding

Legend: ✅ **Resolved** (verified by test) · 🟢 **Resolved for Phase 1.1 scope**, residual deferred by plan · 📐 **Design accepted**, implementation deferred · ⏳ **Open — accepted deferral** (target unchanged, not merge-blocking) · ❌ **Not resolved**.

| ID | Sev | Finding (short) | Disposition | Evidence at `8b5a1fa` |
|---|---|---|---|---|
| P1-01 | P1 | Permissive analysis defaults | ✅ | Defaults `listwise` / `error` / `error` in `selectAnalysisData` (dataset.mjs L326–332) and `projectNumeric` (data-access.mjs L45–46); `projectNumeric` forbids `preserve` and non-numeric types; original demo now throws `INVALID_ANALYSIS_VALUE`. Randomized parity (2,000 cases) between legacy and typed paths: identical errors, counts, exclusions, row order and values; every projected value finite. Residual: legacy `analysis` command still honours an **explicit** `preserve` (documented compatibility surface). |
| P1-02 | P1 | Re-check invalidates same-admin work; phantom/duplicate registration | ✅ | `WorkspaceSession` separates verification generations from workspace epochs (session.mjs L4–5, L84–96). Probes: focus during register → resolves once, one dataset; role loss and logout during a request still reject and revoke. Keyed registration replay returns the original dataset without constructing data or generating IDs. Real Chrome + live preview confirm. New residual N-03 (activation right after focus). |
| P1-03 | P1 | Row storage is the public contract | 🟢 | `createDataAccess` / `createDataAccessFromStore` with `metadata`, `range` (column-major), `projectNumeric` (`Float64Array` + `Int32Array` source indices, transferred), `provenance`; worker exposes these commands; row vs column-store parity test. Production store still row-oriented; legacy `preview`/`analysis` remain (documented "do not use"). Storage migration deferred to 1.12 as recommended. |
| P1-04 | P1 | No temporal contract | ✅ | Canonical integer encodings + per-type domains (temporal.mjs L72–81); `classifyCell` validates temporal types; temporal metadata (encoding, IANA time zone, precision, source format) validated; strict ISO parsers and Excel 1900/1904 conversion with serial 60 rejected. 30+ boundary cases verified, incl. DST offsets, leap day, `1900-02-29`, non-ASCII digits, line terminators. Residual: plausibility (e.g., `20260101` as a date) is a parser concern. |
| P2-01 | P2 | 50 k-row analysis ceiling | 📐 | Worker-side computation design in API.md. Ceiling still reproduces (`OUTPUT_LIMIT` at 50,001 × 2). Target 1.10. |
| P2-02 | P2 | No row provenance; dangling lineage; duplicate labelled import | ✅ (duplicate scope) | `operation:'duplicate'`; identity provenance with pinned parent version, row/column parent IDs, paging; parent deletion blocked (`DEPENDENT_DATASETS`) for chains A→B→C; direct derived registrations reported `unmapped`. Multi-parent relations deferred (1.8). |
| P2-03 | P2 | No order / row-state / subgroup / stage contract | 📐 | `TEMPORAL_AND_ROW_CONTRACTS.md` — ingestion sequence, explicit ordering modes, exclusion overlay with reason/author/time/scope, explicit stage/subgroup, adjacency rules per method. Source indices already returned. Implementation 1.9–1.10. |
| P2-03b | P2 | Metadata bypasses budgets | ✅ | 4,096-unit per-field cap, ≤10,000 levels, structural `metadataUnits` per dataset (1 M) and workspace (4 M) including version history, released on delete. Original 5 M-char probe now rejected with nothing held. Residual: structural units, not bytes (P2-04). |
| P2-04 | P2 | Limits not byte-based | ⏳ | Unchanged. Target 1.12. |
| P2-05 | P2 | One role RPC per operation | ⏳ | Still 1 RPC per operation (probe). Target 1.4. |
| P2-06 | P2 | Re-check hides UI, steals focus, noisy live region | ✅ | `access-view.mjs` updates only on state change; same-user checks no longer publish `checking`. CI browser test, local Chrome and **live preview** confirm focus and result retention. Residual a11y item N-08 for denied users. AT testing outstanding. |
| P2-07 | P2 | Not using server-gated tool delivery | ⏳ | Unchanged; accepted until server APIs or public release. |
| P2-08 | P2 | No CSP / frame / referrer / nosniff | ⏳ (partial) | Only `X-Robots-Tag` added (live). CSP etc. still absent. Target 1.3. |
| P2-09 | P2 | Main-thread clone of whole input | ⏳ | Unchanged. Target 1.3. |
| P2-10 | P2 | Best-case benchmark | ⏳ | `benchmark-pyplot-core.mjs` unchanged; my evidence scripts preserved under `audits/phase-1.1/`. Target 1.12. |
| P2-11 | P2 | No real Worker/browser tests; weak assertions | 🟢 | Node `worker_threads` test of the shared entry with buffer-detachment check; Chromium + WebKit smoke in CI; malformed-input test now asserts specific codes; lifecycle tests added. Gap: browser smoke drives `WorkspaceSession` directly, not `bindWorkspace` + window events — which is why N-03 was not caught (N-07). |
| P2-12 | P2 | PyPlot nav broke site tests; full suite not in CI | ❌ | `site-nav.test.js` and `exam-practice-section.test.js` fixed. But **(a)** the Python learner audit still expects six tabs and fails on both engines (N-02), and **(b)** the new full-suite comparison job cannot run (N-01). Local comparison result: locally 0 added failures and 4 resolved (L7) — but no CI evidence. |
| P2-13 | P2 | Hard cancellation discards workspace | ⏳ | Unchanged; documented. Target 1.2 — must land before the wizard exposes long imports. |
| P2-14 | P2 | Worker crash leaves session `ready`, silent empty workspace | ✅ | New `worker-lost` state and `WORKER_LOST` code; crash and timeout both verified; re-check never silently recreates the workspace; account switch starts fresh. |
| P3-01 | P3 | Type overrides / levels unchecked | ⏳ | Unchanged. Target 1.5. |
| P3-02 | P3 | Operation not an enum; duplicate = import | ✅ | `OPERATIONS` enum enforced in `snapshot()`. |
| P3-03 | P3 | Whitespace, single-reason exclusion, precedence | 🟢 | Precedence centralised in `selectionReason` and documented in API.md; multi-reason reporting deferred to 1.10. |
| P3-04 | P3 | Large-integer ID precision | ⏳ | Target 1.3. |
| P3-05 | P3 | Unhashed modules, no cache policy | ⏳ | Target 1.2. |
| P3-06 | P3 | Expired JWT shows "unavailable" | ⏳ | Target 1.2. |
| P3-07 | P3 | `/pyplot/` indexable | ✅ | Meta robots, `X-Robots-Tag` (live), sitemap exclusion (live). |
| P3-08 | P3 | No standard page shell | ⏳ | Live preview now shows the injected site header and footer; page body is still unstyled inline markup. Target 1.2. |
| P3-09 | P3 | PyPlot highlighted in nav for everyone | ✅ (owner decision) | Accepted design: visible navigation, restricted workspace. Cosmetic, not authorization. |
| P3-10 | P3 | Dev-dependency advisories | ⏳ | Unchanged; pre-existing. |
| P3-11 | P3 | Build mutates tracked files | ⏳ | Unchanged — the build still deletes `.tmp/sql-lesson.part*` and rewrites tracked files (re-observed at `8b5a1fa`). |
| P3-12 | P3 | No censored values | ⏳ | Target 1.5. |
| P3-13 | P3 | Dense code, no API docs | 🟢 | `API.md`, `ERRORS.md` added. ERRORS.md incomplete (N-09). Formatting/JSDoc not done. |
| P3-14 | P3 | Stale status documents | ❌ (minor) | Several documents disagree with each other and with CI (N-10). |
| P4-01 | P4 | Site scripts share PyPlot realm | ⏳ | Target 1.11. |
| P4-02 | P4 | No weights/frequency/pairwise | ⏳ | Target 1.10. |
| P4-03 | P4 | Generic failure message | ✅ | Error code now shown (`Workspace check failed (CODE)`). |

**Tally (36 findings):** ✅ 11 · 🟢 4 · 📐 2 · ⏳ 17 accepted deferrals · ❌ 2 (P2-12 merge-blocking; P3-14 minor).

---

## 4. Individual persona reports (repeat audit)

Each persona re-reviewed the changed files against its original scope. "Tests" refer to section 2 unless noted.

### Persona 1 — Principal Software Architect
- **Scope / files:** `dataset.mjs`, `data-access.mjs`, `worker-service.mjs`, `worker-entry.mjs`, `session.mjs`, `API.md`, `TEMPORAL_AND_ROW_CONTRACTS.md`, `ROADMAP.md`.
- **Tests:** row-vs-column store parity (repo test, re-run); detached-copy probe; provenance chain probe.
- **Evidence:** a versioned read boundary now exists (`DATA_ACCESS_VERSION = 1`) and new consumers can be written without touching row objects. Worker owns all versions; only newly allocated buffers are transferred (verified detached in the Node worker test). Contracts for temporal, ordering, row state and lineage are written down before the wizard, which was the central recommendation.
- **Findings:** legacy `preview` / `analysis` / registry snapshots remain reachable; they must not acquire new consumers. Compute-in-worker remains design only (accepted, 1.10).
- **Severity:** no new P1; P3 (legacy surface).
- **Recommendation:** at the start of 1.2, mark legacy commands with a deprecation error behind a flag or remove them once the explorer uses `range`.
- **Blockers:** none architectural.
- **Disposition:** **Pass.** Architecture is now suitable to build Phase 1.2 on.

### Persona 2 — Senior Frontend Engineer
- **Scope / files:** `access.js`, `access-view.mjs`, `workspace-binding.mjs`, `session.mjs`, `worker-client.mjs`, `dataset.worker.mjs`, `worker-entry.mjs`, `index.html`.
- **Tests:** L3, L4, live preview checks.
- **Evidence:** module Worker works in Chrome 158 (local), Chromium and WebKit (CI), and on the live preview. bfcache restore reloads and re-verifies (live). Same-user re-checks no longer touch the DOM. One request in flight; overlapping calls get `WORKER_BUSY` (documented).
- **Findings:** **N-03** — `bindWorkspace.request` throws `REVALIDATING` instead of awaiting an in-progress same-user check, so the first action after returning to the window fails (reproduced live). P2-09 main-thread clone unchanged (1.3).
- **Severity:** P2 (N-03).
- **Blockers:** none for merge; N-03 before the wizard.
- **Disposition:** **Conditional pass.**

### Persona 3 — Backend and Database Engineer
- **Scope / files:** `supabase/access-levels.sql` (unchanged), `auth.js` (unchanged), session verification path.
- **Tests:** live administrator RPC via the preview (succeeded); non-admin roles not tested live.
- **Evidence:** no server changes, no new endpoints, no persistence. `current_access_level()` still security-invoker under RLS.
- **Findings:** **N-04** — any single RPC failure or 8 s timeout during a routine same-user re-check is treated as revocation and destroys the worker and all datasets (pre-existing behaviour, newly identified). Acceptable while the workspace holds no user data; not acceptable once imports exist.
- **Severity:** P2 (N-04), target before 1.2 exposes registration.
- **Blockers:** live non-admin matrix is an owner-defined gate (section 7).
- **Disposition:** **Conditional pass.**

### Persona 4 — Senior Data Engineer
- **Scope / files:** `dataset.mjs` (budgets, provenance, retry ledger), `worker-service.mjs`, `API.md`.
- **Tests:** budget probes (5 M-char fields, 2,000 × 4,096-char column names, history budget), provenance chain and paging, keyed-retry probes.
- **Evidence:** metadata is bounded and charged, history included, released on delete; duplicate provenance maps every row and column to a pinned parent; keyed retries construct nothing and generate no IDs; conflicts detected for changed cell, signed zero, type, level order, source and name.
- **Findings (minor):** ragged-row retry reports `ROW_WIDTH` rather than `REGISTRATION_CONFLICT`; replay after a revision returns the version-1 summary (documented); a key can never be reused after its dataset is deleted within the session; 1,024-key ledger without eviction (documented). Row IDs are not charged to any budget (generated, structural — acceptable).
- **Severity:** P4.
- **Disposition:** **Pass.**

### Persona 5 — Senior Data Scientist
- **Scope / files:** `dataset.mjs` classification and selection, `data-access.mjs`, `temporal.mjs`.
- **Tests:** P1-01 probe, 2,000-case parity, temporal table, numeric-projection type guard.
- **Evidence:** no implicit casts; numeric projection only for `number`/`integer`, never `preserve`; temporal columns refused by numeric projection; `-0` preserved; buffers are copies.
- **Findings:** date domain accepts implausible integers such as `20260101` (parser must not pass raw `yyyymmdd`) — P4 note for 1.3. Type overrides still unchecked (P3-01, 1.5).
- **Disposition:** **Pass.**

### Persona 6 — Applied Statistician
- **Scope:** selection correctness, pairing, accounting, reproducibility.
- **Tests (known results):** X/Y `[[1,2],[null,4],[3,null],[0,0],[5,6]]` listwise → X `[1,0,5]`, Y `[2,0,6]`, source indices `[0,3,4]`, missing IDs rows 2–3 ✅. Mixed `[1,null,'12','']` → `INVALID_ANALYSIS_VALUE` by default; with explicit exclusion → X `[1]`, counts 4/1/3 ✅. Randomized parity across 2,000 datasets with both policy settings and reversed column order ✅. `original = included + excluded` in every case ✅.
- **Findings:** single-reason attribution remains (documented, 1.10); `OUTPUT_LIMIT` applied before exclusions (documented).
- **Disposition:** **Pass.** Selection is statistically consistent across both paths.

### Persona 7 — Quality Engineering and Lean Six Sigma Specialist
- **Scope:** SPC, capability and MSA readiness.
- **Evidence:** the ordering/row-state contract addresses every gap raised originally: immutable ingestion sequence, explicit ordering modes, exclusions with reason/author/time/scope that never delete data, explicit stage/subgroup assignments, per-method adjacency rules for moving ranges and rare-event charts, and an I-MR worked example. Temporal encodings support G/T charts and time-ordered data. Spec-limit metadata (LSL/USL/target) and censoring remain future (P3-12).
- **Disposition:** **Pass for contracts; implementation deferred as planned.**

### Persona 8 — Senior UI/UX Designer
- **Scope:** landing page, navigation, messages.
- **Tests:** live preview screenshots (anonymous and administrator).
- **Evidence:** the site header and footer now render around the page on the preview; the body remains plain inline-styled markup with a default-styled button. Error messages now include a code. Navigation pill accepted by owner.
- **Findings:** N-03 produces a confusing failure on first activation after returning to the tab; denied users see "Checking administrator access…" flash every minute (N-08).
- **Disposition:** **Conditional pass** (landing page is a placeholder by design).

### Persona 9 — Accessibility Specialist
- **Scope:** keyboard, focus, live regions.
- **Tests:** CI browser keyboard/focus test; local Chrome; **live preview** keyboard activation and focus retention. **No assistive-technology testing.**
- **Evidence:** Enter activates the button; focus remains on the button across re-checks; result persists; no hide/show on same-user checks.
- **Findings:** **N-08** — for a denied user each 60 s/focus re-check publishes `checking` → `denied`, re-announcing two status messages. After a transient verification failure (N-04) the workspace section is hidden while the button may hold focus.
- **Disposition:** **Pass for source-level and browser checks; AT testing remains blocked.**

### Persona 10 — Cybersecurity Engineer
- **Scope:** access lifecycle, message handling, budgets, headers, indexing.
- **Tests:** lifecycle probes (role loss, logout, crash, timeout), prototype-pollution probe, budget probes, live anonymous redirect, live header read.
- **Evidence:** administrator-only behaviour preserved; fail-closed on error, timeout, malformed and non-admin results; workspace revoked on identity change and role loss; buffers transferred are never registry storage; metadata exhaustion closed; indexing directives live.
- **Findings:** no new security defect. Open by plan: CSP/frame headers (1.3), public static assets (before public release), per-operation RPC (1.4). Registration keys are validated (ASCII, 16–128, newline rejected).
- **Disposition:** **Pass for administrator-only development merge. Not assessed for public release.**

### Persona 11 — Data Privacy and Governance Specialist
- **Scope:** retention, isolation, transmission.
- **Evidence:** still no persistence, network calls or telemetry in PyPlot core; registration ledger stores dataset IDs, not inputs, and is discarded with the worker; worker termination on sign-out, identity change, role loss, timeout and pagehide; account isolation verified in browser smoke.
- **Finding:** N-04 is the privacy-safe direction (data discarded) but has usability cost; any grace-period fix must keep blocking all operations while unverified.
- **Disposition:** **Pass.**

### Persona 12 — Performance Engineer
- **Scope:** new accessor costs, retry comparison cost, budgets.
- **Tests:** project benchmark (L10); parity and range probes.
- **Evidence:** typed projection returns contiguous buffers that are transferred (cheap clone shape recommended originally). Replay comparison is O(cells) with no allocation. Storage, limits and benchmark methodology unchanged (P2-04, P2-10 deferred).
- **Disposition:** **Pass for 1.1; performance milestone (1.12) remains required.**

### Persona 13 — Senior QA and Test Automation Engineer
- **Scope:** test suites, CI, evidence integrity.
- **Tests:** all of section 2.
- **Evidence:** native suite grew 34 → 64 with meaningful assertions and error-code predicates; Node worker test; two-engine browser smoke.
- **Findings:** **N-01** — the full-suite comparison workflow cannot run (reporter syntax error; reproduced locally; fails closed, which is correct, but produced no evidence). **N-02** — Python learner audit fails on the PyPlot tab. **N-07** — browser smoke bypasses `bindWorkspace`, so binding-level timing defects are not covered. **N-06** — comparison workflow path filter omits `site-nav.js`, `site-sections.js`, `netlify.toml` and `scripts/exam-practice-browser.py`, the files most likely to cause cross-site regressions.
- **Local evidence:** independent full-suite comparison shows **0 added failures** and 4 resolved (section 2.1 L7).
- **Disposition:** **Fail until N-01 and N-02 are green in CI.**

### Persona 14 — Educational Technology Specialist
- **Scope:** learner-facing value.
- **Evidence:** no learner feature added; contracts include worked examples that can later become teaching fixtures. Sample catalogue still future.
- **Disposition:** **Deferred (no learner-facing scope in 1.1).**

### Persona 15 — DevOps and Deployment Engineer
- **Scope:** workflows, Netlify, preview.
- **Evidence:** Netlify preview built and serving the audited code; indexing headers live; three new PyPlot workflows; browser job pinned to `ubuntu-24.04`.
- **Findings:** N-01, N-02, N-06. The PR still targets `main` (production). Build/cache/CSP items deferred by plan.
- **Disposition:** **Fail until N-01 and N-02 are green.**

### Persona 16 — Software Maintainability Reviewer
- **Scope:** docs, error codes, readability.
- **Evidence:** `API.md`, `ERRORS.md`, `TEMPORAL_AND_ROW_CONTRACTS.md`, remediation tracker and closeout review make the project continuable without prior conversations.
- **Findings:** **N-09** — `ERRORS.md` omits `INVALID_CELL`, `INVALID_ROLE`, `INVALID_SOURCE`, `INVALID_TEXT`, `INVALID_MESSAGE` and lists `WORKER_CLOSED` twice. **N-10** — status statements disagree (e.g., `DATASET_CORE.md` "56 native tests passed at 4a188b3" vs 64 now; closeout says fresh CI still required). Code remains dense (P3-13).
- **Disposition:** **Conditional pass.**

### Persona 17 — End-User Workflow Specialist
- **Scope:** import → prepare → analyse → report readiness.
- **Evidence:** the data contracts a wizard needs (temporal encodings, keyed registration, provenance, safe projection, error codes) now exist.
- **Findings:** for real users, N-03 (first click fails after returning to the tab) and N-04 (a network blip deletes imported data) plus P2-13 (cancellation discards the workspace) would be the three most damaging experiences in 1.2.
- **Disposition:** **Conditional — fix N-03, N-04 and P2-13 inside 1.2 before users import data.**

---

## 5. New defect register (introduced or newly identified since `1bf96f4`)

| ID | Sev | Merge-blocking? | Persona | File / location | Description | Reproduction | Evidence | Recommended fix | Regression test |
|---|---|---|---|---|---|---|---|---|---|
| **N-01** | P1 (evidence integrity) | **Yes** | 13, 15 | `scripts/pyplot-test-event-reporter.mjs` L7 | Unbalanced `}` makes the custom reporter a syntax error. The comparison workflow therefore produces empty NDJSON and fails; no baseline-versus-candidate evidence exists in CI. Introduced in `8b5a1fa`. | `node --test --test-reporter=./scripts/pyplot-test-event-reporter.mjs tests/site-nav.test.js` → exit 7, `SyntaxError: missing ) after argument list`. | CI run 47472766544 (log: `SyntaxError: Unexpected end of JSON input`); local reproduction. | Remove the stray `}` (`…success:d.success})+'\n'`); add `node --check scripts/pyplot-*.mjs` to `pyplot-core.yml`. | Comparison job green with `added: []`. |
| **N-02** | P2 | **Yes** | 13, 15, 8 | `scripts/exam-practice-browser.py` L190 | Learner audit expects six primary tabs; the PyPlot tab makes seven. PyPlot-attributable (the remediation tracker itself classified the identical expectation in `tests/exam-practice-section.test.js` as a PyPlot regression). | Run *Exam practice learner audit* on this PR. | CI run 47472766546 failed on chromium and webkit; log lists `PyPlot` in the nav array for `signed-out/unit-converter-320-light`. | Add `'PyPlot'` between `'Engineering Tools'` and `'Services'`; search all browser audit scripts for six-tab lists. | Both jobs green. |
| **N-03** | P2 | No — fix before 1.2 exposes mutations | 2, 8, 17 | `pyplot/core/workspace-binding.mjs` L40 | `request()` throws `REVALIDATING` whenever a same-user check is in progress instead of waiting for it. A window `focus` event starts a check, so the first activation after returning to the tab fails. | Real Chrome: `dispatchEvent(new Event('focus'))` then activate the button. | Probe N-03; local Chrome probe; **live preview** with real Supabase RPC: `Workspace check failed (REVALIDATING)`. | For the same identity, `await checking` (bounded by the 8 s verification timeout) and proceed; only reject when identity changed or the check ends in a non-ready state. | Focus then immediate request → succeeds; focus then role loss → rejects. |
| **N-04** | P2 (pre-existing, newly identified) | No — decide before 1.2 | 3, 11, 17 | `pyplot/core/session.mjs` L59–66 | A single RPC error or timeout during a routine same-user re-check revokes the workspace and terminates the worker, discarding every dataset, although the user's role never changed. | Register data; make one verification fail; re-check again successfully → `list` returns 0. | Probe N-04; local Chrome probe (`datasetsBefore 1`, `datasetsAfterRecovery 0`). | Distinguish "verified not administrator" (revoke) from "could not verify" (suspend: block all operations, retry with backoff for a bounded grace period, then revoke). Administrator-only access is preserved because nothing runs while unverified. | Blip within grace → data retained, operations blocked during blip; denied → revoked. |
| N-05 | P3 | No | 10 | `pyplot/core/worker-service.mjs` L47–53; `dataset.mjs` L313–343 | Legacy `analysis` still honours explicit `preserve`, returning strings in numeric columns. Documented as compatibility-only. | Probe "ACCEPTED LIMITATION". | — | Remove or gate legacy commands before the first 1.2 consumer. | Legacy command returns `UNKNOWN_OPERATION` or rejects `preserve`. |
| N-06 | P3 | No | 13, 15 | `.github/workflows/pyplot-regression-baseline.yml` `paths` | Comparison does not trigger for `site-nav.js`, `site-sections.js`, `netlify.toml` or `scripts/*.py`, which are where PyPlot actually broke the site. | Inspect workflow. | Source. | Add those paths (or run on every PyPlot PR). | — |
| N-07 | P3 | No | 13 | `scripts/pyplot-browser-smoke.mjs` | Browser smoke drives `WorkspaceSession` directly; `bindWorkspace` and window/visibility events are never exercised in a browser, so N-03 passed CI. | Inspect script. | Source; N-03 found only by a binding-level probe. | Add a binding-level browser scenario (focus → activate; visibilitychange). | — |
| N-08 | P3 | No | 9 | `pyplot/core/session.mjs` L36–37 | For a denied user, every re-check republishes `checking` then `denied`, re-announcing two status messages each minute and on every focus. | Session with `registered` role, call `update` three times → `checking > denied > checking > denied > checking > denied`. | Node probe. | Keep `denied` displayed while re-verifying the same identity. | State stream for repeated same-user denied checks is `checking > denied`. |
| N-09 | P3 | No | 16 | `docs/upskillsprint-plotly/ERRORS.md` | Missing `INVALID_CELL`, `INVALID_ROLE`, `INVALID_SOURCE`, `INVALID_TEXT`, `INVALID_MESSAGE`; `WORKER_CLOSED` listed twice. | Compare emitted codes with the doc. | Script comparison of `fail(...)`/`code:` literals. | Generate the table from source or add a test asserting coverage. | Test: every emitted code is documented. |
| N-10 | P3 | No | 16 | `DATASET_CORE.md`, `AUDIT_REMEDIATION.md`, `CLOSEOUT_REVIEW.md` | Status statements disagree with each other and with the audited head (e.g., "56 native tests at 4a188b3"; tracker says navigation CI "pending" while CI shows a nav-caused failure). | Read docs. | Source. | Single status table in `AUDIT_REMEDIATION.md` updated to `8b5a1fa` results; others link to it. | — |
| N-11 | P4 | No | 4 | `worker-service.mjs` L14–21; `dataset.mjs` L160–163 | Ragged-row retry reports `ROW_WIDTH` instead of `REGISTRATION_CONFLICT`; replay after revision returns the version-1 summary. | Probes "OBSERVATION". | — | Document, or map to `REGISTRATION_CONFLICT`. | — |
| N-12 | P4 | No | 5 | `temporal.mjs` L72–75 | Canonical date domain accepts implausible values such as `20260101`. | `classifyCell(20260101,'date')` → `valid`. | Probe. | Parser plausibility warnings in 1.3. | — |

No new P0 defects. No new security defect. No defect in statistical selection, temporal validation, metadata budgets, provenance or keyed registration.

### Verification of the specific objectives

| Objective | Result |
|---|---|
| 5. Registration retries no longer construct an additional dataset | ✅ **Verified.** Keyed replay returns the original summary; ID factory call count unchanged; `list` = 1; usage cells unchanged; also verified through session + async worker after a focus re-check, and in Chromium/WebKit CI and local Chrome. Unkeyed retries still duplicate by design (wizard must supply keys). |
| 6a. Structural metadata budgets | ✅ Verified (section 3, P2-03b). |
| 6b. Temporal validation | ✅ Verified (P1-04). |
| 6c. Statistical selection consistency | ✅ Verified (2,000-case parity, known-result fixtures). |
| 6d. Dataset provenance | ✅ Verified for duplicate scope (P2-02). |
| 6e. Authorization lifecycle | ✅ Verified for role loss, logout, account switch, crash, timeout, bfcache (tests + live admin). **N-03 and N-04 open.** Live non-admin matrix not performed. |
| 7. New defects introduced during remediation | N-01 (introduced in `8b5a1fa`), N-02 (left unfixed from the nav change), N-03 (introduced by the new `REVALIDATING` path), N-05–N-12 minor. N-04 is pre-existing. |

---

## 6. Score comparison (original → revised)

Same methodology as the original audit: evidence-weighted, 90+ production-grade with independent evidence; N/A where evidence is insufficient.

| Category | Original (`1bf96f4`) | Revised (`8b5a1fa`) | Δ | Basis for change |
|---|---:|---:|---:|---|
| Architecture | 62 | **78** | +16 | Versioned read boundary, typed transfer, written contracts. Row store and legacy surfaces remain. |
| Scalability | 45 | **52** | +7 | Typed projection and metadata bounds; 50 k ceiling and row storage unchanged. |
| Maintainability | 58 | **68** | +10 | API/errors/contracts docs; dense code; doc drift (N-09, N-10). |
| Security | 72 | **78** | +6 | Metadata exhaustion closed, indexing fixed, lifecycle hardened; CSP still absent; live non-admin untested. |
| Privacy | 78 | **80** | +2 | Ledger stores IDs only; unchanged otherwise. |
| Statistical correctness | 58 | **82** | +24 | Fail-closed defaults, temporal validation, 2,000-case parity. |
| Data integrity | 60 | **80** | +20 | Keyed replay, provenance, deletion guards, worker-lost state. N-04 data loss remains. |
| Performance | 45 | **50** | +5 | Typed buffers; storage and benchmark unchanged. |
| Test coverage | 52 | **72** | +20 | 64 native, Node worker, two-engine browser smoke; comparison job broken; binding not browser-tested. |
| Accessibility | N/A (≈50) | **N/A (source + browser ≈ 68)** | — | Focus retention verified live; no AT testing. |
| User experience | 45 | **52** | +7 | Codes in messages, stable UI; N-03; placeholder page. |
| Documentation | 68 | **74** | +6 | Much more complete; drift and gaps. |
| Deployment reliability | 58 | **60** | +2 | Preview good; two red checks attributable to PyPlot. |
| Roadmap compatibility | 52 | **76** | +24 | Contracts for 1.2–1.10 now defined. |
| **Overall readiness** | **56** | **72** | **+16** | Ready subject to section 7 conditions. |

---

## 7. Explicit remaining merge blockers

These must be cleared before merge approval of PR #437:

1. **N-01** — fix the reporter syntax error and obtain a **green PyPlot full regression comparison** at the final head, showing **no added failures** relative to `main`. (My local comparison already shows 0 added failures at `8b5a1fa`, so this is expected to pass once the job can run; the project's own gate requires the CI artifact.)
2. **N-02** — update `scripts/exam-practice-browser.py` (and any other six-tab expectation) and obtain **green Exam practice learner audit** on Chromium and WebKit.
3. **All other PR checks green at the final head** (currently all others are green at `8b5a1fa`).
4. **Owner-defined gate:** live role matrix for registered, premium and special-access non-administrator accounts on the final preview (the owner's own closeout lists it). Administrator happy path, keyboard and focus retention were verified live in this audit.
5. **Owner's explicit merge approval** (the PR is a draft and targets `main`, which publishes to production; the page remains administrator-gated).

Not merge-blocking (fix during Phase 1.2, before the wizard exposes imports to users): **N-03**, **N-04**, **P2-13**, N-05, N-07, N-08. Documentation fixes N-09/N-10 can ride with the blocker fixes.

Accepted limitations (no action for merge): legacy compatibility commands (documented), structural not byte budgets, row-oriented production store, 50 k-row numeric output ceiling, public static assets, no CSP yet, per-operation RPC, unkeyed registrations not idempotent — each with a roadmap target in section 3.

---

## 8. Final recommendation

### PR #437: **CONDITIONAL GO**

The 1.1a/1.1b remediation is substantive and verified: every original P1 is resolved or resolved-for-scope, the statistical, temporal, provenance, budget and lifecycle objectives pass independent executable checks, and the administrator path works live. The remaining blockers are **CI and evidence defects, not design defects**: one syntax error that prevents the required regression comparison from running, and one stale six-tab expectation that turns a cross-site browser audit red. Merge approval becomes **GO** when blockers 1–5 in section 7 are satisfied at the final head. Until then the decision is **not** GO.

### Phase 1.2 — Universal Data Import Wizard: **CONDITIONAL GO**

Phase 1.2 may begin **after PR #437 is merged under the conditions above**. Its first work items must be N-03 (await same-user checks), N-04 (suspend, don't destroy, on transient verification failure) and P2-13 (per-task cancellation), and every wizard registration must supply a stable registration key and reconcile unknown outcomes, as `API.md` requires. Parsers, CSP, byte budgets and compute-in-worker remain on their planned later milestones.

### Public release: **Not authorized and not assessed.**

---

## Appendix A — Evidence files delivered with this report

- `final-probes.test.mjs` — 35 probes (set `PYPLOT_ROOT` to a checkout).
- `binding-browser.mjs` — real-Chrome binding probe (requires `playwright-core` and a Chrome binary).
- `fullsuite-comparison.json` — local baseline vs candidate failing-test identities.
