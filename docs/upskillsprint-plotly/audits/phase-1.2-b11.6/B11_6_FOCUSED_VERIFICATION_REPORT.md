# B11.6 — Focused independent verification, remediation and acceptance (PR #439)

| Item | Value |
|---|---|
| PR head verified on GitHub | `3bc5e81e3f356a6883afe42a1d2b02979492721c` (38 commits, Draft) |
| Current main | `2f27b1ba5189473f1b07628f53dce32cff84ee7c` — ancestor of head, 0 commits behind |
| Previous independent audit | `090631d`, 68.5/100 (historical, not inherited) |
| Corrections made in this verification | `513f66f` (B11.6-01), `1a7b5f2` (C13-10), plus this documentation commit — **local only; not pushed** (see Blocker) |
| Fresh score | **72.6 / 100** (same ten dimensions and weights as 090631d; SCORECARD.json) |
| Date | 2026-12-05 |

## Verdicts

| Release gate | Verdict | Conditions and evidence |
|---|---|---|
| Phase 1.2 shell merge | **CONDITIONAL GO for `3bc5e81`** | Engineering gates pass at the exact head: G-02 run 47535760395 `accepted:true` against current main; all 14 other checks green; Chromium and WebKit 7/7 smoke groups. Remaining conditions are process gates the repository enforces or the owner holds: (1) one approving review (GitHub: "At least 1 approving review is required"); (2) owner visual acceptance and explicit merge authorization; (3) PR is still Draft. If the B11.6 corrective commits are pushed first, exact-head acceptance resets and every check, including G-02, must pass again on the new head. |
| Phase 1.3 parser development | **CONDITIONAL GO** (after merge) | Start only after the shell merge. C13-05, C13-06, C13-07, P12-02 transport design, P12-20 registry mapping and a parser threat model belong inside Phase 1.3 before parser code lands. |
| Real imports activation | **NO-GO** | G-01 live role matrix (deferred under Option B only until activation), C13-03, C13-04, P12-02/03/04/07/10/11/13/14/15/19 and manual assistive-technology review remain open. |

## Blocker: the corrective commits could not be pushed

The brief authorizes pushing in-scope corrections to `feature/pyplot-import-wizard`. Attaching the repository with push credentials was refused by this environment's permission check, and this sandbox has no other GitHub credential. I did not try to work around that (for example by committing through your signed-in browser). The three commits are delivered as a git bundle and a patch series. **Owner action:** push them (or grant push access) and then let all workflows rerun on the new head. Until then the PR head stays at `3bc5e81`, and the verdict above applies to that SHA.

## 1. Pinning and scope

`git ls-remote` returned `refs/pull/439/head = 3bc5e81` and `refs/heads/main = 2f27b1b`. `git merge-base --is-ancestor 2f27b1b 3bc5e81` is true, and `git rev-list --count 3bc5e81..2f27b1b` is 0. The diff `090631d..3bc5e81` touches 24 files:
- `scripts/pyplot-regression-compare.mjs` and its tests.
- One line in `pyplot/core/import-wizard-view.mjs` plus A10-03 tests.
- One argument in the regression workflow.
- Documentation and archived evidence.

No authorization, Supabase, Netlify edge, policy, upload or parser file changed. Scope matches the handoff, so this was a focused verification rather than a new 17-persona audit.

## 2. Findings and remediation

| ID | Finding | Verification | Correction / disposition |
|---|---|---|---|
| C13-01 | Comparator kept checkout roots in repository-root paths | Code reviewed: explicit roots, boundary checks, `file://` prefixes, fail-closed on missing or `/` roots. **Mutation check:** the 4 new tests fail against the 090631d comparator (4 of 12) and pass at head (12/12). Workflow passes `$RUNNER_TEMP/pyplot-base` and `$GITHUB_WORKSPACE`. | **Fixed (59a9c4f), verified.** |
| G-02 | Full regression on exact head vs current main | Run 47535760395 at `3bc5e81`: baseline 2f27b1b = current main; 3783 vs 3873 tests; 173/173 failures, all 173 existing; added/resolved/changed/missing/skipped 0; `accepted:true`. | **Passed at 3bc5e81.** Existing failures remain failures. |
| B11.6-01 (new, Minor) | Comparator silently accepted tests **introduced** as skip/todo, so "zero newly skipped tests" was not enforced | Reproduced: `compare([A pass],[A pass, B skip, C todo])` → `accepted:true` at 3bc5e81. Root cause: candidate-only leftovers were inspected only for `failed`. | **Fixed locally in 513f66f** (pushed to `skipped` with `baseline:null`) and covered by a new test that fails on the old code. Latent at 3bc5e81: the local candidate stream has 0 skip/todo events and the PR diff adds no `.skip`/`.todo`. |
| C13-10 (Info) | Benchmark JSON records only `GITHUB_SHA`, which is null locally and the synthetic merge commit on PR runs | Confirmed in both scripts; core/browser workflows check out the merge ref. | **Fixed locally in 1a7b5f2.** New `scripts/pyplot-benchmark-revision.mjs` records the measured commit (`git rev-parse HEAD`), PR head/base (new workflow env) and a dirty flag; unknown values stay null. 4 tests; the wiring test fails on the old scripts. |
| A10-03 | Preview/validation failure recovery | Four real-controller tests pass (11/11 in file). **Mutation check:** reverting the one-line feedback guard fails both revocation tests. Covers abort, cleared pending, retry, sibling preservation, disabled import, revoked stale completion and feedback. No parser hooks or authorization changes. | **Fixed (da7d456), verified.** |
| C13-02 / P12-17 | Records reconciliation | Acceptance record, tracker, DATASET_CORE status, plan and PR body agree on HOLD / 62048ac evidence; they still describe G-02 as in progress (written before #40 finished). | **Updated in this commit** with the G-02 result and B11.6 findings. PR description text supplied (cannot be edited from here). |
| B11.4 | Archive integrity | All 14 archived originals are byte-identical to the source ZIPs (SHA-256 and git blob match the manifest; ZIP SHA-256 values match; CRC pass). Diff scan found no e-mail addresses, keys or tokens. Full ZIPs, raw logs and signed-in screenshots are correctly not public. | **Verified.** Private durable retention still open (owner). |
| B11.6-02 (Info) | Local comparison flagged 1 added + 1 changed | Both follow the gitignored generated directory `engineering-tools/grade-specification-lookup/`. In isolated runs main and head are identical when it is present (1 fail) and when absent (2 fails). CI uses fresh checkouts and is unaffected. | Pre-existing (extends C13-09). Not PR-attributable. |
| B11.6-03 (Info) | One independent watchdog probe failed once under CPU contention | Probe uses a 400 ms idle budget; 3 of 4 reruns pass; `worker-client.mjs` unchanged since 090631d. | Probe calibration, not product. |

Straightforward items I deliberately did **not** change, to stay inside agreed scope:
- **C13-03 and C13-04** change activation behaviour and error contracts.
- **P12-03** sits in the authorization state machine; the tracker keeps it for an owner decision.
- **C13-05/06/07** are Phase 1.3 contract work.

## 3. Exact-head test evidence (3bc5e81)

| Check | Result |
|---|---|
| PyPlot native (local) | **154/154**, 0 skipped |
| Navigation (local) | **11/11** |
| Comparator tests (local) | 12/12 at 3bc5e81; 13/13 + 4 revision tests at 1a7b5f2 |
| Close-out probes (local) | 23/23 on idle CPU at 1a7b5f2; 22/23 once while a full suite ran on the other core (B11.6-03) |
| Chromium smoke (local, Chrome 158) | exit 0, 7 groups |
| CI at 3bc5e81 | PyPlot core #71, browser smoke #44 (browser-smoke: **7 chromium + 7 webkit** groups; browser-benchmark), full regression #40 **accepted**, Individual tool access (permissions, chromium, webkit), Exam access foundation, Excel Formula Sprint, Material checker, Smart lesson search, Stateless test bank, Netlify deploy preview, header and redirect rules — all success; "Pages changed" neutral |
| Live preview (deploy-preview-439, commit 3bc5e81, owner's administrator session) | Wizard visible, initial focus on `BODY`, 0 file inputs, synthetic walk reaches **6. Import** with Next disabled and "No dataset has been registered" |
| Benchmarks (local, clean worktree at 1a7b5f2; pyplot/ identical to 3bc5e81) | Core: 5M cells registered in 898 ms (250k×20) and 1,605 ms (500k×10), `processMaxRSS` 270/449 MB, projection above the cap returns `OUTPUT_LIMIT`. Chromium 158: 5M registration 4,058/4,985 ms; main-thread clone 144/190 ms; max timer gap 146/192 ms; cancellation ≤4 ms; workspace preserved. Both JSONs now record `commit: 1a7b5f2…, dirty: false` (C13-10 fix working). Worker and process peak memory still unmeasured; single runs. CI browser-benchmark job also green at 3bc5e81 |

The live roles beyond the owner's administrator session were not exercised. G-01 is deferred under Option B. No manual assistive-technology test was performed.

## 4. Scoring

The method and weights are unchanged from 090631d. Changed dimensions:
- **Verification evidence and CI: 5.0 → 7.5.** G-02 is now accepted and both browser engines are green. Not higher, because of B11.6-01 and the unpushed fixes.
- **Documentation: 6.0 → 7.0.** The records are reconciled and the archive is byte-verified. Some records still describe G-02 as running.

Every other dimension is unchanged, because no related code changed. Result: **72.6/100**.
