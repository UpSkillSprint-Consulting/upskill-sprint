# Independent Technical and Architectural Audit — UpSkillSprint PyPlot (PR #437)

| Item | Value |
|---|---|
| Audit date | 2026-12-04 (America/Regina) |
| Repository | `UpSkillSprint-Consulting/upskill-sprint` |
| Pull request | #437, draft, open, unmerged, base `main`, head `feature/pyplot-dataset-core` |
| Audited head commit | `1bf96f4c63f2cd934ecc4a6caac90f9fb10d6157` (2026-12-04 19:28 CST, docs only on top of `39798d5`) |
| `main` at audit time | `4e0513b00481af2b14117deceb84e4895823c37a` (merge of PR #436) — branch is 0 commits behind, 36 ahead |
| Scope of change | 18 files, +978 / −62 lines; implementation ≈ 29.6 KB across 8 files in `pyplot/` |
| Auditor | Independent AI audit (Claude), one consolidated execution |
| Report status | Independent assessment. Not a human sign-off, not a release authorization. |

---

## 0. Access and execution limitations (read first)

| Capability | Result |
|---|---|
| Git clone / fetch of the PR branch and `main` | **Available** (anonymous read). All source, tests and docs inspected locally. |
| GitHub write access (audit branch + documentation PR) | **Denied** for this session. No branch was created, no PR opened. This report is delivered as a file ready to commit at `docs/upskillsprint-plotly/INDEPENDENT_ARCHITECTURE_AUDIT.md`. |
| GitHub API (check runs, statuses) | **Denied.** CI status was read from public GitHub web pages instead. |
| Node.js execution | **Available** — Node v22.23.5, Linux x64, **2 vCPU, 7 GB RAM** (slower than a typical developer laptop; absolute timings are conservative). |
| Real browser | **Partially available** — Claude in Chrome, **anonymous only**. No credentials were requested or used. |
| Authenticated role matrix (registered / premium / special / administrator) | **Blocked.** No test accounts available. Not claimed as passed. |
| Assistive technology (screen reader) testing | **Not performed.** Accessibility findings are source inspection only. |
| Live security-header inspection | **Blocked** by the browser tool's output filter after two attempts; assessed from `netlify.toml` source instead. |
| Supabase | Assessed from `supabase/access-levels.sql` source only. Production Supabase was not queried or changed. |

Nothing was merged, deployed, or modified on the development branch. No implementation code was changed.

---

## A. Executive summary

### Overall assessment

PR #437 is a small, carefully written foundation (≈30 KB of code) with disciplined immutability, explicit error codes, fail-closed authorization handling and honest documentation of its limits. Its 34 native tests are real and I reproduced them (34/34 pass). The administrator gate behaves correctly for an anonymous visitor in a real browser.

However, the audit found that **the most expensive-to-change decisions are the ones least tested**: the public shape of the data (row objects exposed directly to consumers), the default analysis policies, the absence of a temporal and observation-order contract, and a session lifecycle that discards legitimate results. None of these is a security breach. Several will become costly once the import wizard (1.2), parsers (1.3) and the data explorer (1.4) start depending on them.

Effort in Phase 1.1 is unbalanced: the **authorization lifecycle is over-engineered** for what it protects (client-side code with no server data behind it), while the **data contracts that dozens of statistical tools will consume are under-engineered**.

### Major strengths

- Immutable, frozen snapshots with stable dataset, row and column IDs; optimistic version checks; atomic registration (verified).
- Paired projection is statistically correct: row order preserved, X/Y alignment preserved, every row accounted for exactly once (`original = included + excluded`, verified at all benchmark sizes).
- Explicit distinction between missing (`null`), blank (`''`), invalid and zero; no silent type casting; leading-zero identifiers preserved.
- Worker-owned registry, bounded preview and output, versioned message protocol, request correlation, timeout.
- Fail-closed role checks: RPC error, timeout, non-string and non-administrator results all deny. Account switch and logout terminate the worker (verified by test and by my independent probes).
- No new runtime dependencies, no network calls, no persistence, no telemetry in the core.

### Major weaknesses

1. **Default analysis policies are permissive** (`preserve` for missing, blank and invalid). A consumer that forgets to set them receives `null`, `''` and `'12'` inside a "number" column; naive JavaScript arithmetic then produces silently wrong statistics (demonstrated: mean 3.25 instead of 1).
2. **Routine re-verification destroys in-flight work for the same administrator.** A focus event, tab switch, the 60-second timer or a second request causes the current request to fail with `STALE_SESSION` even though the worker committed it. A registration reported as failed actually persisted; retrying creates a duplicate (demonstrated).
3. **Row-oriented storage is exposed through every public surface** (`d.rows[i].values`, preview pages, projection results). Measured cost: 27–50 bytes per numeric cell in memory, projection 5–8× slower and structured cloning 9–240× slower than column or typed-array shapes. Hiding storage behind an accessor API now is cheap; doing it after 1.2–1.4 is not.
4. **No temporal contract and no observation-order or row-state contract.** Date/time columns accept any scalar as valid; there is no canonical encoding, time zone, sequence key, subgroup, stage or documented-exclusion layer. SPC, capability, time series and MSA all depend on these.
5. **Test suite verifies mocks, not the browser.** No test runs a real `Worker`; repository-wide `npm test` is not run by any CI workflow, and on `main` it currently fails (176 of 3,753 tests; 3 of the failures are caused by the earlier PyPlot navigation change).

### Critical risks

No P0 (critical) defect was found. The client-side gate protects an unreleased feature, not data: the datasets live only in the user's own browser memory and the code is intentionally public. The highest risks are statistical (P1-01) and architectural lock-in (P1-03, P1-04).

### Recommended next action

1. Make the small lifecycle and accessibility corrections listed under "Mandatory before merging" (≈1–2 days).
2. Insert a short **Phase 1.1b — Contract hardening** milestone before Phase 1.2: storage-independent accessor API, fail-closed analysis defaults, temporal contract, observation-order and row-state design. Phase 1.2 should not start until 1.1b is accepted.

### Decision

- **PR #437: Requires minor corrections** before merge approval (see section K).
- **Phase 1.2: Not ready to proceed** until the 1.1b contract decisions are made.
- Administrator-only policy remains in force. Nothing in this audit authorizes public release.

---

## B. Verified implementation inventory

Legend: ✅ implemented and verified · 🟡 partially implemented · ❌ missing · ⚠️ documented incorrectly or overstated.

| Claimed capability | Status | Evidence |
|---|---|---|
| Universal dataset schema | 🟡 | `dataset.mjs` L3–6, L91–94. Scalar cells only; temporal values have no representation (L194 comment). `schemaVersion` exists but no migration function. |
| Immutable dataset snapshots | ✅ | `Object.freeze` on snapshot, columns, rows, values; forged snapshots rejected via `WeakSet` (L34, L109). Test + probe. |
| Stable dataset, row, column identifiers | ✅ / 🟡 | Stable within a dataset's versions. **Not stable across derivation**: `duplicate()` regenerates every row and column ID with no source mapping (probe F-DATA-01). |
| Centralized dataset registry | ✅ | `DatasetRegistry` L130–193. |
| Multiple dataset support | ✅ | Up to 32 datasets per workspace (L28). |
| Dataset versioning | 🟡 | Metadata-only revisions (name, columns). No data revisions. Hard cap of 100 versions with no compaction makes a dataset permanently uneditable (probe F-DATA-05). |
| Dataset lineage | 🟡 | Dataset-level parent pointer only. Parent deletion leaves dangling lineage (probe F-DATA-02, acknowledged in docs). Duplicates are recorded as `operation:'import'`. |
| Dataset dependency management | 🟡 | Analysis-ID set guards deletion (L178–191). Derived datasets are not treated as dependents. |
| Missing, blank, invalid policies | ✅ / ⚠️ | Implemented (L195–241) but **defaults are permissive** (P1-01). Temporal, `unknown`, `mixed` types classify everything as valid. |
| Version-pinned analysis selection | ✅ | `INVALID_VERSION` without a pin (L210). |
| Preservation of paired observations | ✅ | Verified with known small datasets and at 6 sizes × 4 profiles. |
| Workspace resource limits | 🟡 | Cells and cell text counted. Metadata text (dataset/column names, units, levels, filenames) **not counted** (probe F-DATA-03: ~30 M UTF-16 units held while usage reports 0). Text limit checked after full allocation. |
| Dedicated Web Worker | ✅ (source) | `dataset.worker.mjs`. Owner screenshot confirms a real browser round trip. **No automated test instantiates a real Worker.** |
| Worker communication protocol | ✅ | Protocol 1, integer IDs, one in-flight request, bounded replies. |
| Worker timeout and error handling | ✅ / 🟡 | Timeout terminates the whole worker. After a crash the session remains `ready` and later reports `ACCESS_DENIED` (probe F-LIFE-04). |
| Paginated data previews | ✅ | ≤1,000 rows and ≤100,000 cells. |
| Bounded analysis responses | ✅ / ⚠️ | ≤100,000 cells — a two-column projection is **refused above 50,000 rows** (probe F-WORK-01). Docs present this as an interim limit; it is a hard ceiling on the only analysis path. |
| Administrator session controller | ✅ | `session.mjs`. |
| Authentication lifecycle integration | ✅ | `workspace-binding.mjs`, `access.js`; uses `UpskillAuth.onChange`, which fires on session restore and on every Supabase auth event. |
| Periodic authorization revalidation | ✅ / defect | Works, but **invalidates the administrator's own in-flight work** and hides the workspace UI every time (P1-02, P2-06). |
| Logout and account-switch isolation | ✅ | Tests + probes. |
| Stale authorization and worker responses | ✅ | Late results after account switch rejected (test); superseded hung checks settle (test). |
| Dedicated GitHub Actions workflow | ✅ / 🟡 | `pyplot-core.yml` runs `test:pyplot` + benchmark on Node 22. Path filter skips docs-only commits, so the audited head `1bf96f4` has no PyPlot CI run; last run `47460241144` was on `39798d5` (success, 13 s). |
| Native Node.js automated tests | ✅ | 34/34 reproduced locally. |
| Performance benchmark scripts | 🟡 | Runs, but best-case only (small integers, single run, heap delta includes the input) — see section G. |
| Netlify deployment preview | ✅ | Preview loads; anonymous visitor redirected to `/sign-in?next=%2Fpyplot%2F` in real Chrome; static modules served publicly. |

### Documentation discrepancies

| Document | Statement | Reality |
|---|---|---|
| PR #437 description | "CI, full repository build, browser checks, performance and persona audits are not verified." | Stale relative to `PHASE_1_1_VALIDATION.md`. Reviewers reading the PR see the opposite of the validation record. |
| `PHASE_1_1_VALIDATION.md` | "Remaining repository regression workflows" pending | Accurate, but no workflow runs `npm test` at all. The required check named **"Node 22 full suite"** (`full-test-suite.yml`) runs only 6 test-bank test files. |
| `DATASET_CORE.md` | "Stable dataset/row/column IDs … lineage" | Row IDs are not preserved through derivation. |
| `PHASE_1_1_VALIDATION.md` benchmark table | "Heap delta MB" | Delta includes the synthetic input arrays, not the registry alone. |
| `ROADMAP.md` | Phase 1 "automated validation passed" | Accurate for `test:pyplot`. Repository-wide suite fails on `main` and on the branch (pre-existing; see F). |
| `PHASE_1_1_VALIDATION.md` | "Primary browser connectivity blocker resolved" | Owner evidence covers the administrator happy path only; I agree with its own caveats. |

### Boundaries

- **Implemented:** in-memory registry, projection, worker protocol, session controller, administrator landing page with a connectivity button.
- **Proposed / interim:** analysis output limits, hard cancellation, dataset-level lineage.
- **Future (not present):** parsers, import wizard, explorer, transformations, persistence, profiling, any statistics or plotting.

---

## C. Architecture assessment

### C.1 Existing system architecture

```mermaid
flowchart LR
  subgraph Browser main thread
    IDX[pyplot/index.html] --> ACC[access.js]
    SS[site-sections.js] -->|injects| AUTH[auth.js + vendor/supabase.js]
    ACC --> BIND[workspace-binding.mjs]
    BIND --> SES[session.mjs WorkspaceSession]
    SES --> CLI[worker-client.mjs DatasetWorkerClient]
    BIND -. getUser / onChange .-> AUTH
    SES -. verify: rpc current_access_level .-> AUTH
  end
  subgraph Dedicated module worker
    W[dataset.worker.mjs] --> SVC[worker-service.mjs]
    SVC --> REG[dataset.mjs DatasetRegistry]
  end
  CLI <-->|postMessage protocol 1, structured clone| W
  AUTH <-->|HTTPS JWT| SUPA[(Supabase: current_access_level, user_access_grants RLS)]
  NET[Netlify CDN static: /pyplot/** public] --> IDX
```

### C.2 Data flow (current)

```mermaid
flowchart LR
  A[Future adapter output: rows of scalars] -->|structured clone of the whole input, main thread| B[register]
  B --> C[createDataset: validate, assign UUID per row and column, freeze]
  C --> D[(Registry: Map id -> versions array)]
  D --> E[preview: rows slice <= 1000 rows]
  D --> F[selectAnalysisData: rows of id plus values, exclusion lists]
  E -->|clone| G[Main thread UI]
  F -->|clone, refused above 100k cells| G
```

### C.3 Worker communication

```mermaid
sequenceDiagram
  participant UI as access.js
  participant B as bindWorkspace
  participant S as WorkspaceSession
  participant RPC as Supabase RPC
  participant C as WorkerClient
  participant W as Worker
  UI->>B: request(op)
  B->>S: update(user)  [revision++]
  S->>RPC: current_access_level()
  RPC-->>S: 'administrator'
  B->>S: request(op)
  S->>C: request(op)  [one in flight]
  C->>W: {protocol:1,id,op,args}
  Note over B,S: focus / 60 s / another request here => revision++
  W-->>C: {protocol:1,id,ok,value}
  C-->>S: value
  S-->>B: STALE_SESSION if revision changed (result discarded, side effect kept)
```

### C.4 Authentication lifecycle

```mermaid
stateDiagram-v2
  [*] --> checking: onChange(user)
  checking --> ready: data == 'administrator'
  checking --> denied: other role
  checking --> unavailable: error / timeout / malformed
  checking --> signed_out: no user
  ready --> checking: focus, visible, 60 s, every request, token refresh
  ready --> signed_out: logout (worker terminated)
  ready --> checking: account switch (worker terminated first)
  denied --> checking: focus / interval
  signed_out --> [*]: redirect to sign-in
  ready --> closed: pagehide (worker terminated)
  closed --> [*]: pageshow persisted => reload
```

The `ready → checking → ready` loop runs on every request and on every focus event. Each pass hides the workspace section and clears its status text (P2-06).

### C.5 Dataset lifecycle

```mermaid
stateDiagram-v2
  [*] --> v1: register (operation 'import')
  v1 --> v2: revise metadata (expectedVersion)
  v2 --> vN: revise ... (cap: 100 versions, then frozen)
  v1 --> Derived: duplicate (new dataset, new row and column IDs, operation 'import')
  vN --> Deleted: delete(expectedVersion) unless analysis dependencies
  Deleted --> [*]: derived children keep dangling parent pointer
  note right of v1: worker terminated => all datasets lost (no persistence)
```

### C.6 Proposed future architecture (recommended changes only)

```mermaid
flowchart TB
  subgraph Worker [Data worker: owns data AND computation]
    P[Parsers 1.3: streaming, size and decompression guards] --> ST
    ST[Column store: chunked columns<br/>Float64Array + validity bitmap for numeric<br/>dictionary-encoded text<br/>Int64/Float64 epoch for temporal + tz metadata]
    ST --> RS[Row-state layer: order key, exclusions with reason, annotations, stage, subgroup]
    ST --> LIN[Lineage: dataset + row provenance via int row index maps]
    RS --> ADP[Analysis Data Provider: typed numeric views, explicit policies, exclusion report]
    ADP --> ENG[Statistics engine adapters: JS kernels, optional Pyodide via shared buffers]
  end
  subgraph Main [Main thread]
    UI[Wizard / explorer / plots] -->|small commands| API[Accessor API: getColumn, getRange, project, compute]
    API -->|transferable typed arrays, summaries| UI
  end
  API <-->|protocol v2: idempotency keys, per-task cancel, progress| Worker
  AUTHZ[Authorization: cached role with TTL + event-driven revocation] --> API
```

The essential change is not "migrate to Arrow now". It is: **stop exposing row objects as the contract**, so the store can change later without rewriting consumers, and **move computation to where the data lives** instead of cloning rows to the main thread.

---

## D. Individual persona audit reports

Each persona below was reviewed separately against the same evidence base. "Tests performed" refers to the independent probes in Appendix 1 (`probes.test.mjs`, 19 tests, all executed) and the benchmarks in section G unless stated.

### Persona 1 — Principal Software Architect

- **Scope:** module boundaries, dependency direction, extensibility, roadmap fit.
- **Files:** all of `pyplot/core/*`, `pyplot/access.js`, `ROADMAP.md`, `DATASET_CORE.md`.
- **Tests performed:** dependency trace (core imports nothing external; `worker-service` → `dataset`; `session` → `worker-client`); probes F-WORK-01, F-LIFE-01/02; benchmark comparisons.
- **Evidence:** clean layering, no DOM in the core, rendering-independent. But `DatasetRegistry.get()` returns snapshots whose `rows` array is the storage itself; preview and analysis replies are slices of that storage; the minimal-consumer example in `DATASET_CORE.md` instructs consumers to read `result.rows`.
- **Findings:**
  - Storage representation is the public contract (P1-03).
  - Computation is assumed to happen on the main thread after cloning rows out; the worker refuses two-column projections over 50,000 rows (P2-01). The future statistics engine, SPC and Pyodide all want compute next to data.
  - No plugin or adapter registry exists yet beyond `importFromAdapter`; acceptable for 1.1.
  - Authorization lifecycle is more elaborate than the threat warrants (P2-05) while data contracts are thin (P1-04, P2-03).
- **Severity:** P1 (lock-in risk), P2.
- **Recommendations:** introduce a storage-independent accessor API (`getColumn(id, range)`, `getRows(range, columnIds)`, `project(spec) → typed views`), and a worker-side `compute(spec)` path; version the worker protocol to v2 with idempotency keys and per-task cancellation.
- **Remaining blockers:** design decision on the accessor API and compute location.
- **Disposition:** **Conditional — foundation is sound in style, contracts need hardening before 1.2.**

### Persona 2 — Senior Frontend Engineer

- **Scope:** module loading, worker integration, responsiveness, state, navigation lifecycle, cloning, bfcache.
- **Files:** `access.js`, `index.html`, `worker-client.mjs`, `workspace-binding.mjs`, `site-sections.js` (auth script injection), `site-nav.js`.
- **Tests performed:** real Chrome anonymous load; structured-clone timings; probes F-LIFE-01/02/04.
- **Evidence:**
  - Module worker via `new URL('./dataset.worker.mjs', import.meta.url)` — correct for modern browsers; module workers need Safari 15+ / Firefox 114+ (not tested).
  - `crypto.randomUUID` requires a secure context — satisfied on Netlify HTTPS; will fail on plain-HTTP LAN hosts.
  - Registering data means posting the full input from the main thread: cloning 5 M numeric cells cost 147–450 ms of main-thread time in Node; 5 M text cells 858–898 ms — **paid even when the worker then rejects the input for exceeding the text budget**.
  - `pageshow` with `persisted` forces a reload — correct bfcache handling. `pagehide` disposes the worker.
  - Every focus, visibility change and request toggles `member.hidden` and clears output (L10–14).
  - The page has no site header (`<header class="site">` absent), so site navigation is missing on the PyPlot page while present on other pages.
- **Findings:** P1-02, P2-06, P2-01, P3-08 (missing site header), P2-09 (main-thread clone of whole input).
- **Recommendations:** keep the UI rendered during background re-checks (only hide on a state change away from `ready`); move parsing into the worker so only a `File`/`Blob` handle crosses the boundary; use transferable `ArrayBuffer`s for results.
- **Remaining blockers:** real browser responsiveness on mid-range laptop and mobile.
- **Disposition:** **Conditional.**

### Persona 3 — Backend and Database Engineer

- **Scope:** Supabase integration, server-managed authorization, future persistence.
- **Files:** `supabase/access-levels.sql`, `auth.js`, `netlify/functions/tool-content.mjs`, `content/tool-catalog.mjs` (via staging script).
- **Tests performed:** source review of `current_access_level()`; comparison with the site's existing gated delivery path.
- **Evidence:**
  - `current_access_level()` is `security invoker`, `search_path=''`, reads `user_access_grants` under RLS (`auth.uid() = user_id`), `user_id` is the primary key (so the subquery cannot return multiple rows), expired grants fall back to `registered`. Sound.
  - The site already has a **server-enforced** delivery pattern for administrator tools: `tool-content` Netlify function validates the bearer token and calls `can_access_tool` before returning the tool payload. **PyPlot does not use it**; its HTML and modules are staged into `public-site/` and served to anyone.
  - No new tables, RPCs or migrations — appropriate for 1.1.
- **Findings:** P2-07 (PyPlot bypasses the existing server-gated delivery mechanism; acceptable while there is nothing secret, must be decided before any server-side workspace service or persistence).
- **Recommendations:** do not add backend infrastructure for 1.1–1.10; browser-local processing is sufficient. When persistence (1.11) arrives, use per-user RLS tables with `user_id = auth.uid()` policies and explicit opt-in; reuse `can_access_content('tool:/pyplot')` server-side for any endpoint.
- **Remaining blockers:** live RPC verification across roles (no accounts).
- **Disposition:** **Pass for 1.1 scope; deferred for persistence.**

### Persona 4 — Senior Data Engineer

- **Scope:** schema, identifiers, metadata, lineage, ingestion contracts, large data, resource exhaustion.
- **Files:** `dataset.mjs`, `worker-service.mjs`, `DATASET_CORE.md`.
- **Tests performed:** probes F-DATA-01…06, F-EDGE; memory measurements.
- **Evidence:**
  - Row IDs are random UUID strings per row; at 500 k rows this is a large share of memory (UUID generation itself is fast: 500 k in 73 ms).
  - Derived datasets lose row provenance; deletion orphans children; duplicates labelled `import`.
  - Metadata strings are unbounded and uncounted (5 M-character column names, units, levels, filenames accepted with text usage 0).
  - Text budget (16 M UTF-16 units) rejects 100 k × 50 text cells of ~10 characters; real exports with free-text comment columns will hit this quickly.
  - No named-range, table, sheet-selection metadata beyond optional strings in `source`; acceptable for 1.1 but the contract has no place for header-row offset, locale, decimal separator, encoding detection result or "cached formula value used" flags that the roadmap requires.
  - Large integers (e.g., 17-digit heat or serial numbers) will lose precision if a parser converts them to `number`; only `integer` type checks `isSafeInteger`.
- **Findings:** P1-03, P2-02 (row lineage), P2-03 (metadata budget), P2-04 (limits not evidence-based), P3-04 (identifier precision guard), P3-02 (operation label).
- **Recommendations:** integer row indices internally with an optional external key column; `sourceRowIndex` maps for derived datasets; count all strings; derive limits from measured bytes per cell per type; extend `source` with an ingestion-settings record.
- **Remaining blockers:** parser contract (1.3).
- **Disposition:** **Conditional.**

### Persona 5 — Senior Data Scientist

- **Scope:** types, precision, missing/blank/invalid handling, categorical and ordinal data, ML readiness.
- **Files:** `dataset.mjs` L4–5, L195–241.
- **Tests performed:** probes F-STAT-01…05, F-DATA-04, F-EDGE.
- **Evidence:**
  - Defaults `preserve` return mixed types to numeric consumers. Demonstration on X = `[1, null, '12', '']`: naive sum returns the string `'112'`; `Number()`-coerced mean returns 3.25 instead of the valid-data mean 1.
  - Type override to `number` on a text column is accepted without any data check; values remain strings and are returned under default policies.
  - `levels` are not validated against observed values; ordinal order is the array order (good) but no flag distinguishes "levels declared by user" from "inferred".
  - `NaN`, `±Infinity`, `BigInt` and native `Date` are rejected — strict and safe, but parsers must map spreadsheet errors (`#DIV/0!`) to text or null deliberately, and that mapping must be visible.
  - Whitespace-only strings: `invalid` in number columns, `valid` (not blank) in text columns.
- **Findings:** P1-01, P3-01 (type/levels validation), P3-03 (whitespace and multi-reason exclusion conventions).
- **Recommendations:** fail-closed defaults (see P1-01); a `numeric` projection mode returning `Float64Array` plus validity and an exclusion report; record per-row multi-reason exclusion bitmasks; publish a conventions page.
- **Remaining blockers:** none for 1.1 beyond P1-01.
- **Disposition:** **Conditional on P1-01.**

### Persona 6 — Applied Statistician

- **Scope:** correctness of data selection, pairing, deletion, accounting, reproducibility.
- **Files:** `dataset.mjs` L208–241; tests.
- **Tests performed (known expected results):**
  - X/Y with `[[1,2],[null,4],[3,null],[0,0]]`, listwise → `[[1,2],[0,0]]`, counts 4/2/2, row IDs 1 and 4. ✅ (existing test, re-run)
  - Column order reversal on historical version. ✅
  - Null + invalid in the same row → attributed to missing only (probe F-STAT-04). Documented precedence, but the exclusion report cannot say "row also invalid".
  - `blankPolicy:'error'` fires even for rows that listwise deletion would remove (F-STAT-05). Conservative; document it.
  - Row-count invariant held in all 21 benchmark runs that registered.
- **Evidence:** projection is correct and deterministic; order is insertion order; no pairwise deletion, no weights, no frequency expansion, no filters.
- **Findings:** P1-01; P2-03 (observation order and row state); P3-03.
- **Recommendations:** an explicit `orderBy` key (never implicit insertion order once sorting/filters exist); frequency and weight columns validated as finite non-negative numbers; pairwise deletion must report per-pair n; every analysis result must carry `{datasetId, version, policy, n_original, n_used, exclusionsByReason}` so reports are reproducible.
- **Remaining blockers:** independent estimator validation belongs to Phase 6 (none implemented yet).
- **Disposition:** **Pass for projection correctness; conditional on P1-01 for safe defaults.**

### Persona 7 — Quality Engineering and Lean Six Sigma Specialist

- **Scope:** readiness for SPC, capability and MSA.
- **Files:** `dataset.mjs` roles L5; roadmap phases 7–8.
- **Tests performed:** contract walk-through for I-MR, X̄-R/S, P/NP/C/U, G/T, EWMA/CUSUM, normal/non-normal capability, Gage R&R.
- **Evidence and gaps:**

| Need | Present? | Gap |
|---|---|---|
| Time order of observations | Insertion order only | No explicit sequence/timestamp key; sorting in the future explorer could silently reorder SPC input. |
| Rational subgroups | `subgroup` role exists | No subgroup-ID semantics, no constant vs variable subgroup size contract. |
| Attribute data (P, NP, U) | No | Needs paired count + opportunity/sample-size columns with validation (non-negative integers, defects ≤ size for P). |
| G and T charts | No | Need event timestamps or counts between events; requires the temporal contract. |
| Phases / stages (before-after) | No | Needs a row-state "stage" column. |
| Excluding points with assignable cause and recomputing limits | No | Needs a documented-exclusion layer (reason, who, when) separate from data deletion. This is core Minitab-style practice. |
| Specification limits, target | No | Column-level metadata: LSL, USL, target, units, with versioning. |
| MSA | Roles only | Part, operator, replicate identifiers; balanced-design validation. |

- **Findings:** P2-03 (row-state, order, subgroup, stage, exclusion annotations), P1-04 (temporal).
- **Recommendations:** design these contracts in 1.1b; implement in 1.9–1.10.
- **Remaining blockers:** contract design.
- **Disposition:** **Conditional — foundation can support quality tools only after these contracts are added.**

### Persona 8 — Senior UI/UX Designer

- **Scope:** landing page, navigation, hierarchy, consistency, future wizard.
- **Files:** `pyplot/index.html`, `access.js`, `site-nav.js`; live preview.
- **Tests performed:** real Chrome anonymous load (redirect to sign-in); screenshot of header.
- **Evidence:**
  - PyPlot page is plain inline-styled markup (`max-width:850px`) with no site header or footer; inconsistent with the rest of the site.
  - A highlighted "PyPlot" pill appears in the primary navigation of every page for every visitor (seen on the sign-in page), leading non-administrators to a "private development" dead end.
  - During every re-check the content disappears and "Checking administrator access…" replaces it; the success message is wiped after 60 s.
  - Error text "Workspace check failed. Reload and try again." gives no reason.
  - Width choice (850 px) is appropriate — no over-wide components.
- **Findings:** P2-06, P3-08, P3-09.
- **Recommendations:** use the standard page shell; show PyPlot in navigation only to administrators (cosmetic, not security) or label it "Coming soon"; keep content visible during background checks; map error codes to short actionable messages.
- **Remaining blockers:** authenticated live usability review.
- **Disposition:** **Conditional.**

### Persona 9 — Accessibility Specialist (WCAG 2.2 AA)

- **Scope:** keyboard, focus, screen reader, status, contrast, motion.
- **Files:** `index.html`, `access.js`, built `public-site/pyplot/index.html`.
- **Tests performed:** source inspection only. **No assistive-technology testing performed.**
- **Evidence:**
  - Native `<button>`, `role="status"` on two paragraphs, `aria-live="polite"` (redundant with `role=status`, harmless). Skip link is injected at build.
  - Hiding `#pyplot-member` while the button has focus moves focus to `<body>` (WCAG 2.4.3 Focus Order / 2.4.11 Focus Not Obscured risk) — triggered on each click, each window focus and every 60 s.
  - `#pyplot-access-status` text changes to "Checking administrator access…" on each re-check → repeated live-region announcements (WCAG 4.1.3 status messages should be meaningful, not noise).
  - The workspace result is cleared on each re-check, so a screen-reader user may never hear it if a re-check overlaps.
  - Seasonal effects script (snow animation seen in screenshot) is injected on this page; `prefers-reduced-motion` handling was not verified.
- **Findings:** P2-06 (focus loss and announcement noise).
- **Recommendations:** do not toggle `hidden` or rewrite status on `ready → checking → ready`; announce only state changes; add a test that the button keeps focus across a re-check; verify reduced motion for injected effects.
- **Remaining blockers:** NVDA/JAWS/VoiceOver testing; contrast measurement on the live themes.
- **Disposition:** **Blocked (live testing) with one source-level defect.**

### Persona 10 — Cybersecurity Engineer

- **Scope:** access enforcement, lifecycle, races, message validation, XSS, dependencies, DoS, future imports.
- **Files:** all PyPlot files, `auth.js`, `access-levels.sql`, `netlify.toml`, `tool-content.mjs`, `stage-public-site.mjs`, `package.json`.
- **Tests performed:** probes F-LIFE-01…04, F-SEC-01, F-DATA-03, F-WORK-02; anonymous browser load; anonymous fetch of `/pyplot/core/dataset.mjs` (served, 200); `npm audit`.
- **Evidence and assessment:**

| Topic | Result |
|---|---|
| Anonymous access | Redirected to sign-in (real browser). ✅ |
| Non-admin roles | Denied in unit tests (mocked RPC). Live matrix **blocked**. |
| Client vs server boundary | Gate is client-side only. Acceptable because no server data exists and code is intentionally public. Not a security control — the docs say so correctly. |
| Account switch / logout | Worker terminated, stale results rejected. ✅ |
| Hanging / superseded checks | Settle and clear timers. ✅ |
| Revocation latency | Up to 60 s or next focus/request. Acceptable given nothing server-side is protected. |
| Session expiry | Expired JWT → RPC error → "Account verification is unavailable" rather than a sign-in prompt (P3-06). |
| Worker message validation | Protocol and integer ID checked; non-`DataError` exceptions masked as `WORKER_FAILURE` (no stack leakage). ✅ |
| Prototype pollution | `__proto__` keys in limits and patches rejected; snapshots built field-by-field. ✅ |
| XSS | Only `textContent` used. Imported strings are never rendered yet; `'=1+1'` preserved verbatim (formula-injection mitigation must be applied on export). |
| Resource exhaustion | Cell and text limits enforced; metadata strings bypass budgets (P2-03b); main thread pays full clone cost before worker validation. |
| Security headers | No CSP, `X-Frame-Options`, `Referrer-Policy` or `X-Content-Type-Options` for `/pyplot/*` in `netlify.toml` (site-wide pre-existing). Recommended before uploads (P2-08). |
| Indexing | `/pyplot/` is in the generated `sitemap.xml` and has no `noindex` header (P3-07). |
| Dependencies | PR adds none. `npm audit`: 0 production vulnerabilities; 4 high in dev dependencies (vite, dompurify via jsdom, source-map-js, undici) — pre-existing on `main` (P3-10). |
| Logging | No `console` logging of data. ✅ |
| Future ZIP bomb / XLSX | Not present; parser milestone must include compressed-size ratio limits, entry count limits, streaming inflate with byte caps, and never evaluate formulas. |

- **Findings:** no P0/P1 security defect. P2-03b, P2-07, P2-08, P3-06, P3-07, P3-10.
- **Disposition:** **Pass for the current administrator-only, no-server-data scope. Live role matrix blocked. Not approved for public release.**

### Persona 11 — Data Privacy and Governance Specialist

- **Scope:** local processing, retention, deletion, isolation, storage, telemetry.
- **Files:** all PyPlot files; `site-sections.js` injected scripts.
- **Tests performed:** source search for `localStorage`, `indexedDB`, `fetch`, `sendBeacon` in `pyplot/` (none); worker termination paths in tests and probes.
- **Evidence:** data exists only in worker memory; terminated on logout, account switch, revocation, timeout, `pagehide`. No storage, no network, no telemetry in PyPlot code. Main-thread copies of preview/analysis replies are ordinary JS objects that live until garbage-collected; `terminate()` cannot erase them (documented). Third-party site scripts (seasonal effects, ticker) are injected into the page; they currently do not read PyPlot data, but the page shares a JavaScript realm with them.
- **Findings:** P4-01 (consider a stricter page shell for PyPlot once real data is loaded: no unrelated injected scripts, CSP).
- **Recommendations:** before uploads, document data flow in a privacy notice; keep persistence opt-in; never put dataset content in error messages (current messages are generic ✅).
- **Disposition:** **Pass for current scope.**

### Persona 12 — Performance Engineer

- **Scope:** complexity, memory, cloning, limits, storage alternatives.
- **Files:** `dataset.mjs`, `worker-service.mjs`, `scripts/benchmark-pyplot-core.mjs`.
- **Tests performed:** project benchmark (re-run); independent matrix of 6 sizes × 4 profiles × 3 trials under **default production limits**; isolated registry-only memory measurement; columnar comparison; clone-shape comparison. Full results in section G.
- **Evidence (Node, 2 vCPU):** 27–50 B per numeric cell for doubles; 500 k × 10 doubles = 249 MB and 1.2 s to register; two-column projection 712 ms vs 84 ms columnar; cloning 50 k paired rows 63 ms as row objects vs 7 ms as column arrays vs 0.26 ms as typed arrays.
- **Findings:** P1-03 (accessor API to allow storage change), P2-04 (limits), P2-09 (main-thread clone), P2-10 (benchmark is best-case).
- **Recommendation on storage:** do **not** adopt Apache Arrow as a dependency now. Do adopt an internal column store with `Float64Array` + validity bitmap for numeric columns and dictionary encoding for text **behind the accessor API**, after confirming the same ratios in Chrome, Firefox and Safari. Evidence supports this; sophistication alone does not.
- **Remaining blockers:** browser heap and responsiveness measurements; mobile.
- **Disposition:** **Blocked for browser evidence; conditional on P1-03.**

### Persona 13 — Senior QA and Test Automation Engineer

- **Scope:** test quality, coverage, CI.
- **Files:** four `tests/pyplot-*.test.js`, `.github/workflows/pyplot-core.yml`, `full-test-suite.yml`.
- **Tests performed:** `npm run test:pyplot` (34/34 ✅), `npm test` (3,753 tests: 3,577 pass, 176 fail), comparison of failing files on `main` worktree, `npm run build:site` (✅ exit 0, 23 s), probes (19/19 executed).
- **Evidence:**
  - Tests are meaningful and deterministic (injected ID factories and clocks).
  - `assert.throws` without an error-code predicate in the malformed-input test (L45–47): any exception passes, including a `TypeError` from a regression.
  - Lifecycle tests use hand-written worker fakes; none uses a real `Worker`, real structured clone, or a browser. Revalidation-during-request (P1-02) is untested.
  - CI path filter skips docs-only commits — fine — but the head commit has no PyPlot run.
  - No workflow runs `npm test`. The required check "Node 22 full suite" runs six test-bank files.
  - All 176 `npm test` failures reproduce on `main`; none are in PyPlot test files. **Three are caused by PyPlot navigation (PR #436)** in `tests/site-nav.test.js` (tab count, mobile card order, stamped markup). Roughly 160 are in test-bank files; a sample of four of those files fails on `main` with `ENOENT … test-bank-question-registry.js` (missing file, unrelated). One test (`links between the tool and the guide`) is flaky.
  - The build mutates tracked files in the working tree (deletes `.tmp/sql-lesson.part*`, rewrites `lessons.html`, etc.) — non-hermetic, pre-existing.
- **Findings:** P2-11 (test gaps), P2-12 (site-nav regression from PyPlot navigation, repo suite not in CI), P3-11 (non-hermetic build).
- **Missing regression cases:** see section F.
- **Disposition:** **34-test suite: pass. Coverage of implemented functionality: insufficient for browser and lifecycle behaviour.**

### Persona 14 — Educational Technology Specialist

- **Scope:** learning value, transparency, sample data.
- **Files:** docs, landing page.
- **Evidence:** no learner-facing feature exists. `SOURCES` includes `sample`, but no sample library, no conventions page, no explanation of policies in the UI.
- **Recommendations:** plan a sample-dataset catalogue in 1.2 with provenance and licence fields, covering engineering (tensile and Charpy), manufacturing (SPC subgroups), mining (assays with below-detection-limit values — a good stress test of "invalid vs censored"), finance (time series with missing trading days), marketing (A/B counts), healthcare (synthetic, de-identified), supply chain (lead times with non-normal distributions). Each sample should declare roles, order key and expected reference results so it doubles as a statistical test fixture.
- **Findings:** P3-12 (no censored-value representation — below-detection-limit or `<0.01` values are common in mining and lab data and are neither missing nor invalid).
- **Disposition:** **Deferred — no learner-facing feature.**

### Persona 15 — DevOps and Deployment Engineer

- **Scope:** CI, Netlify, preview, production safety.
- **Files:** `netlify.toml`, `scripts/stage-public-site.mjs`, `package.json`, workflows.
- **Tests performed:** `npm ci` (129 packages), `npm run build:site`, inspection of `public-site/pyplot/`, preview load in real browser, public GitHub pages for PR and CI.
- **Evidence:**
  - PR #437 targets **`main`**, which Netlify publishes to production. Merging deploys the PyPlot core modules to `upskillsprint.com` (still administrator-gated client-side; the landing page already exists on `main`).
  - Netlify preview status "ready" on the PR; `.mjs` served correctly (worker round trip confirmed by owner).
  - No cache headers for `/pyplot/*`: after a deploy, browsers may combine a new `access.js` with a cached older `core/*.mjs`. Module URLs are not content-hashed.
  - No security headers for `/pyplot/*`.
  - Rollback: Netlify atomic deploys allow instant rollback; no data migration involved. ✅
- **Findings:** P2-08, P2-12, P3-05 (cache coherence of unhashed modules), P3-11.
- **Recommendations:** add `[[headers]] for="/pyplot/*"` with `Cache-Control: no-cache` (revalidate) and a CSP (`default-src 'self'; worker-src 'self'; connect-src 'self' https://<supabase-host>`; adjust for injected site scripts), `X-Robots-Tag: noindex`; run full `npm test` in CI at least nightly; consider merging into a long-lived `pyplot` integration branch rather than `main` until Phase 1 is accepted.
- **Disposition:** **Conditional.**

### Persona 16 — Software Maintainability Reviewer

- **Scope:** readability, naming, docs, error codes, onboarding.
- **Files:** all PyPlot files and docs; `AGENTS.md`.
- **Evidence:**
  - Code is extremely dense: `dataset.mjs` packs 16 KB into 251 lines, with lines up to ~400 characters, single-letter identifiers and no JSDoc. Correct, but hard to review in diffs and hostile to onboarding.
  - Error codes are stable strings (good); there is no error-code catalogue.
  - `AGENTS.md` points agents to the roadmap. The roadmap and docs are accurate about limits — unusually honest — but status is spread across three documents plus a stale PR description.
  - No schema migration function despite `schemaVersion`.
  - `operation` values (`import`, `metadata`) are not an enumerated contract.
- **Findings:** P3-13 (code density and lack of API docs), P3-14 (single source of truth for status), P3-02.
- **Recommendations:** run a formatter; add JSDoc types for the public API; create `ERRORS.md` and `API.md`; keep milestone status only in `ROADMAP.md` and link from elsewhere.
- **Disposition:** **Conditional — another developer can continue, but with friction.**

### Persona 17 — End-User Workflow Specialist

- **Scope:** import → prepare → select → analyse → visualise → interpret → report.

| User | Current support | Key future risk |
|---|---|---|
| Beginner student | Nothing usable yet | Permissive defaults would let the first chart tools silently include bad values; error messages are generic. |
| Process engineer | — | Wide sensor exports (500+ columns, 100 k+ rows) hit the 100 k-cell analysis ceiling and main-thread clone cost. |
| Quality engineer | — | No subgroup, stage, order or documented-exclusion contract (Persona 7). |
| Data scientist | — | No typed numeric export; Pyodide would need a copy of row objects. |
| Financial analyst | — | No temporal type; missing trading days vs missing values indistinguishable. |
| Researcher | — | Reproducibility needs a recorded recipe and exclusion report with every result. |
| Business analyst | — | Workspace lost on timeout, tab close or revalidation-induced errors; no persistence. |

- **Findings:** P2-13 — destructive hard cancellation (timeout discards the whole workspace) combined with no persistence will make long imports fragile; needs per-task cancellation before 1.2.
- **Disposition:** **Blocked — no workflow exists yet; foundation needs the contract work above.**

---

## E. Consolidated defect register

Target milestone codes: **M** = before merging PR #437 · **B** = before Phase 1.2 (in the proposed 1.1b) · **1.x** = during that milestone · **L** = long term.

| ID | Sev | Persona | File | Location | Description | Evidence | Reproduction | Impact | Recommended fix | Regression test | Target |
|---|---|---|---|---|---|---|---|---|---|---|---|
| P1-01 | P1 | 5, 6 | `pyplot/core/dataset.mjs` | `selectAnalysisData` L221–227 | Missing, blank and invalid policies default to `preserve`, returning `null`, `''` and strings in numeric columns. | Probe F-STAT-01: X=[1,null,'12',''] → included 4, naive sum `'112'`, coerced mean 3.25 vs true 1. | Register two number columns with those values; call `selectAnalysisData` without policies. | Silent statistical corruption in any consumer that omits policies. | Require explicit policies (throw `POLICY_REQUIRED`) or default to `missingPolicy:'listwise'`, `invalidPolicy:'error'`, `blankPolicy:'error'` for typed columns; add a `numeric` projection returning `Float64Array` + validity. | Default call on mixed data throws or returns only finite numbers; property test: every value in a numeric projection is a finite number. | B |
| P1-02 | P1 | 2, 10, 17 | `pyplot/core/session.mjs`; `pyplot/core/workspace-binding.mjs` | `request` L40–46; `onFocus` L20; `request` L37–45 | Any re-verification (focus, visibility, 60 s timer, another request) bumps `revision` and makes the in-flight request fail with `STALE_SESSION` for the **same** administrator, although the worker committed the operation. Overlapping requests both fail (`STALE_SESSION`, `WORKER_BUSY`); simultaneous ones report `ACCESS_DENIED` to an administrator. | Probes F-LIFE-01, F-LIFE-02. | Start `register`; fire `focus` during it; then `list` → dataset present although caller saw failure; retry → 2 datasets. | Phantom and duplicate datasets, consumed budget, unreliable long operations; all future tools affected. | Separate an **authorization epoch** (changes only on identity change or role loss) from routine checks; don't re-verify while a request is in flight; idempotency key per mutating request (client-generated dataset ID or request key, worker dedupes); return a specific `REVALIDATING` code instead of `ACCESS_DENIED`. | Focus during register resolves successfully and creates exactly one dataset; role loss during register still rejects and terminates. | M |
| P1-03 | P1 | 1, 4, 12 | `pyplot/core/dataset.mjs`; `worker-service.mjs` | snapshot L91–94; `preview` L14–20; `analysis` L21–27 | Row-object storage (`rows[i].{id,values}`) is the public contract for snapshots, preview pages and projections. | Section G: 27–50 B/cell; projection 712 ms vs 84 ms columnar; clone 63 ms vs 7 ms vs 0.26 ms. | Run `bench.mjs`, `mem.mjs`. | Every consumer written against row objects blocks later storage changes; memory ceiling ~5× lower than necessary. | Introduce accessor API (`getColumn`, `getRows(range, cols)`, `project(spec)` returning column-major or typed views); keep internal storage private; then evaluate columnar storage in 1.12 with browser measurements. | Contract tests run against two storage implementations (row and columnar) and must produce identical results. | B |
| P1-04 | P1 | 4, 5, 7 | `pyplot/core/dataset.mjs` | `TYPES` L4; `classifyCell` L195–205 | No canonical temporal representation; `date/time/datetime/duration` accept any scalar (booleans, `'2026-02-30'`, `-1e300`) as valid; no time-zone, epoch or precision metadata. | Probe F-STAT-03. | `classifyCell(true,'date')` → `'valid'`. | Import wizard (1.2) date-format settings, SPC, G/T charts and time series have no contract to target; changing later breaks parsers and stored workspaces. | Define: datetime = finite number of milliseconds since Unix epoch (UTC) + column metadata `{timezone, precision, sourceFormat}`; date = days since epoch; duration = milliseconds; time-of-day = ms since midnight; validate in `classifyCell`. | Temporal classification table tests incl. DST transitions, leap day, Excel 1900 leap-year bug, invalid dates. | B |
| P2-01 | P2 | 1, 12 | `worker-service.mjs` | L24–25 | Analysis output limited to 100,000 cells: two-column projection refused above 50,000 rows. | Probe F-WORK-01. | Register 50,001 × 2; request analysis. | No analysis possible on moderately sized data through the only consumer path. | Compute summaries in the worker; stream or transfer typed arrays for plotting; keep a cap only on object-shaped output. | 500 k-row mean/SD computed in worker; plotting projection returns transferable buffers. | 1.10 (design in B) |
| P2-02 | P2 | 4, 6 | `dataset.mjs` | `duplicate` L174–177; `delete` L185–191 | Derived datasets regenerate all row and column IDs without provenance; parent deletion leaves dangling lineage; duplicates labelled `operation:'import'`. | Probes F-DATA-01, F-DATA-02. | Duplicate, compare IDs; delete parent; `get(parentId)` fails. | Cannot trace an excluded or transformed observation back to its source row; lineage graph corrupt. | Store `sourceRowIndex` (Int32Array) per derived dataset; treat derived children as dependents or keep tombstones; `operation:'duplicate'`. | Duplicate → every derived row maps to its source row; delete parent with children → `DEPENDENT_DATASETS` or tombstone retained. | 1.8 (design in B) |
| P2-03 | P2 | 6, 7 | `dataset.mjs` | data model | No explicit observation-order key, subgroup/stage semantics, or documented-exclusion (row-state) layer. | Contract review (Persona 7 table). | — | SPC limits, capability and phase comparisons cannot be computed reproducibly; sorting in the explorer could reorder SPC input. | Row-state layer: `order` key, `excluded` with reason/author/time, `annotations`, `stage`; analysis requests reference it explicitly. | SPC fixture with excluded point and stages reproduces reference limits. | 1.9–1.10 (design in B) |
| P2-03b | P2 | 4, 10 | `dataset.mjs` | `requireText` L11; `columnRecord` L51–67; `sourceRecord` L36–50 | Dataset name, column names, units, levels and source strings are unbounded and not counted in text budgets. | Probe F-DATA-03: ~30 M units accepted with `stringUnits` usage 0 and limit 10. | See probe. | Malicious or malformed file can exhaust worker memory despite limits. | Per-field length caps (e.g., names ≤ 256, levels ≤ 10 k entries) and count all metadata strings. | Oversized metadata rejected with `DATASET_LIMIT`; usage includes metadata. | 1.3 |
| P2-04 | P2 | 4, 12 | `dataset.mjs` | `DEFAULT_LIMITS` L27–28 | Limits count cells and UTF-16 units, not bytes; text budget rejects 100 k × 50 short text; numeric workspace of 10 M cells implies ≈ 270–500 MB heap with current storage. | Section G. | — | Limits are neither protective (memory) nor permissive enough (text) in a defensible way. | Derive limits from measured bytes per cell per type in target browsers; expose a single byte-based budget. | Benchmarks assert estimated vs measured bytes within tolerance. | 1.12 |
| P2-05 | P2 | 1, 10 | `workspace-binding.mjs` | `request` L37–45 | One Supabase RPC per worker operation; adds latency per operation and gives no security benefit (client-side). | Probe F-LIFE-03: 20 operations → 20 RPCs. | — | Virtualized grid paging and interactive plots would issue RPC per scroll or hover; rate-limit risk. | Cache verified role with a short TTL (e.g., 60 s) plus event-driven revocation (auth change, focus after TTL). | 100 preview calls within TTL → ≤ 1 RPC; role loss still terminates. | 1.4 |
| P2-06 | P2 | 8, 9 | `pyplot/access.js` | `show` L10–14 | Each re-check hides the workspace section, clears its result and rewrites the status live region; focused button is hidden. | Source; F-LIFE-03 shows a re-check per request. | Click the button; or wait 60 s; observe `hidden` toggling. | Focus loss (WCAG 2.4.3), repeated announcements (4.1.3), result disappears. | Only update DOM on real state changes; keep content during `checking` when previous state was `ready`. | DOM test: button keeps focus and result persists across a re-check. | M |
| P2-07 | P2 | 3, 10 | `scripts/stage-public-site.mjs`; `netlify.toml` | staging | PyPlot does not use the existing server-enforced tool delivery (`tool-content` + `can_access_tool`); all assets public. | Anonymous fetch of `/pyplot/core/dataset.mjs` → source returned. | — | Acceptable now; inconsistent with roadmap policy "enforce on all protected routes" once anything sensitive exists. | Record an explicit decision; move to server-gated delivery before any proprietary algorithm or server API. | Anonymous request to gated payload → 401. | Before public release / before server APIs |
| P2-08 | P2 | 10, 15 | `netlify.toml` | headers | No CSP, frame, referrer or nosniff headers for `/pyplot/*`. | Source. | — | Weak defence-in-depth when untrusted files are imported. | Add headers block for `/pyplot/*` (see Persona 15). | Header test in CI against `public-site` + preview smoke check. | 1.3 |
| P2-09 | P2 | 2, 12 | `worker-client.mjs` (usage model) | `request` L29 | Registration posts the whole input from the main thread; 5 M cells cost 147–898 ms of main-thread clone time even when the worker then rejects it. | Section G `cloneInputMs`. | — | UI freezes on large imports. | Parse in the worker from `File`/`Blob`; pre-check dimensions before posting. | Main-thread long-task budget < 50 ms during a 5 M-cell import (browser test). | 1.3 |
| P2-10 | P2 | 12, 13 | `scripts/benchmark-pyplot-core.mjs` | L9–11 | Benchmark uses small integers only, a single run, and measures heap delta including the input. | Section G. | — | Published numbers are best case; capacity decisions based on them will be optimistic. | Profiles (double, mixed, text), median of N, registry-only heap, clone costs, browser runner. | Benchmark output schema check. | 1.12 |
| P2-11 | P2 | 13 | `tests/pyplot-*.test.js` | various | No real Worker or browser tests; malformed-input test does not assert error codes; revalidation-during-request untested. | Source; probes found P1-02. | — | Defects in the shipped browser path go undetected. | Add Playwright (already referenced by repo tooling) or Web Test Runner smoke tests against `public-site`; add code predicates. | See section F. | M (code predicates, F-LIFE tests) / 1.2 (browser) |
| P2-12 | P2 | 13, 15 | `site-nav.js`, `tests/site-nav.test.js`; `.github/workflows/full-test-suite.yml` | — | PyPlot navigation (PR #436, on `main`) breaks 3 site-nav tests; no CI workflow runs `npm test`, so it went unnoticed. | `npm test` on branch and `main`. | `node --test tests/site-nav.test.js`. | Regression risk to the existing website goes undetected. | Update site-nav tests/stamped markup (`scripts/sync-site-nav.mjs`); add a scheduled full-suite job; fix or quarantine the ~160 test-bank failures (sampled cause: missing `test-bank-question-registry.js`). | `npm test` green in CI. | M (PyPlot-caused 3), L (rest) |
| P2-13 | P2 | 17, 2 | `worker-client.mjs` | `close` L35–40 | Timeout or hard cancel terminates the worker and discards the entire workspace; no per-task cancellation. | Source; documented. | — | Long imports become fragile; one slow operation loses all datasets. | Cooperative cancellation (chunked work checking an abort flag via `SharedArrayBuffer` or message between chunks); parse in a separate short-lived worker and transfer results into the registry worker. | Cancelling an import leaves existing datasets intact. | 1.2 |
| P2-14 | P2 | 2, 10 | `session.mjs` | `request` L41 | After a worker crash or timeout the session stays `ready`; the next request reports `ACCESS_DENIED`; the next re-check silently creates an empty workspace. | Probe F-LIFE-04. | Close client with `WORKER_FAILURE`; request; update. | Misleading errors; silent data loss. | Publish a `worker-lost` state; surface "Workspace restarted — data discarded"; distinct error code. | State transitions asserted. | B |
| P3-01 | P3 | 5 | `dataset.mjs` | `reviseMetadata` L108–124 | Type overrides and levels are not checked against data; no warnings. | Probe F-DATA-04. | — | User may believe a column is numeric when it is not. | Return a validation summary (valid/invalid counts per column) with each revision. | — | 1.5 |
| P3-02 | P3 | 4, 16 | `dataset.mjs` | L105, L176 | `operation` is not an enum; duplicates labelled `import`. | Probe F-DATA-01. | — | Audit trail inaccuracy. | Enumerate operations. | — | B |
| P3-03 | P3 | 5, 6 | `dataset.mjs` | L195–241 | Whitespace-only text semantics; single-reason exclusion attribution; error-before-exclusion precedence undocumented in UI-facing conventions. | Probes F-STAT-02, 04, 05. | — | Exclusion reports under-report reasons. | Multi-reason bitmask per excluded row; conventions document. | — | 1.10 |
| P3-04 | P3 | 4, 5 | parsers (future) | — | No guard against integers beyond 2^53 being parsed as numbers (IDs, heat numbers). | Contract review. | — | Silent ID corruption. | Parsers keep digit strings > 15 significant digits as text; `identifier` role forces text. | — | 1.3 |
| P3-05 | P3 | 15 | `netlify.toml` | — | Unhashed module URLs without cache policy; mixed-version module graphs possible after deploy. | Source. | — | Hard-to-reproduce runtime errors. | `Cache-Control: no-cache` for `/pyplot/*` or content-hashed filenames. | — | 1.2 |
| P3-06 | P3 | 10 | `session.mjs` | L33 | Expired JWT shows "Account verification is unavailable" instead of prompting sign-in. | Source (`result.error` path). | — | Confusing UX. | Map 401 to `signed-out`. | — | 1.2 |
| P3-07 | P3 | 10, 8 | `scripts/build-sitemap.mjs` output; `netlify.toml` | — | `/pyplot/` in sitemap, no `noindex`. | Built `sitemap.xml`. | — | Indexing of an admin-only page. | Exclude from sitemap; `X-Robots-Tag: noindex`. | — | M |
| P3-08 | P3 | 2, 8 | `pyplot/index.html` | L4 | No site header/footer; inline styles. | Source vs `sign-in.html`. | — | Inconsistent navigation. | Use standard page shell. | — | 1.2 |
| P3-09 | P3 | 8 | `site-nav.js` | L77–82 | PyPlot highlighted in primary navigation for all visitors. | Real browser screenshot. | — | Dead-end for non-admins. | Show to admins only (cosmetic) or label "Coming soon". | — | M (owner decision) |
| P3-10 | P3 | 10 | `package-lock.json` | — | 4 high advisories in dev dependencies (pre-existing). | `npm audit`. | — | Developer tooling exposure only. | `npm audit fix` in a separate PR. | — | L |
| P3-11 | P3 | 13, 15 | `package.json` `build:site` | — | Build rewrites and deletes tracked files. | `git status` after build. | — | Non-reproducible builds, noisy diffs. | Build into `public-site/` only. | — | L |
| P3-12 | P3 | 14, 5 | `dataset.mjs` | cell model | No representation for censored values (`<0.01`, below detection limit). | Contract review. | — | Lab/mining data forced into text or null, losing information. | Optional censoring metadata per cell or companion column. | — | 1.5 |
| P3-13 | P3 | 16 | `pyplot/core/*` | — | Very dense code, no JSDoc or API reference. | Source. | — | Slower reviews and onboarding. | Formatter + JSDoc + `API.md`, `ERRORS.md`. | — | B |
| P3-14 | P3 | 16 | PR description, docs | — | Stale PR description; status spread over several documents. | Section B. | — | Misleads reviewers. | Update PR text; single status source. | — | M |
| P4-01 | P4 | 11 | `pyplot/index.html` | — | Unrelated site scripts share the PyPlot realm. | Built page. | — | Defence in depth. | Minimal shell for the workspace route. | — | 1.11 |
| P4-02 | P4 | 6 | `dataset.mjs` | — | No weights, frequency, grouping, pairwise deletion yet (roadmap). | — | — | — | Implement in 1.9–1.10. | — | 1.10 |
| P4-03 | P4 | 8 | `access.js` | L36–37 | Generic failure message without code. | Source. | — | Slower support. | Show short code. | — | 1.2 |

No P0 findings.

---

## F. Automated testing assessment

### Executed (this audit)

| Command / suite | Result | Notes |
|---|---|---|
| `npm run test:pyplot` | **34 / 34 pass** (0.23 s) | Reproduces the reported result. |
| `npm ci` | 129 packages | — |
| `npm test` (branch) | 3,753 tests: **3,577 pass, 176 fail**, 29 min on 2 vCPU | No PyPlot test fails. |
| Failing non-test-bank files on `main` worktree | Same failures (15 on `main`, 14 on branch; one is flaky) | All pre-existing. 3 in `site-nav.test.js` are caused by PyPlot navigation (PR #436). |
| Sample test-bank failures on `main` | 34 / 34 fail with `ENOENT … test-bank-question-registry.js` | Pre-existing, unrelated. |
| `npm run build:site` | **exit 0**, 23 s; `public-site/pyplot/` contains page, `access.js`, 6 core modules | Build mutates tracked files. |
| `npm run benchmark:pyplot` | 4 sizes run, 2 skipped by cell budget | Matches the reported table within noise. |
| `npm audit` | 0 production vulnerabilities; 4 high (dev) | Pre-existing. |
| Independent probes (`probes.test.mjs`) | **19 / 19 executed**; each asserts current behaviour | Pass = finding confirmed (defect or verified-good behaviour). |
| Real Chrome, anonymous | Redirect to `/sign-in?next=%2Fpyplot%2F`; no console errors on the sign-in page | Administrator and other roles not tested. |

### Coverage of the claimed scope by the existing 34 tests

| Area | Covered | Gaps |
|---|---|---|
| Snapshot immutability, IDs, versioning | Yes | Version cap behaviour after cap; metadata string limits. |
| Projection and policies | Yes, good small fixtures | Default-policy safety; multi-reason rows; temporal types. |
| Limits | Cells, text, datasets, versions | Metadata strings; exact boundaries (`rows = limit`, `limit + 1`). |
| Worker service | Bounded preview, unknown op, protocol | Analysis cap boundary; real `Worker`; clone of frozen objects. |
| Worker client | Correlation, busy, close, error, timeout | `messageerror`; posting non-cloneable args. |
| Session | Roles, switch, logout, revocation, timeout, hung check | Crash recovery state; revalidation during request. |
| Binding | Per-operation check, focus, pagehide | Concurrent requests; focus during request; 60 s interval; visibility. |
| Landing page (`access.js`) | **None** | Show/hide logic, focus retention, redirect, bfcache reload. |

### Specific regression cases to add

1. Focus event during `register` → resolves once, exactly one dataset (P1-02).
2. Two overlapping `list` calls → both succeed or the second gets a documented `BUSY` code; never `ACCESS_DENIED` for an administrator.
3. Default `selectAnalysisData` on mixed numeric column → throws `POLICY_REQUIRED` (or returns only finite numbers).
4. Metadata string of `maxNameLength + 1` → `DATASET_LIMIT`.
5. `rows = limit` accepted; `limit + 1` rejected; same for columns, cells, text units, datasets, versions.
6. Worker crash → state `worker-lost`; next request error code is not `ACCESS_DENIED`.
7. `access.js` jsdom test: button retains focus across `ready → checking → ready`; result text persists.
8. Malformed-input test asserts `INVALID_CELL`, `ROW_WIDTH`, `INVALID_ROWS` codes individually.
9. Browser smoke (Playwright against `public-site` served locally with a stubbed `UpskillAuth`): module worker starts, `list` returns 0, `pagehide` terminates the worker, bfcache restore reloads.
10. Temporal classification table (after P1-04).
11. Duplicate → row provenance maps (after P2-02).
12. Logout during an in-flight `register` → promise rejects, worker terminated, no dataset visible after re-login.

---

## G. Performance assessment

All measurements: **Node v22.23.5, Linux x64, 2 vCPU, `--expose-gc`, default production limits unchanged**. Node is V8 like Chrome, but these are **not browser measurements**: no rendering, no browser worker overhead, different GC pressure, and Safari/Firefox use different engines.

### G.1 Independent matrix (median of 3 trials)

Profiles: `integer` = small integers (V8 best case), `double` = realistic measurements, `mixed` = numbers/text/booleans, `text` = 9–12-character strings. ~1% nulls in all profiles. Projection = two-column listwise. Clone of input = what the main thread pays to post the data to the worker.

| Profile | Rows × Cols | Register ms | Project ms | Clone input ms | Clone 50 k×2 projection ms |
|---|---:|---:|---:|---:|---:|
| integer | 1,000 × 10 | 2.7 | 0.6 | 0.3 | 1.0 |
| integer | 10,000 × 20 | 22.9 | 3.6 | 4.8 | 8.1 |
| integer | 50,000 × 30 | 110.5 | 18.9 | 50.7 | 56.3 |
| integer | 100,000 × 50 | 276.4 | 58.8 | 147.5 | 63.0 |
| integer | 250,000 × 20 | 454.7 | 114.2 | 216.8 | 132.8 |
| integer | 500,000 × 10 | 685.2 | 350.2 | 275.0 | 80.6 |
| double | 1,000 × 10 | 3.7 | 0.9 | 0.3 | 0.7 |
| double | 10,000 × 20 | 30.0 | 4.9 | 4.6 | 7.5 |
| double | 50,000 × 30 | 164.9 | 43.7 | 69.1 | 64.4 |
| double | 100,000 × 50 | 432.7 | 108.2 | 200.5 | 77.5 |
| double | 250,000 × 20 | 627.7 | 197.5 | 312.1 | 233.1 |
| double | 500,000 × 10 | 1,208.2 | 712.4 | 450.2 | 73.3 |
| mixed | 100,000 × 50 | 370.1 | 95.2 | 206.8 | 84.5 |
| mixed | 500,000 × 10 | 1,055.7 | 590.0 | 430.5 | 86.8 |
| text | 50,000 × 30 | 119.4 | 30.7 | 99.9 | 91.3 |
| text | 100,000 × 50 | **rejected (DATASET_LIMIT)** | — | 857.7 | — |
| text | 250,000 × 20 | **rejected** | — | 465.4 | — |
| text | 500,000 × 10 | **rejected** | — | 898.2 | — |

(Smaller mixed and text sizes omitted for brevity; all registered and conserved row counts. Raw output: `bench.json`.)

Preview page slicing and cloning (≤ 1,000 rows, ≤ 100 k cells) cost 1–11 ms at every size — the preview design is sound.

### G.2 Registry memory (separate process per case, registry only, input released, after forced GC)

| Profile | Rows × Cols | Registry MB | Bytes per cell |
|---|---:|---:|---:|
| integer | 100,000 × 50 | 57.5 | 11.5 |
| integer | 500,000 × 10 | 169.7 | 33.9 |
| double | 100,000 × 50 | 136.7 | 27.3 |
| double | 500,000 × 10 | 248.9 | 49.8 |
| mixed | 100,000 × 50 | 112.0 | 22.4 |
| mixed | 500,000 × 10 | 232.5 | 46.5 |
| text | 50,000 × 30 | 73.3 | 48.9 |

Narrow-tall data is the worst case because per-row overhead (row object, frozen values array, UUID string) dominates. The default workspace allows 10 M cells; at ~50 B/cell that is ≈ 500 MB of worker heap for narrow numeric data (estimate), before any clones — beyond what many mobile browsers will tolerate.

### G.3 Alternatives, measured

| Representation (5 M double cells) | Approx. memory | 2-col listwise projection | Clone of projection |
|---|---:|---:|---:|
| Current row objects (500 k × 10) | 249 MB measured | 712 ms | 73 ms (50 k rows) |
| `Float64Array` + `Uint8Array` validity per column (500 k × 10) | ≈ 47 MB (computed from buffer sizes) | 84 ms | 2.6 ms (490 k rows); **0.07 ms transferred** |

| Shape of a 50,000 × 2 projection | Structured clone (median of 7) |
|---|---:|
| Row objects with UUID IDs (current) | 63.3 ms |
| Column arrays + UUID row IDs | 7.2 ms |
| `Float64Array` columns + `Int32Array` row index | 0.26 ms |

Caveat: the columnar build did no validation or ID generation, so its build time (316 ms vs 1,208 ms) overstates the advantage for registration. Projection and clone comparisons are like-for-like.

### G.4 Conclusions and justified recommendations

1. **Change the contract now, the storage later.** The evidence justifies a columnar internal store for numeric data (≈5× memory, ≈8× projection, 25–240× clone), but browser confirmation is required before migrating. The accessor API (P1-03) makes that migration a local change.
2. **Apache Arrow is not justified yet.** Typed arrays plus validity bitmaps capture most of the benefit with no dependency. Revisit Arrow only if Pyodide/pandas interchange (Phase 6) needs it; `Float64Array` buffers already map to NumPy arrays without copying in Pyodide.
3. **Chunking** (e.g., 64 k-row chunks) becomes valuable for streaming imports and incremental profiling (1.3, 1.7); not needed in 1.1.
4. **Row UUIDs** are not a time bottleneck (73 ms per 500 k) but are a memory one; use integer row indices internally and keep any external key as a column.
5. **Limits** should become byte-based and be set from browser measurements on a reference low-end device.
6. **Hard cancellation** should be replaced by cooperative per-task cancellation before imports (P2-13).

### Not measured

Browser heap and peak memory, real worker startup time, main-thread long tasks and input latency, mobile devices, Firefox/Safari.

---

## H. Roadmap compatibility assessment

| Phase | Compatibility today | Foundational risk | Required before that phase |
|---|---|---|---|
| 1 Universal Data Engine | Partial | P1-03, P1-04, P2-02, P2-03, P2-13 | Phase 1.1b contract hardening. |
| 2 Theme Engine | High | None (independent of data). | — |
| 3 Plot Designer | Medium | Plots need column-oriented, transferable data; current analysis path caps at 50 k paired rows. | Accessor API, typed projections, worker-side downsampling/binning. |
| 4 Marginal Plot Designer | Medium | Paired alignment is correct ✅; shared-axis data must not be copied per sub-plot. | Shared typed views. |
| 5 Basic Graphical Analysis | Medium | Histograms/KDE over 100 k+ rows must be computed in the worker. | Worker compute path (P2-01). |
| 6 Statistical Engine / Pyodide | Low–Medium | Pyodide wants contiguous numeric buffers; row objects require full conversion. Validated summation (Kahan/Welford) not yet specified. | Typed numeric projection; conventions document. |
| 7 SPC | Low | No order key, subgroup, stage, documented exclusions, temporal type. | P1-04, P2-03. |
| 8 Capability | Low–Medium | Needs spec-limit metadata and censoring for non-normal/lab data. | Column metadata for LSL/USL/target; P3-12. |
| 9 Advanced Analytics | Medium | Wide data (DOE, PCA) needs column access; categorical encoding needs validated levels. | Accessor API; P3-01. |
| 10 Saved Analyses / Reporting | Medium | Reproducibility needs recipe + exclusion report + version pins (pins ✅); IDs must survive persistence and derivation. | P2-02; persistence design (1.11). |

**Decisions that would cause expensive rework if not made now:** public row-object contract (P1-03), temporal encoding (P1-04), row-level lineage and integer row indices (P2-02), row-state layer (P2-03), and the "compute in the worker" principle (P2-01). Everything else can be deferred safely.

### Adversarial review (section 10 questions)

| Question | Answer |
|---|---|
| Is the schema sufficiently flexible? | No for temporal, censored, row-state and ingestion-settings metadata; yes for scalar cells and roles. |
| Is the row-oriented architecture appropriate? | Acceptable as an internal first implementation; **not** acceptable as the public contract (measured). |
| Is a worker-owned registry best? | Yes, provided computation also moves into the worker; otherwise it is a costly copy boundary. |
| Are clone costs controlled? | Previews yes; registration input and analysis replies no. |
| Are memory limits defensible? | No — they count cells and characters, not bytes, and were not derived from browser measurements. |
| Is terminating the workspace acceptable cancellation? | As an emergency stop only. Not for import cancellation. |
| Can revalidation interrupt legitimate analyses? | **Yes — demonstrated (P1-02).** |
| Can concurrent checks race? | Superseded checks are handled correctly; concurrent *requests* fail each other (demonstrated). |
| Can data remain after account switch? | Worker data no (terminated). Main-thread copies of previews survive until GC — acceptable, documented. |
| Can retained versions cause excessive memory? | Rows are shared across versions ✅; metadata growth bounded by version cap but per-version metadata strings are uncounted. |
| Can deleting a parent create incomplete lineage? | Yes (P2-02). |
| Are temporal values validated? | No (P1-04). |
| Are error messages safe and useful? | Safe yes; useful partially — some codes misleading (`ACCESS_DENIED` for busy administrator, crash). |
| Are limits consistent across entry points? | No — metadata strings bypass; text budget checked after allocation; output cap only on `analysis`. |
| Streaming/incremental imports? | Not with current atomic `register(input)`; needs a chunked builder API. |
| Can plots share data without copies? | Not today; yes with typed views + transfer or `SharedArrayBuffer` (requires COOP/COEP headers — plan for it in 1.12). |
| Can Pyodide reuse the engine? | Only after typed numeric projections exist. |
| Overengineering? | Authorization lifecycle (per-operation RPC, five-layer revalidation) for a client-only gate. |
| Underengineering? | Data contracts: storage abstraction, temporal, order/row-state, row lineage, defaults. |

---

## I. Prioritized remediation plan

### 1. Mandatory before merging PR #437 (≈ 1–2 days)

1. **P1-02** Separate authorization epoch from routine checks; no re-check while a request is in flight; add regression tests F-LIFE-01/02.
2. **P2-06** Stop hiding/clearing the workspace during `ready → checking → ready`; jsdom focus test.
3. **P2-11 (part)** Add error-code predicates to the malformed-input test; add the lifecycle tests above.
4. **P2-12 (part)** Fix the three PyPlot-caused `site-nav.test.js` failures on `main` (or update the tests to the intended 7-tab design).
5. **P3-07** Remove `/pyplot/` from the sitemap and add `X-Robots-Tag: noindex`.
6. **P3-14** Update the PR description to match the validation record; link this audit.
7. Owner decision recorded on **P3-09** (navigation visibility) and on merge target (`main` vs an integration branch).

### 2. Mandatory before Phase 1.2 — proposed milestone 1.1b "Contract hardening"

Dependency order:

1. **P1-03** Accessor API and response shapes (column-major / typed). Update `DATASET_CORE.md` minimal consumer.
2. **P1-01** Fail-closed analysis defaults + `numeric` projection mode.
3. **P1-04** Temporal contract (encoding, metadata, validation).
4. **P2-03 / P2-02** Design documents (not full implementation) for row-state layer, order key, integer row indices and row-level lineage.
5. **P2-14** Worker-lost state and distinct error codes.
6. **P3-02, P3-13** Operation enum, formatter, JSDoc, `API.md`, `ERRORS.md`.
7. Browser smoke test harness (Playwright) against `public-site` with stubbed auth.

### 3. During Phase 1.2 (Import Wizard)

- **P2-13** Per-task cooperative cancellation; parsing in a short-lived worker.
- **P3-05, P3-06, P3-08, P4-03** Cache policy, 401 handling, page shell, error code display.
- Sample dataset catalogue design (Persona 14).

### 4. During later Phase 1 milestones

- 1.3: **P2-03b, P2-08, P2-09, P3-04** — metadata caps, CSP, parse-in-worker, large-integer guard, ZIP/XLSX bomb limits, formula-injection-safe export.
- 1.4: **P2-05** — cached authorization.
- 1.5: **P3-01, P3-12** — type validation summaries, censored values.
- 1.8: **P2-02** implementation.
- 1.9–1.10: **P2-03, P2-01, P3-03, P4-02** — row state, worker compute, multi-reason exclusions, weights/frequency/pairwise.
- 1.12: **P2-04, P2-10** — byte-based limits from browser measurements; columnar storage decision; COOP/COEP evaluation.

### 5. Long-term

- **P2-07** server-gated delivery before public release or server APIs; **P2-12** remaining repository test failures and a scheduled full-suite CI job; **P3-10, P3-11, P4-01**.

---

## J. Independent engineering scorecard

**Method.** Each category starts from what the evidence demonstrates, not from what is planned. Scores reflect fitness for the stated long-term goal (a professional statistical platform), weighted to the current milestone: 90+ = production-grade with independent evidence; 75–89 = sound with minor gaps; 60–74 = workable foundation with material gaps; 40–59 = significant gaps or unverified critical behaviour; < 40 = unsuitable. Passing tests contribute only to the extent they exercise the behaviour in question. "N/A" means evidence is insufficient to score.

| Category | Score | Basis |
|---|---:|---|
| Architecture | 62 | Clean layering and immutability; storage leaked into contracts; compute location wrong for scale. |
| Scalability | 45 | 27–50 B/cell, 50 k-row analysis ceiling, text budget rejects realistic text data. |
| Maintainability | 58 | Stable codes and honest docs; very dense code, no API docs. |
| Security | 72 | Fail-closed gate, isolation and stale-response handling verified; no headers; client-only by design; live role matrix untested. |
| Privacy | 78 | No persistence, no network, worker termination on every exit path. |
| Statistical correctness | 58 | Projection verified correct; unsafe defaults; no temporal validation. |
| Data integrity | 60 | Atomic, immutable, versioned; phantom/duplicate registrations under revalidation; lineage gaps. |
| Performance | 45 | Measured, but best-case published; row storage and clone costs high. |
| Test coverage | 52 | 34 good unit tests; no browser/real worker; key lifecycle race untested; repo suite not in CI. |
| Accessibility | N/A (source-only indicator ≈ 50) | One source-level focus/announcement defect; no AT testing. |
| User experience | 45 | Placeholder page, missing shell, disappearing content. |
| Documentation | 68 | Unusually candid limits; some staleness and claims that need qualifiers. |
| Deployment reliability | 58 | Preview works, atomic deploys; no full-suite CI, no cache/security headers, PR targets production branch. |
| Roadmap compatibility | 52 | Phases 2–4 fine; 6–8 need contracts not yet designed. |
| **Overall readiness** | **56** | Good start; contract hardening required before building on it. |

---

## K. Final release-readiness decision

**PR #437 merge: _Requires minor corrections._**
The code is small and the corrections in I.1 are local. No architectural redesign is needed to merge, provided the 1.1b contract milestone is accepted before any further feature work builds on the current public shapes. Merging remains subject to the owner's explicit approval, and it lands on `main`, which publishes to production; the page stays administrator-gated client-side.

**Proceed to Phase 1.2: _Not yet._**
Proceed after Phase 1.1b (P1-01, P1-03, P1-04 and the P2-02/P2-03 designs) is accepted. Building the import wizard first would hard-code row objects, implicit order and undefined temporal values into parsers and UI.

**Public release: _Not authorized and not assessed as ready._**
An administrator-only development merge is not authorization for public release. Administrator-only access must remain until the owner explicitly approves otherwise.

---

## Appendix 1 — Independent probe tests (summary)

File: `probes.test.mjs` (delivered alongside this report; not committed to the branch). Each test asserts **current** behaviour, so "pass" means the behaviour was reproduced.

| Probe | Confirms |
|---|---|
| F-STAT-01 | Permissive defaults corrupt naive numeric consumers (P1-01). |
| F-STAT-02 | Whitespace semantics (P3-03). |
| F-STAT-03 | Temporal/unknown/mixed accept anything (P1-04). |
| F-STAT-04 | Single-reason exclusion attribution (P3-03). |
| F-STAT-05 | Error policy precedence (P3-03). |
| F-DATA-01 | Derived datasets lose row provenance; `operation:'import'` (P2-02, P3-02). |
| F-DATA-02 | Dangling lineage after parent deletion (P2-02). |
| F-DATA-03 | Metadata text bypasses budgets (P2-03b). |
| F-DATA-04 | Type/levels overrides unchecked (P3-01). |
| F-DATA-05 | Version cap freezes dataset. |
| F-DATA-06 | Text budget checked after allocation. |
| F-WORK-01 | 50,001 × 2 analysis refused (P2-01). |
| F-WORK-02 | Non-DataError masked; null message handled ✅. |
| F-LIFE-01 | Focus during register → STALE_SESSION but dataset persists; retry duplicates (P1-02). |
| F-LIFE-02 | Overlapping requests both fail; simultaneous → ACCESS_DENIED (P1-02). |
| F-LIFE-03 | One RPC per operation (P2-05). |
| F-LIFE-04 | Worker crash → `ready` + ACCESS_DENIED + silent empty workspace (P2-14). |
| F-SEC-01 | Prototype-pollution keys rejected ✅. |
| F-EDGE | Empty dataset ✅, exact limits ✅, Unicode counted in UTF-16 ✅, NaN/BigInt/Date rejected ✅, 2^53 integer invalid ✅, −0 valid. |

## Appendix 2 — Evidence files

- `probes.test.mjs` — 19 independent probes (run: `node --test probes.test.mjs`; paths point at a local clone and must be adjusted).
- `bench.mjs` — independent benchmark matrix (run: `node --expose-gc --max-old-space-size=5000 bench.mjs`).
- `mem.mjs` — registry-only memory measurement per case.
- `bench.json` — raw benchmark output from this audit.
