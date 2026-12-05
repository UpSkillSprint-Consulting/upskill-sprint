# PyPlot Phase 1.2 — Close-out Independent Re-audit (PR #439)

| Item | Value |
|---|---|
| Pull request | UpSkillSprint-Consulting/upskill-sprint #439 (Draft, open, 30 commits) |
| Head reviewed | `090631dfb0188d0052efd81277b83dec3bfd62ee` |
| Base / current main | `2f27b1ba5189473f1b07628f53dce32cff84ee7c` (unchanged since preparation; ancestor of head) |
| Previous independent audit | `4788d94` (score 70.1 — historical, not inherited) |
| Prior internally tested head | `de86da5` (not cited as fresh verification) |
| Diff vs main | 69 files, +3,492 / −130 |
| Date | 2026-12-05 |
| Fresh score | **68.5 / 100** (see SCORECARD.json) |

## Verdicts

| Decision | Verdict | Reason |
|---|---|---|
| Phase 1.2 shell merge | **NO-GO at 090631d** | Required check *PyPlot full regression comparison* fails at this head (CI #32, run 47496019235). The failure is a comparator defect (C13-01), not a product regression, but a required check is unresolved and must not be accepted by override. Becomes CONDITIONAL GO once the comparator is fixed and the comparison passes on the exact merge head. |
| Phase 1.3 parser development | **CONDITIONAL GO** (after merge) | Contracts, controller gates and worker isolation are sound. Fix C13-01 first; resolve C13-05/06/07 and the P12-02 direct-transport design inside Phase 1.3. |
| Real imports activation | **NO-GO** | G-01 live role matrix not performed (deferred under Option B), P12-02 direct ingestion open, P12-03/04/07/10/11/13/14/15/19 open, C13-03 (demo-scope readiness) open, no manual assistive-technology test. |

Restrictions observed: nothing merged, pushed, published, deployed or enabled; no authorization, Supabase or account changes; no credentials entered; no CI artifacts downloaded (read from job logs in the owner's signed-in Chrome, read-only).

## 1. Revision pinning and scope

- PR head on GitHub = `090631d`; every latest CI run is titled `@090631d`. Main tip on GitHub = `2f27b1b` (same as at preparation). `git merge-base --is-ancestor 2f27b1b 090631d` → true. The CI comparison job printed `baseline=2f27b1b… candidate=090631d… current_main=2f27b1b…`.
- Changed files outside `pyplot/`, PyPlot tests and PyPlot docs: three PyPlot workflows and `package.json` (scripts only). No change to Supabase, migrations, Netlify edge/auth functions, `_headers`, `_redirects` or access policy files.
- Added lines in `pyplot/` contain no `fetch`, XHR, `sendBeacon`, WebSocket, `FormData`, file input, `FileReader`, file-picker or spreadsheet-parser library. The only `xlsx` references are the synthetic `Demo_Workbook.xlsx` descriptor (`size 0`, zero fingerprint) and the accepted-format list.
- Wizard API exposes `importsEnabled:false`; `next()` at the import step throws; Chrome keyboard walk ends at "6. Import" with the button disabled ("Import disabled").
- Option B: the tracker lists G-01 (live non-admin denial and lifecycle matrix) as "C before activation — Unverified". This defers the live role matrix only until before activation; it is not a merge condition. Confirmed.

## 2. Test and CI evidence (fresh at 090631d)

| Check | Where | Result |
|---|---|---|
| PyPlot native suite (`tests/pyplot-*.test.js`) | local | **146/146 pass** |
| Navigation (`tests/site-nav.test.js`) | local | **11/11 pass** |
| Close-out probes (this audit, 23 tests) | local | **23/23 pass** (incl. 1 `[DEFECT]` P12-03 still present, 5 `[OBSERVE]`) |
| Prior-audit probes re-run at head | local | 50/54; the 4 "failures" are probes asserting defects that are now fixed (P12-01, P12-06, subscribe-after-dispose, N-05) — expected flips |
| Chromium smoke (local Chrome 158, simulated roles) | local | exit 0, all four groups pass |
| WebKit smoke | CI only | *PyPlot browser smoke* #36 success (installs chromium + webkit). Not reproduced locally — no WebKit in this sandbox |
| Core / browser benchmarks | local | pass (section 5) |
| PyPlot core validation #63, browser smoke #36, 6 other workflows, Netlify preview | CI | success |
| **PyPlot full regression comparison #32** (run 47496019235) | CI | **FAILURE** — and #31 at the previous head also failed |

### 2.1 Raw CI full comparison (read from job 145599195937 log)

`baselineTests 3783, candidateTests 3865, baselineFailures 173, candidateFailures 173, added 0, resolved 0, missing 0, skipped 0, changed 96 (19 files), accepted false`.

All 96 "changed" entries are identical once the two checkout roots (`/home/runner/work/_temp/pyplot-base` and `/home/runner/work/upskill-sprint/upskill-sprint`) are replaced by one token. Every changed cause is an `ENOENT` for a file at the repository root (e.g. `test-bank-phase2-quality-assurance.js`). Root cause: `normalize()` at `scripts/pyplot-regression-compare.mjs:8` strips a checkout prefix only when it precedes `tests|scripts|pyplot|netlify|node_modules/`. Reproduced in `evidence/comparator-normalize-repro.txt`. This is **C13-01 (Blocker for merge)** and means P12-18 is implemented but defective (it now over-reports), and G-02 has never passed at any head.

### 2.2 Independent local full comparison (path-normalized)

Both revisions run with `node --test --test-concurrency=2` in separate worktrees on the same machine; comparison by nested test identity and multiplicity, causes normalized for checkout root and line/column (`tools/tapcompare2.py`).

| | main 2f27b1b | head 090631d |
|---|---|---|
| Tests / fail | 3,783 / 172 | 3,857 / 175 |

- Changed causes: **0**. Resolved: 0.
- Added: 1 — `links between the tool and the guide point at real files` (`tests/steel-phase-workflow.test.js:351`). It also failed on **main** in an earlier run at the same SHA and depends on an untracked generated directory; it passes in isolation at head (50/50). Pre-existing order-dependent flake (C13-09), not a PR regression.
- New failing identities: 2 file-level `SIGKILL` (memory-cgroup OOM; `dmesg` confirms) for `test-bank-pmp-bank2` and `test-bank-current-attempt-review`, which dropped 10 subtests ("missing in candidate"). Both files pass in isolation at head (5/5, 31/31) and every one of the 10 missing subtests is `ok` there. Neither file is touched by the PR. Recorded as C13-08 (test-infra risk).
- Conclusion: **no regression attributable to PR #439** in local evidence, and pre-existing failures were not counted as green. This does not substitute for the required CI check.

## 3. Seventeen personas

Severity: Blocker / Major / Minor / Info. Gate: Merge / Phase 1.3 / Activation. Full register in `DEFECT_REGISTER.csv`.

| # | Persona | Assessment at 090631d | Findings (gate) |
|---|---|---|---|
| 1 | Chief architect | Boundaries are now explicit: worker-owned registry; operation allowlist (`workspace-operations.mjs`) enforced in binding **and** worker entry; versioned source/configuration/diagnostics contracts; isolated preparation supervisor with no registry access. Direct ingestion transport still absent. | P12-02 (Activation; design before parser transport) |
| 2 | Security / authorization | No policy, Supabase, auth or upload change. Legacy and arbitrary operations rejected before RPC (probe 7) and at the worker (`UNKNOWN_OPERATION`, probe 8). Teardown on simulated revocation hides the wizard, state `denied`, no page errors. Grace uses `Date.now()` (`session.mjs:32,45,49`). Live roles not tested. | P12-03 (Activation), G-01 (Activation) |
| 3 | Privacy / data protection | Synthetic data only; no network sink in new code; drafts cleared on lock/dispose (probe 20). | none new |
| 4 | Front-end engineer | View guards `disposed/visible/panel.contains`, focus only on change or when inside panel; initial load leaves focus on `BODY`. No console/page errors in 8 configurations. | A10-03 UI recovery path not independently exercised (Merge, Minor) |
| 5 | Worker / concurrency | Progress-aware watchdog verified: steady progress keeps a registration alive beyond idle timeout; absolute budget cancels cooperatively and **preserves the workspace**; unresponsive worker → `WORKER_LOST` after idle + grace; spoofed (non-increasing / changed-total) progress ignored. Watchdog cancel is reported as `ABORTED`. Supervisor accepts sequence-only heartbeats. | C13-04 (Activation), C13-07 (Phase 1.3) |
| 6 | Performance | 5M-cell cap and projection `OUTPUT_LIMIT` verified in Node and Chromium. Chromium 5M registration 3.9–4.4 s with 134–203 ms main-thread clone and timer gaps. Progress-free tail at 500k×10 ≈ 132 ms — far below the 30 s idle default. | P12-02, P12-09 |
| 7 | Accessibility | 48 axe-core 4.14.1 scans (light/dark × 320, 640@200 %, 768, 1280 × 6 steps): 0 violations, 0 incomplete. Keyboard-only: 74 Tab presses reach step 6. Forced colors: selected card not distinct. Checkbox target 212×17 px. **No manual screen-reader or switch testing performed.** | P12-14 (Activation) |
| 8 | UX designer | No horizontal overflow at any width; light/dark parity. Configure step is 2,610 px tall at 320 px — heavy for mobile. Dirty-state feedback text is clear. | P12-13 (Activation) |
| 9 | QA lead | Dirty gate, per-location acknowledgement, acknowledgement invalidation on revalidate/reconfigure, stale/cancelled/locked token rejection, selection-change draft retention, fingerprint reset, malformed descriptors — all verified (probes 9–14, 16, 18, 20). | C13-08 OOM risk (test infra) |
| 10 | CI / release engineer | Required comparison fails at head; baseline freshness and ancestry checks in the workflow are good. Concurrency 2 adds OOM exposure. | **C13-01 (Merge, Blocker)**, C13-08 |
| 11 | SRE / operations | Workspace survives timeouts; `ABORTED` hides timeout cause from telemetry; benchmark JSON `commit` is null outside CI. | C13-04, C13-10 |
| 12 | Data engineer (ingestion) | Source v1 with SHA-256 fingerprint; 1–32 selections; identity = source + selector. Worksheet names trimmed; Excel-illegal characters accepted. Configuration accepts `subgroupId` pointing at a non-subgroup column and a text ordering column. | C13-05, C13-06 (Phase 1.3) |
| 13 | Quality-statistics domain | Diagnostics bounded (≤200 entries, ≤100k text, ≤5M occurrences, omitted counts). `validationReady` accepts `scope:'demo'` — activation must require `full`. | **C13-03 (Activation, Major)** |
| 14 | Technical writer | Contract docs match code. Tracker still marks P12-12 Open (fixed) and cites an old G-02 run; DATASET_CORE status cites 4788d94/237b1b6 and "full regression pending". | C13-02, A10-05 (Merge, Minor) |
| 15 | Maintainability reviewer | Contracts frozen and small; subscribe-after-dispose now throws. Duplicated regex items in P12-21 remain. | P12-21 (Later) |
| 16 | Product owner | Shell is demo-only and clearly labelled; nothing reaches real data. Merge value is real once evidence is clean. | — |
| 17 | Compliance / evidence integrity | Every claim pinned to `090631d`; simulated roles labelled; CI read from logs, not artifacts; screenshots and raw TAP included. Original 4788d94 ZIP not available — prior archive incomplete, as the handoff states. | — |

### Scenario coverage requested by the handoff

| Scenario | Result | Evidence |
|---|---|---|
| Stale events | Late completions after cancel/lock rejected; reports for another location rejected; late supervisor success discarded | probes 12, 20, 21 |
| Dirty state | Next/back/restart/activate refused while dirty; invalid apply stays dirty; browser shows "Apply or discard changes before leaving this step" | probe 9; browser teardown |
| Warning acknowledgement | Per location; invalidated by revalidation and reconfiguration; omitted errors block | probes 10, 11 |
| All locations | 5 descriptors walked through every stage independently (controller + Chrome) | probe 10; browser walk |
| Invalid configuration | 20 malformed cases rejected (specification limits, decimals, temporal zone, duplicate/invalid ids, unknown keys, roles, levels, missing tokens, parser delimiter); gaps in C13-06 | probes 16, 17 |
| Cancellation | User and watchdog cancel preserve workspace; unresponsive worker terminated | probes 2–4 |
| Teardown | Lock/dispose clear drafts; simulated revocation hides wizard | probe 20; browser teardown |
| Preview desktop/mobile, light/dark | 48 screenshots + live desktop light/dark on the admin preview | `browser-audit/screens/`, `screenshots/` |

## 4. Benchmarks (B9.7)

**Measured latency** (local, Intel Xeon 2.1 GHz, 8 GB; one run each — no variance estimate):

| Cells | Node registration | Chromium registration | Chromium clone dispatch (main thread) | Max main-thread timer gap | Projection |
|---|---|---|---|---|---|
| 2M (100k×20) | 239 ms | 1,460 ms | 34 ms | 35 ms | passed (53 ms) |
| 5M (250k×20) | 710 ms | 3,879 ms | 200 ms | 203 ms | **OUTPUT_LIMIT verified** |
| 5M (500k×10) | 1,064 ms | 4,442 ms | 134 ms | 135 ms | **OUTPUT_LIMIT verified** |

Cancellation 3–9 ms; workspace preserved in every case.

**Coarse memory**: Node `process.maxRSS` 270 MB / 451 MB at the two 5M shapes; Chromium values are the page's `performance.memory` JS heap (28 MB / 45 MB used) and explicitly *not* worker or process peak.
**Unmeasured**: worker peak memory and total browser process memory. No claim is made about them.
**Bounds**: `DEFAULT_LIMITS` = 500k rows, 2,000 columns, 5M cells; `DATASET_LIMIT` enforced at `dataset.mjs:142`; workspace limit 10M cells. Projection above the output cap returns `OUTPUT_LIMIT`.
**Direct ingestion remains open** (P12-02): the 134–203 ms main-thread clone at 5M is the current cost.

## 5. Limitations

No live non-admin or multi-role testing (simulated provider only; Option B). No manual assistive-technology testing; automated axe and keyboard checks only, which do not certify accessibility. WebKit evidence is the CI pass only. Benchmarks are single runs on a shared sandbox. CI artifacts were not downloaded (permission not requested); the comparison was read from the job log. GitHub API was not available to this sandbox.

## 6. What closes the merge gate

1. Fix `normalize()` to replace both checkout roots explicitly (or make paths repo-relative before hashing) and add a unit test with two different roots and a repository-root `ENOENT`.
2. Rerun *PyPlot full regression comparison* on the exact merge head against current main; require added 0, changed 0, missing 0.
3. Refresh the tracker and DATASET_CORE status to the merge head (C13-02).
