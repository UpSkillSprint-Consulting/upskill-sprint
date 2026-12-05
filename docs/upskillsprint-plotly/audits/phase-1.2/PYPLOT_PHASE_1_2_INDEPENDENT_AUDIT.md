# Independent Technical Audit — UpSkillSprint PyPlot Phase 1.2
## Universal Data Import Wizard and Workspace Resilience (PR #439)

| Item | Value |
|---|---|
| **Audited commit** | **`4788d94d61963c4c5eede20629e910f1d774a2bf`** — "fix(pyplot): correct browser contrast harness and record 17-persona review" (2026-12-04 23:18 CST). Matches the requested candidate. No revision switch during testing. |
| Branch | `feature/pyplot-import-wizard` |
| `main` at audit time | `2f27b1ba5189473f1b07628f53dce32cff84ee7c` (merge of PR #438, 23:09 CST) |
| Merge base | `0b2a1f076ec3f72d8b31a421bfb244398dbad450` (merge of PR #437) |
| Divergence | Candidate is **10 commits ahead, 2 behind** `main` (`b06ebba`, `2f27b1b` from PR #438) |
| Temporary integration | Local merge of `main` into the candidate: **`84d2bccaa3a2de35a3d6a132dbcb0a96cec24edc`**, no conflicts. Never pushed. |
| PR state | **Draft**, open, unmerged; branch protection requires ≥ 1 approving review (observed on PR page) |
| Change size | 32 files, +1,669 / −69 (`git diff --stat 0b2a1f0 4788d94`) |
| Auditor | Independent AI audit (Claude). Not a human certification and not a release authorization. |

---

## 0. Environment, method and limitations

| Item | Value |
|---|---|
| OS | Linux x64 (Anthropic cloud workspace), 2 vCPU, 7 GB RAM |
| Node / npm | v22.23.5 / bundled; dependencies from the unchanged `package-lock.json` (identical in candidate, main and integration) |
| Browser (local) | Chrome for Testing **158.0.8127.88**, headless, driven by `playwright-core` 1.58.2; axe-core **4.14.1** |
| Browser (live) | Owner's Chrome via the Claude in Chrome extension, already signed in as administrator on the #439 preview origin |
| WebKit | **Not available locally.** WebKit evidence comes only from the repository's CI job (run 47483116643). |
| GitHub | Clone/fetch only; API denied. CI states read from public GitHub pages. No pushes, no merges. |
| Supabase | Source review only; no queries, no policy changes |

Every activity below was executed unless marked **unverified**. Probe classes: **[VERIFY]** correctness verification; **[DEFECT]** passing means the defect is present; **[OBSERVE]** exploratory; **[PERF]** measurement.

Blocked activities (documented, not claimed):
- Live registered / premium / special / expired / revoked / signed-out matrix — no accounts; changing the owner's account state not permitted.
- Assistive technology (NVDA, JAWS, VoiceOver) — not available.
- Local WebKit — not available.
- Fresh anonymous browser against the live preview — the sandbox cannot reach Netlify (`ERR_TUNNEL_CONNECTION_FAILED`); anonymous redirect relies on the previous audit and unchanged code.
- Background-tab timer throttling — cannot be reproduced headlessly; assessed analytically.

---

## 1. Verification of the development agent's statements

| Reported / stated | Independent result |
|---|---|
| 88 / 88 native PyPlot tests passed | ✅ **Reproduced**: `npm run test:pyplot` → 88 / 88 on candidate **and** on the integration merge |
| 11 / 11 navigation tests passed | ✅ `tests/site-nav.test.js` 11 / 11; with `exam-practice-section.test.js` 22 / 22, candidate and integration |
| Chromium browser acceptance passed | ✅ CI run 47483116643 success; **reproduced locally** in Chrome 158 (all three smoke scenarios) on candidate and integration |
| WebKit browser acceptance passed | ✅ CI run 47483116643 success (browser-smoke job includes WebKit). **Not reproduced locally.** |
| Twelve responsive layout/theme combinations passed | ✅ Plausible from the CI script (3 widths × 2 themes × 2 engines). Independently: 4 viewports × 2 themes in Chrome, all six steps, no overflow, no axe violations (section 6.9) |
| Netlify preview passed | ✅ "Deploy Preview ready", Header rules ✅; preview serves the wizard (live screenshots) |
| Internal 17-persona review completed | ⚠️ Completed but **reviewed `7865254`, not the audited head `4788d94`**, and is self-review by the implementing agent |
| Previous independent audit artifacts archived | ✅ Four files under `audits/phase-1.1-final/` with a README correctly stating they reproduce historical defects |
| Full regression comparison still running | ✅ Confirmed: run 47483116642 "In progress" at 23:29–23:41 CST. It later completed: **success** (22 m 35 s), baseline 173 / candidate 173 failures, `added: []`. **However, the job compared against `0b2a1f07` (the stale PR base, PR #437 merge), not current `main` `2f27b1b`, and tested the unintegrated head** (job log "Preparing worktree (detached HEAD 0b2a1f07)"). |
| PR #439 two commits behind main | ✅ Confirmed (`b06ebba`, `2f27b1b`) |
| PR #438 merged | ✅ Confirmed (`2f27b1b` on `main`) |
| Live registered/premium/special checks outstanding | ✅ Confirmed still outstanding |
| Actual imports disabled | ✅ Confirmed in controller (`next()` throws at import/summary; `importsEnabled:false`), view ("Import disabled" button) and live preview |
| PR draft and unmerged | ✅ Confirmed |

---

## 2. Independent test execution

| # | Tree | Command | Result | Time |
|---|---|---|---|---|
| T1 | candidate | `npm run test:pyplot` | **88 pass / 0 fail / 0 skip** | 3.6 s |
| T2 | integration | `npm run test:pyplot` | **88 / 0 / 0** | — |
| T3 | candidate, integration | `node --test tests/site-nav.test.js tests/exam-practice-section.test.js` | **22 / 0 / 0** each | — |
| T4 | candidate | repository browser smoke (Chromium leg, local Chrome 158) | **pass** — binding focus, online recovery, cooperative cancellation, quiet denial, pagehide; wizard responsive/contrast/keyboard/demo/role reset; worker/retry/projection/isolation | 4.6 s |
| T5 | integration | same | **pass** | — |
| T6 | candidate / main / integration | `node --test --test-concurrency=2 --test-reporter=tap tests/*.test.js` (= `npm test`) | main `2f27b1b`: 3,777 tests / 3,603 pass / 174 fail · candidate: 3,807 / 3,632 / 175 · integration `84d2bcc`: 3,807 / 3,634 / 173. **Candidate vs main:** 2 "added" names, both in `tests/test-bank-tables-stress.test.js` (not touched by the PR); the file passes 11/11 in isolation twice on each tree → load-induced flake. **Integration vs main: 0 added.** Details: `phase-1.2-regression-comparison.json` | ≈ 20 min each |
| T7 | candidate | `npm run build:site` | **exit 0**, 24 s; `public-site/pyplot/` contains `wizard.css` and all 13 core modules; `/pyplot` absent from the generated sitemap; the build still rewrites 11 tracked files (pre-existing P3-11) | |
| T8 | candidate | `npm run benchmark:pyplot` | runs (script unchanged since Phase 1.1); 4 sizes measured, 500 k×50 and 1 M×50 skipped by the cell budget | |
| T9 | candidate | **Independent probes** `phase-1.2-independent-probes.test.mjs` | **54 / 54 executed**: 35 [VERIFY] pass, 2 [DEFECT] reproduced, 17 [OBSERVE] recorded | ≈ 4 s |
| T10 | candidate | Historical `audits/phase-1.1-final/final-probes.test.mjs` | 33 still hold, **2 flipped**: N-03 and N-04 defect probes no longer reproduce (i.e., fixed) | |
| T11 | candidate | **Independent browser audit** `phase-1.2-browser-audit.mjs` (Chrome 158) | 48 step×viewport×theme captures; **0 axe violations**; keyboard-only completion ✅; 3 UX/a11y defects (section 6.9) | ≈ 3 min |
| T12 | live preview #439 | Administrator walkthrough + in-tab authorization fault injection | ✅ N-03 fixed live; 1 RPC per burst; real supabase-js network failure → suspended; recovery ✅ | |
| T13 | candidate | Node benchmarks `phase-1.2-benchmark.mjs` | 6 sizes × 3 trials; cancel latency 0.1–0.4 ms; cooperative overhead 1.3–1.4× (10 columns) and 2.7–3.1× (2,000 columns); main-thread clone of a 5 M-cell input 258–489 ms (section 6.12) | |

---

## 3. Executive findings

**No P0.** One **P1** (worker watchdog), six **P2**, thirteen **P3**, one **P4**, plus two release gates (live role matrix; CI comparison evidence).

The Phase 1.2 resilience work is genuinely good: N-03 and N-04 are fixed and verified live against the real Supabase client; suspension never releases results, never extends on repeated failures, never silently recreates a workspace after expiry, and revokes immediately on denial, logout or identity change. Cooperative cancellation is atomic in every scenario I could construct: existing datasets, active dataset, usage and the retry ledger are untouched by an abort, and late cancels return the committed truth. The wizard controller enforces its own gates and cannot reach registration.

The risks are forward-looking. The demonstration shell is safe to merge, but three foundations will not carry real parsers as they stand: (1) the 30-second worker watchdog destroys the entire workspace if a legitimate long import exceeds it (P12-01); (2) registration still expects a fully normalized dataset posted from the main thread, so parsing and cloning cannot be cancelled or kept off the UI thread (P12-02); (3) the location, validation and configuration contracts are too thin for workbooks, named-range scopes, structured diagnostics and SPC metadata (P12-05, P12-06, P12-20).

---

## 4. Previous audit remediation verification

| ID | Original requirement (from FINAL_MERGE_READINESS_AUDIT) | Disposition | Independent evidence |
|---|---|---|---|
| **N-03** | Await an in-progress same-user check instead of rejecting with `REVALIDATING`; reject only on identity change or non-ready outcome | **Fully resolved** | `workspace-binding.mjs` L48–50 reuses `checking`; probe `[VERIFY] N-03` (1 RPC, success); historical N-03 defect probe now fails; **live**: focus → immediate click → "Workspace connected" |
| **N-04** | Distinguish "verified not admin" (revoke) from "could not verify" (suspend, block all operations, bounded grace, then revoke) | **Fully resolved** (two minor residuals → P12-03, P12-04) | `session.mjs` L40–56, L127–151; probes for status 0/500/502/503/504, timeout, in-flight result withheld, recovery same epoch, expiry → worker-lost; **live** real supabase-js `status:0` → suspended → recovered |
| **N-05** | Remove or gate legacy commands before the first 1.2 consumer | **Partially resolved** | `workspace-api.mjs` omits `preview`/`analysis` and requires keys; but `binding.request('analysis',…, invalidPolicy:'preserve')` still works (probe) → P12-16 |
| **N-06** | Comparison workflow paths must include nav, sections, netlify.toml, Python audits | **Fully resolved** | `pyplot-regression-baseline.yml` paths now include `site-nav.js/.css`, `site-sections.js`, `netlify.toml`, `scripts/exam-practice-browser.py`, smoke script, nav tests |
| **N-07** | Browser coverage of `bindWorkspace` with real window events | **Fully resolved** | `scripts/pyplot-browser-smoke.mjs` drives real `focus`/`online`/`pagehide` through `bindWorkspace` + real module Worker; passes locally (Chrome) and in CI (Chromium + WebKit) |
| **N-08** | Denied users must not re-announce `checking` each refresh | **Fully resolved** | Repeated same-user denied refresh: states `checking > denied` only (was `checking > denied` ×3) |
| **N-09** | Error catalogue complete, no duplicates | **Fully resolved** | Every code emitted by `pyplot/core/*.mjs` (via `fail`, `DataError`, literal `code:`, `close()`) is documented; none undocumented; no duplicates |
| **N-10** | Single, consistent status record | **Not resolved** | `DATASET_CORE.md` L3 still says "56 native tests passed at 4a188b3"; persona review dated to `7865254` while head is `4788d94` → P12-17 |
| **N-11** | Ragged retry code; replay-after-revision semantics | **Partially resolved** | `registrationStatus` added and documented (v1 summary, deleted state). Ragged-row replay still returns `ROW_WIDTH`, not `REGISTRATION_CONFLICT` (unchanged; P4, not re-registered) |
| **N-12** | Parser plausibility for temporal integers | **Intentionally deferred** (1.3) | No parser yet; `classifyCell(20260101,'date')` still `valid` |
| **P2-13** | Per-task cooperative cancellation; existing datasets retained | **Resolved for registration**; residuals | Abort before auth / during auth / mid-normalization / after commit all correct (probes + real Chrome worker: cancel latency 3–4 ms). Residuals: watchdog (P12-01), auth wait not abortable (P12-10), main-thread clone not cancellable (P12-02), cancellation limited to `register` |
| P2-05 | One RPC per operation | **Not resolved** (target 1.4) | Still 1 RPC per request (bursts of events are coalesced) |
| P2-08 | CSP / frame / referrer headers | **Not resolved** (target 1.3) | `netlify.toml` unchanged for `/pyplot/*` except `X-Robots-Tag` |
| P2-09 | Main-thread clone of whole input | **Not resolved**; now **blocks parser design** → P12-02 | Measured clone of 5 M cells: 258–489 ms (Node, 5 M cells) |
| P3-06 | 401 → "unavailable" rather than sign-in | **Not resolved** | 401/403 revoke with "Account verification is unavailable…"; then silent new empty workspace on next success → P12-11 |

---

## 5. Architecture overview (as built)

```mermaid
flowchart LR
  subgraph Main thread
    A[access.js] --> AV[access-view]
    A --> WV[import-wizard-view] --> WC[import-wizard controller]
    A --> B[bindWorkspace] --> S[WorkspaceSession]
    API[workspace-api facade] -.future.-> B
    S --> C[DatasetWorkerClient]
  end
  subgraph Worker
    E[worker-entry: cancel channel, single active task] --> SV[worker-service: ledger, registrationStatus]
    SV --> R[DatasetRegistry: register / registerCooperatively]
    SV --> DA[data-access]
  end
  C <-->|protocol 1 + kind:'cancel'| E
  S -. verify .-> RPC[(Supabase current_access_level)]
  WC -. no dependency .- API
```

```mermaid
stateDiagram-v2
  [*] --> checking
  checking --> ready: administrator
  checking --> denied: other role
  checking --> unavailable: malformed / 401 / 403 / 408 / 429 / 52x
  ready --> suspended: status 0, 500/502/503/504, timeout, TypeError
  suspended --> ready: administrator (same worker, same epoch)
  suspended --> denied: other role (revoke)
  suspended --> worker_lost: grace expiry (wall clock) or worker crash
  suspended --> signed_out: logout
  ready --> worker_lost: crash / watchdog timeout
  unavailable --> ready: later success (NEW empty worker, no notice)
```

---

## 6. Individual persona audits

### 6.1 Persona 1 — Senior Software Architect — **Readiness 72 / 100 · CONDITIONAL**
- **Objectives:** module boundaries, state ownership, extensibility to parsers and many analytical tools.
- **Inspected:** all `pyplot/core/*.mjs`, `access.js`, `IMPORT_WIZARD_DESIGN.md`, `API.md`, `PHASE_1_2_PLAN.md`.
- **Tests:** dependency trace; probes on facade, ledger, epochs, wizard isolation.
- **Findings:**
  - Strong: DOM-free controller; facade isolating new UI from legacy dispatch; worker-owned ledger with read-only `registrationStatus`; atomic commit; clear authorization state machine.
  - **P12-02 (P2):** the only ingestion entry is `register({input})` with fully normalized rows from the caller. Real parsers would have to parse on the main thread and clone the result into the worker; neither step is cancellable and the clone alone costs 258–489 ms (Node, 5 M cells) for 5 M cells. There is no worker-side adapter pipeline (`importFromAdapter` exists in `dataset.mjs` but is not exposed by the worker).
  - **P12-01 (P1 before activation):** the client watchdog (`worker-client.mjs` L30) is a total-duration timer per request; cooperative registration does not refresh it.
  - **P12-05/P12-06/P12-20 (P2/P3):** wizard contracts (location, validation, configuration) are too thin for 1.3 (Persona 4).
  - Legacy surface still reachable through `binding.request` (P12-16).
  - Risk of premature abstraction: low. The facade and controller are small and justified.
- **Reproduction:** probe `[DEFECT] P12-01`; `phase-1.2-benchmark.mjs` input-clone column.
- **Corrections:** worker-side ingestion pipeline (`importFile` command taking a `File`/`Blob` or transferable `ArrayBuffer` + adapter id + options, streaming progress, cooperative cancel); progress-based watchdog; versioned wizard contracts (section 7 of the remediation plan).
- **Regression tests:** cancel during parse; watchdog not firing while progress events arrive; no main-thread long task > 50 ms during a 5 M-cell import.
- **Disposition:** suitable foundation for the shell; **architecture hardening required before parser code**.

### 6.2 Persona 2 — Senior Frontend Engineer — **72 · CONDITIONAL**
- **Objectives:** DOM lifecycle, listeners, state sync, async races, focus.
- **Inspected:** `access.js`, `access-view.mjs`, `import-wizard-view.mjs`, `wizard.css`, `index.html`.
- **Tests:** browser audit (keyboard, rapid interaction), live walkthrough, controller probes.
- **Findings:**
  - Event listeners on the static action buttons are registered once; panel controls are recreated per render (old nodes discarded with their listeners; no leak observed). Disposal unsubscribes and disposes the controller.
  - **P12-08 (P3):** the "unapplied change disables Next" rule lives only in the view (`next.disabled=true` on input/change). The controller advances with the last applied configuration, and an unapplied edit is silently discarded on Back→Next (browser audit: `unappliedEditSurvivesBackNext:false`).
  - **P12-12 (P3):** the first render moves focus to the "Source" heading on page load (`activeElement: H3:Source` at load), drawing a full-width focus ring and moving screen-reader context without user action.
  - Rapid repeated Next at the import step is inert (button disabled; controller throws `WIZARD_STEP`) ✅. Restart is disabled while a task is pending ✅.
  - Duplicate view initialisation on the same root would double-register listeners (not reachable in `access.js`; P4).
- **Corrections:** move draft/dirty state into the controller (`draft` vs `applied`, `next()` refuses when dirty); focus heading only on user-initiated step changes.
- **Regression tests:** controller-level dirty-draft gate; page-load focus stays on document.
- **Disposition:** conditional pass.

### 6.3 Persona 3 — Backend and Database Engineer — **74 · CONDITIONAL**
- **Objectives:** authorization lifecycle, error classification, fail-closed behaviour.
- **Inspected:** `session.mjs`, `workspace-binding.mjs`, `vendor/supabase.js` (postgrest error shaping), `supabase/access-levels.sql` (unchanged).
- **Tests:** status-code matrix probes; live fault injection.
- **Findings:**
  - postgrest-js returns `{error, status:0}` on fetch failure (vendor source) and the session treats `status 0` as transient — **verified live**.
  - 401/403 and malformed payloads fail closed ✅.
  - **P12-04 (P3):** 408, 429, 520, 522, 524 are classified as non-transient and destroy the workspace; conversely any `TypeError` thrown by the verifier (including programming errors) is treated as transient and suspends.
  - **P12-11 (P3):** after a non-transient revoke, the next successful check silently creates a new empty workspace; the "unavailable" message never says data was discarded.
  - No new endpoints, tables or policies. Client gate remains a UX gate, not a security boundary (documented).
- **Corrections:** explicit transient set {0, 408, 425, 429 (honour Retry-After), 500, 502, 503, 504, 520–524}; narrow exception classification to errors produced by the fetch layer; after any revoke that destroyed data, show a `workspace-discarded` state until acknowledged.
- **Disposition:** conditional pass; live non-admin matrix outstanding (G-01).

### 6.4 Persona 4 — Senior Data Engineer — **64 · CONDITIONAL**
- **Objectives:** ingestion architecture, source references, multi-sheet readiness.
- **Inspected:** `import-wizard.mjs`, `dataset.mjs` (`registerCooperatively`, `rowBuilder`), `IMPORT_WIZARD_DESIGN.md`.
- **Tests:** location/preview/configure probes.
- **Findings:**
  - **P12-05 (P2, before 1.3):** location state is `{kind,label,sourceId}` and the controller holds exactly **one** location. It cannot distinguish workbook identity, worksheet identity, structured-table identity, named-range scope (workbook vs sheet), or a cell-range address; extra fields are discarded (probe). Multi-sheet or multi-dataset imports would require changing the controller's state shape, step logic and invalidation rules.
  - Source references are opaque strings (good for privacy) but there is no file fingerprint (size, modified time, hash) to detect that the underlying file changed between preview and registration.
  - **P12-20 (P3):** configuration has name, `hasHeaders` and per-column type only. `hasHeaders` has no defined effect on preview (headers are always separate), and roles, units, levels, temporal metadata, missing tokens, delimiter, encoding, locale and decimal separator are absent.
  - Cooperative normalization is chunked and atomic ✅; row-ID uniqueness is incremental ✅.
- **Corrections:** versioned `SourceLocation` union (see remediation plan B3), `locations: SourceLocation[]` with per-location dataset drafts, source fingerprint, parser option schema per source.
- **Disposition:** conditional; the gap is cheap to fix now and expensive after parsers exist.

### 6.5 Persona 5 — Senior Data Scientist — **70 · CONDITIONAL**
- **Findings:**
  - Declared types are selections, never inference or coercion ✅ (controller only stores the choice).
  - **P12-19 (P2, before activation):** the preview is the first ≤ 50 rows. Nothing in the contract requires a full-data profile (per-column missing/blank/invalid counts against the declared type, numeric range, distinct counts) before the user confirms types. A clean first page can hide invalid values deeper in the file.
  - **P12-13 (P3):** preview rendering uses `String(v)` — `12.0` displays as `12` next to `12.4` (live screenshot), so recorded precision is invisible; numbers are left-aligned; `null` renders as the literal word "Missing", indistinguishable from a text cell containing "Missing".
- **Corrections:** worker-side full-data profile returned with validation; render nulls as a styled token with an accessible label; keep source text for display where available.
- **Disposition:** conditional.

### 6.6 Persona 6 — Applied Statistician — **76 · PASS for shell**
- **Findings:** no statistical computation was added; the Phase 1.1 selection contract is unchanged (historical parity probes still pass). The wizard's demo validation is explicitly labelled. Risks for future tools are those in 6.5 (preview representativeness) and 6.7 (order/subgroup metadata not capturable in the wizard). No implicit coercion found.
- **Disposition:** pass for the shell.

### 6.7 Persona 7 — Quality Engineering and SPC Specialist — **66 · CONDITIONAL**
- **Findings:** dataset version pins, atomic registration and the retry ledger make "wrong dataset/version" unlikely. However, the wizard cannot capture an observation-order key, subgroup ID, stage, specification limits or time zone (P12-20), so the first real imports would produce datasets that SPC tools cannot consume without a separate preparation step. Exclusions and stages remain contract-only (Phase 1.1 design).
- **Correction:** add role assignment (time/order, subgroup, stage, identifier) and unit/spec metadata to the configure step before quality tools consume wizard output.
- **Disposition:** conditional.

### 6.8 Persona 8 — Professional UI/UX Designer — **58 · CONDITIONAL**
- **Inspected:** live preview at 1512 px; local renders at 320, 640 (≈ 200 % zoom), 768, 1280 px in light and dark (48 screenshots in `screens/`).
- **Findings (P12-13, P3):**
  1. **Source step:** seven equal cards in a 2-column grid leave "Sample datasets" orphaned; at 320 px the wizard is **1,201 px tall** (7 stacked 86-px cards). Use a 3-column grid ≥ 900 px, compact list rows < 560 px, and group "File" vs "Other" sources.
  2. **Progress:** at 320 px the 7 steps wrap 4 + 3 with labels breaking ("2. / Location"). Use "Step 2 of 7 · Location" text plus a thin bar on narrow screens.
  3. **Apply-then-Next pattern** at Location and Configure doubles actions; keyboard completion needs **34 Tab presses**. Apply on change (or make Next apply).
  4. **Configure:** one full-width select per column will not scale beyond ~10 columns; raw codes (`unknown`, `mixed`, `integer`) without help. Use a compact column table aligned with the preview (name · role · type · unit) with human labels.
  5. **Preview table:** numbers left-aligned; precision lost (`12`); no column type hints.
  6. **Import step:** shows only a disabled button and text; no review of what would be registered (name, dimensions, types, warnings).
  7. "Check workspace connection" is an unstyled browser-default button next to the styled wizard.
  8. **Live:** the site's seasonal animation (sleigh) overlays the wizard header and "Design preview" pill.
  9. Programmatic focus ring around the "Source" heading on load (P12-12).
- **Disposition:** conditional; acceptable for a design shell, not for professional release.

### 6.9 Persona 9 — Accessibility Specialist — **66 · CONDITIONAL (automated + keyboard only)**
- **Tests:** axe-core 4.14.1 (wcag2a/aa, 21aa, 22aa) on every step at 4 viewports × 2 themes → **0 violations, 0 incomplete**; custom contrast check of all visible text → no text below 4.5:1; keyboard-only completion ✅; focus indicator 3 px solid; no horizontal overflow at 320 px or 640 px @2× (≈200 % zoom); forced-colours emulation; `prefers-reduced-motion: reduce` context.
- **Findings:**
  - **P12-14 (P3):** in forced-colours mode the selected source card is not distinguishable except by the native radio dot (border/box-shadow removed); the "First row contains headers" label target is 212 × 17 px (WCAG 2.5.8 minimum 24 px or spacing exception — borderline); wizard errors are written to a polite `role=status` paragraph, not associated with the offending control (`aria-invalid`/`aria-describedby`, WCAG 3.3.1).
  - P12-12 focus on load.
  - Site-injected seasonal animation was not present in the local fixture; its reduced-motion behaviour on the live page is **unverified**.
- **Not done:** screen readers; Windows High Contrast on real hardware.
- **Disposition:** conditional; no certification claimed.

### 6.10 Persona 10 — Cybersecurity Specialist — **76 · PASS for shell**
- **Findings:** no currently exploitable issue. Authorization is fail-closed for denial/401/403/malformed; suspension never returns results (probe: in-flight register → `AUTH_SUSPENDED`); identity switch never inherits a workspace or ledger; wizard strings are rendered with `textContent` (HTML/script-like preview strings inert); cancel messages are accepted only for the active request id. Worker errors expose only codes and generic messages.
- **Future parser requirements (not current defects):** file-size cap before reading; ZIP entry count/ratio/size limits; reject macros and external links; never evaluate formulas (cached values only, flagged); JSON depth/size limits; CSV field length/row width caps; formula-injection neutralisation on export; CSP for `/pyplot/*` (P2-08).
- **Disposition:** pass for merge; parser threat model required before 1.3 code (remediation C1).

### 6.11 Persona 11 — Privacy and Data Governance — **78 · PASS for shell**
- **Findings:** no storage APIs, no network transmission from PyPlot code (grep of `pyplot/`), wizard holds only bounded synthetic preview. During suspension, data stays in a locked worker for ≤ 120 s by design; **P12-03 (P3):** the deadline uses `Date.now()`, so a backward clock change extends retention (reproduced: still suspended after 3× grace). Background-tab timer throttling can delay the expiry timer, but every request/update re-checks expiry, so access is never granted after the deadline (analysis; unverified in a real background tab).
- **Disposition:** pass; monotonic clock fix before activation.

### 6.12 Persona 12 — Performance and Scalability — **60 · CONDITIONAL**
- **Measured (Node, 2 vCPU):** 

| Size | Sync register | Cooperative | Overhead | Max event-loop block | Cancel latency | Input clone (main thread) | Registry heap |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1,000 × 10 | 8.6 ms | 6.1 ms | 0.71× (noise) | 1.8 ms | 0.4 ms | 0.3 ms | 0.5 MB |
| 10,000 × 10 | 35.1 ms | 44.8 ms | 1.27× | 6.4 ms | 0.1 ms | 3.5 ms | 4.5 MB |
| 100,000 × 10 | 305 ms | 425 ms | 1.39× | 8.1 ms | 0.2 ms | 81.9 ms | 44.0 MB |
| 500,000 × 10 | 1,793 ms | 2,460 ms | 1.37× | 24.3 ms | 0.1 ms | 489 ms | 195.8 MB |
| 2,500 × 2,000 | 274 ms | 839 ms | 3.06× | 5.3 ms | 0.1 ms | 258 ms | n/a |
| 250 × 2,000 | 32.6 ms | 89 ms | 2.73× | 2.7 ms | 0.1 ms | 11.7 ms | n/a |

Median of 3 trials, idle 2-vCPU machine, default limits. Usage unchanged after every cancel. Numeric projection of 2 columns: 1.3 ms (1 k rows), 5.5 ms (10 k rows); larger sizes exceed the 100 k-cell output contract. The 8,192-cell checkpoint gives sub-millisecond cancel latency in Node and 3–4 ms in a Chrome worker, so it is predictable; the cost is throughput, not responsiveness.

- **Measured (Chrome 158 real module Worker, under concurrent CPU load):** sync vs cooperative registration 100 k×10: 697 vs 1,051 ms; 500 k×10: 3,055 vs 6,006 ms; 2,500×2,000: 994 vs 3,029 ms. Cancellation latency **3–4 ms**; dataset count after cancel 0.
- **Findings:**
  - Cancellation responsiveness is excellent (8,192-cell checkpoints are short).
  - **P12-09 (P3):** each checkpoint yields with `setTimeout(0)`, which browsers clamp after nesting; cooperative registration is **1.5–3× slower** than synchronous in Chrome. Yield by elapsed time (e.g., every 8–16 ms) using `MessageChannel` or `scheduler.yield()` where available.
  - **P12-01 (P1):** with the 30 s watchdog, cooperative overhead plus future parse time shrink the importable size on slower machines; on expiry all datasets are destroyed.
  - Main-thread clone of the full input remains (P12-02).
- **Disposition:** conditional.

### 6.13 Persona 13 — Senior QA and Test Automation — **72 · CONDITIONAL**
- **Findings:**
  - 88 native tests are meaningful; no assertions removed or weakened in this PR (`git diff 0b2a1f0 -- tests/` has zero deleted lines). Browser smoke drives real binding events.
  - **P12-18 (P2):** the regression comparison keys failures by `file + test name` and counts; it does not compare failure causes, so a test already failing on `main` that fails for a *new* reason on the candidate is invisible, and a deleted/renamed failing test is reported as "resolved". Add cause fingerprints (error message/location hash), report tests present in baseline but absent in candidate, and require zero "missing" tests.
  - Full-suite comparison results: integration vs main **0 added**; candidate vs main 2 load-flake "added" (isolated reruns pass on both trees); CI run 47483116642 0 added but against the stale base `0b2a1f0` and the unintegrated head. A name-level comparison flagged flakes as regressions here and could equally hide real ones (P12-18).
  - Defect-reproduction probes are correctly labelled in the archived README.
- **Disposition:** conditional on the CI comparison result and P12-18.

### 6.14 Persona 14 — Educational Technology Specialist — **68 · CONDITIONAL**
- **Findings:** "Design preview" pill, "synthetic", "demonstration" and "No dataset has been registered" make it hard to mistake the shell for real data ✅. Type names are developer codes; no explanation of missing vs blank vs invalid, of header rows, or of why types matter for statistics. Only one synthetic dataset (cycle time). Recommend inline help per step, a glossary link to UpSkillSprint lessons, and sample datasets across manufacturing, mining, finance, healthcare and supply chain with documented provenance.
- **Disposition:** conditional.

### 6.15 Persona 15 — DevOps and Deployment Engineer — **70 · CONDITIONAL**
- **Findings:** clean local merge with `main` (#438 changes only `site-nav.css`, `scripts/exam-practice-browser.py`); native, nav and browser smoke pass on the integration tree; Netlify preview and header rules succeed; branch protection requires one approving review. The PR must be updated with `main` before merge so CI evaluates the integrated tree: the completed comparison job (run 47483116642) used the stale PR base `0b2a1f07` as baseline and the unintegrated head as candidate, so it did not test PR #438 at all. My local integration run (`84d2bcc`) vs `main` shows 0 added failures. Workflow path filters now cover cross-site files (N-06). Build still rewrites tracked files (pre-existing P3-11).
- **Disposition:** conditional on CI comparison and integration with `main`.

### 6.16 Persona 16 — Maintainability and Code Quality — **66 · CONDITIONAL**
- **Findings:** dense single-line style persists (e.g., `import-wizard-view.mjs` `render()` L17–58); registration-key regex duplicated in three modules (`worker-service`, `workspace-api`, `import-wizard`); view and controller duplicate step-gating logic (source of P12-08); **P12-17 (P3)** documentation drift (DATASET_CORE status line; persona review on an older head). API.md and ERRORS.md are now complete for emitted codes ✅.
- **Disposition:** conditional.

### 6.17 Persona 17 — End-User Workflow Specialist — **62 · CONDITIONAL**
- **Journeys executed:** mouse (live), keyboard-only (local), restart, back-and-change source (downstream cleared ✅), unapplied edit (silently discarded ❌), network interruption (live: workspace locked with clear message, wizard reset to step 1 on recovery).
- **Findings:** beginners get no guidance on types; Excel users cannot express sheet/table/range (P12-05); quality engineers cannot mark order/subgroup (P12-20); a network blip discards wizard progress (P12-15, design choice to revisit); the import step does not summarise what would be imported.
- **Disposition:** conditional; fine for a demonstration, not yet a professional workflow.

---

## 7. Part B adversarial results (summary)

| Scenario | Result | Evidence |
|---|---|---|
| Return + immediate click | ✅ succeeds, 1 RPC | probe, live |
| Simultaneous / rapid focus-visibility-online | ✅ single verification | probe, live (1 RPC) |
| Network disconnect / reconnect | ✅ suspend / recover same epoch | probe, live |
| Authorization timeout | ✅ suspend | probe |
| Repeated transient failures | ✅ deadline not extended; expiry → worker-lost | probe |
| 401 / 403 | ✅ fail-closed revoke | probe |
| 500 / 502 / 503 / 504 | ✅ suspend | probe |
| 408 / 429 / 520 / 522 / 524 | ⚠️ revoke + destroy (P12-04) | probe |
| Malformed response | ✅ revoke | probe |
| Unexpected exception (TypeError) | ⚠️ suspend (P12-04) | probe |
| Role revoked during pending op / while suspended | ✅ revoke, result withheld | probes |
| Account switch / logout during registration | ✅ reject; no inheritance; ledger not inherited | probe |
| Recovery deadline expiry | ✅ worker-lost; no silent empty workspace | probe |
| Worker failure during suspension | ✅ worker-lost | probe |
| System clock back / forward | ❌ extended (P12-03) / ✅ early expiry | probes |
| Background-tab throttling | Unverified (analysis: expiry re-checked on every request) | — |
| Page refresh / closure / bfcache | ✅ pagehide disposes; bfcache restore reloads (unchanged code; previous live audit) | source |
| Cancellation: before auth / during auth / mid-normalization / after commit | ✅ / ✅ (waits for check, P12-10) / ✅ / ✅ committed truth | probes, Chrome worker |
| Cancellation: during suspension | ✅ outcome withheld as `AUTH_SUSPENDED`; reconcile via `registrationStatus` | probe |
| Cancellation: during worker timeout | ❌ whole workspace destroyed (P12-01) | probe |
| Partial datasets / orphaned metadata / usage drift / duplicate / reserved key after abort | none found | probe |
| Overlapping operations | ✅ `WORKER_BUSY` | probe |
| Unhandled promise rejections | none | probe |
| Key validation, conflicts (sync + cooperative), ledger capacity, status after delete | ✅ | probes |
| Wizard gates, invalidation, stale completions, lock at every stage, dispose | ✅ | probes |
| Malformed previews (16 shapes) | ✅ rejected; task remains recoverable | probe |
| Empty/duplicate headers, zero rows, HTML/Unicode | accepted (observation) | probe |
| Controller vs DOM rules | ⚠️ unapplied-change rule DOM-only (P12-08) | probe, browser |

---

## 8. Defect register

See `PYPLOT_PHASE_1_2_DEFECT_REGISTER.csv` (machine-readable, all fields). Summary:

| ID | Sev | Title | Deadline | Confidence |
|---|---|---|---|---|
| P12-01 | **P1** | Worker watchdog is total-duration; long legitimate import destroys the whole workspace | Before enabling imports (design before 1.3) | Confirmed |
| P12-02 | P2 | Ingestion requires main-thread normalized input; no worker-side parse pipeline | Before 1.3 parser code | Confirmed |
| P12-05 | P2 | Location contract cannot express workbook/sheet/table/name scope/range; single selection | Before 1.3 | Confirmed |
| P12-06 | P2 | Validation contract: counts only, no diagnostics, warnings never acknowledged | Before 1.3 (contract); enforce before activation | Confirmed |
| P12-07 | P2 | No registration orchestration: key not bound to normalized input; no reconcile UI | Before enabling imports | Confirmed (by design deferred) |
| P12-18 | P2 | Regression comparison can mask new failure causes and treats removed tests as resolved | Before 1.3 | Confirmed (inspection) |
| P12-19 | P2 | No full-data profile before type confirmation; preview may mislead | Before enabling imports | Probable |
| P12-03 | P3 | Grace deadline on wall clock | Before enabling imports | Confirmed |
| P12-04 | P3 | Transient status/exception classification too narrow/too broad | Before enabling imports | Confirmed |
| P12-08 | P3 | Unapplied-change gate exists only in DOM; edits silently lost | Before 1.3 | Confirmed |
| P12-09 | P3 | Cooperative yield overhead 1.5–3× in Chrome | 1.12 (or with P12-01) | Confirmed |
| P12-10 | P3 | Abort not observed while waiting for authorization | Before enabling imports | Confirmed |
| P12-11 | P3 | Silent new empty workspace after fail-closed revoke | Before enabling imports | Confirmed |
| P12-12 | P3 | Focus moved to wizard heading on page load | Package D (before activation) | Confirmed |
| P12-13 | P3 | Visual/UX issues across steps | Package D | Confirmed |
| P12-14 | P3 | Forced colours, target size, error association | Package D | Confirmed (automated + manual inspection) |
| P12-15 | P3 | Wizard draft discarded on transient suspension | Owner decision before activation | Confirmed |
| P12-16 | P3 | Legacy commands still dispatchable via binding | Before 1.3 | Confirmed |
| P12-17 | P3 | Documentation drift (status lines, review head) | Before merge | Confirmed |
| P12-20 | P3 | Configure lacks roles/unit/levels/temporal/parser options; `hasHeaders` undefined | Before 1.3 | Confirmed |
| P12-21 | P4 | Minor robustness (subscribe after dispose; duplicated key regex) | Later | Confirmed |
| G-01 | Gate | Live registered/premium/special/revoked/sign-out matrix | Before enabling imports | Unverified |
| G-02 | Gate | CI full regression comparison on final integrated head | Before merge | Partially met — CI success vs stale base; local integration run 0 added |

Counts: **P0 0 · P1 1 · P2 6 · P3 13 · P4 1** (+ 2 gates).

---

## 9. Scorecard

| Category | Weight | Score | Weighted |
|---|---:|---:|---:|
| Architecture and extensibility | 12 % | 72 | 8.64 |
| Security and authorization | 15 % | 74 | 11.10 |
| Data integrity and statistical foundations | 12 % | 78 | 9.36 |
| Reliability and cancellation | 12 % | 68 | 8.16 |
| Testing and quality assurance | 12 % | 72 | 8.64 |
| UI/UX and responsiveness | 8 % | 58 | 4.64 |
| Accessibility | 7 % | 66 | 4.62 |
| Performance and scalability | 8 % | 60 | 4.80 |
| Privacy and governance | 5 % | 80 | 4.00 |
| Maintainability and documentation | 5 % | 66 | 3.30 |
| Deployment readiness | 4 % | 70 | 2.80 |
| **Total** | **100 %** | | **70.1** |

Supporting evidence, deductions and required improvements per category are in `PYPLOT_PHASE_1_2_SCORECARD.json`. The previous independent audit scored Phase 1.1 at 72 on a different, unweighted scale; Phase 1.2 is not directly comparable. Relative to Phase 1.1, reliability, authorization resilience and test coverage improved; the score is held down by forward-looking ingestion architecture, UX maturity and unverified live denial.

---

## 10. Decisions

### Decision 1 — Phase 1.2 merge: **CONDITIONAL GO**
- **Evidence:** 88/88 native, 22/22 nav, browser smoke (local Chrome + CI Chromium/WebKit), 54 independent probes, live administrator checks, clean integration with `main`, imports provably disabled.
- **Conditions:** (a) update PR #439 with `main` (#438) and obtain green CI on the integrated head, including a completed full regression comparison with no added failures; (b) fix P12-17 documentation drift; (c) one approving review (branch protection) and owner approval.
- **Blocking defects:** none in code for a disabled shell.
- **Accepted limitations:** all P2/P3 items targeted at 1.3 or activation; client-only gate; synthetic data only.

### Decision 2 — Phase 1.3 development: **CONDITIONAL GO**
- May start after merge, **beginning with Package B** (P12-01 design, P12-02, P12-05, P12-06, P12-16, P12-18, P12-20). No parser code should be written against the current `register({input})`-only ingestion path or the single `{kind,label,sourceId}` location.

### Decision 3 — Actual user-data import activation: **NO-GO**
- **Blocking:** P12-01, P12-07, P12-19, G-01 (live denial matrix), parsers and parser security controls (Phase 1.3), plus P12-03/04/10/11 and CSP (P2-08).
- **Owner decisions required:** grace period length; whether wizard drafts survive suspension; transient status set; acceptable maximum import size/time.
- **Subsequent verification:** live matrix per `PYPLOT_PHASE_1_2_LIVE_AUTHORIZATION_MATRIX.md`, independent re-audit of the first parser PR, AT testing.
