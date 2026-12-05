# Phase 1.2 final acceptance record — PR #439

## Current decision
**HOLD — NOT YET AUTHORIZED TO MERGE; engineering gates passed at 3bc5e81.** B11.6 focused independent verification (2026-12-05) pinned PR head 3bc5e81e3f356a6883afe42a1d2b02979492721c and main 2f27b1ba5189473f1b07628f53dce32cff84ee7c (ancestor, zero behind). G-02 run 47535760395 accepted the exact head. B11.6 also produced two corrective commits (513f66f, 1a7b5f2) and this record; if they are pushed, exact-head acceptance resets and all checks must pass again on the new head.

| Decision | Status |
|---|---|
| Phase 1.2 shell | CONDITIONAL GO for an exact head whose required checks, including G-02 accepted:true, all pass; conditions: one approving review, owner visual acceptance and explicit merge authorization; PR leaves Draft |
| Phase 1.3 parser development | CONDITIONAL GO after approved merge; resolve C13-05/06/07, P12-02 transport design, P12-20 mapping and parser threat model inside the phase |
| Real imports | NO-GO; administrator-only synthetic shell remains disabled for actual registration |

## Evidence by exact revision
| Revision | Evidence | Result |
|---|---|---|
| 4788d94 | Earlier independent audit | 70.1/100 historical |
| 090631d | Independent close-out re-audit | 68.5/100; 146 native, 11 navigation, 23 probes, Chromium local and WebKit CI pass; 48 axe scans zero violations; G-02 failed |
| 59a9c4f | C13-01 explicit checkout-root normalization | Implemented; four focused tests later passed |
| da7d456 | A10-03 recovery tests/late feedback guard | 154 native, 11 navigation, both browsers, benchmark jobs passed; G-02 not accepted at inspection |
| 3bc5e81 | B11.6 focused independent verification | G-02 run 47535760395: baseline 2f27b1b, 3783 vs 3873 tests, 173/173 existing failures, added/resolved/changed/missing/skipped 0, accepted:true; core #71, browser smoke #44 (7 Chromium + 7 WebKit groups), all other checks green; local 154 native, 11 navigation; 72.6/100 |
| 513f66f, 1a7b5f2 (proposed) | B11.6 corrections | B11.6-01 comparator rejects tests introduced as skip/todo; C13-10 benchmark revision record; native 159/159 locally; exact-head CI required after push |
| 62048ac | Archive and checksum index | 154 native and 11 navigation, all four A10-03 and four C13-01 new tests passed in core run 47535217921; browser workflow 47535217645 passed; full comparison 47535218229 in_progress at inspection |

On the audited 090631d, G-02 reported baseline/candidate failures 173/173, added/resolved/missing/skipped zero, 96 changed causes in 19 files, accepted false. Independent review traced all 96 to checkout paths in root-level ENOENT messages. A fix is not acceptance until the comparator passes on the exact proposed merge SHA against current main. No threshold relaxation, missing-test waiver, or treating pre-existing failures as passing. Historical local OOM and flaky test discrepancies remain documented.

## B11 package checklist
| Step | State | Evidence / next action |
|---|---|---|
| B11.1 | Automated verification complete | C13-01 correction and four tests passed; G-02 separate |
| B11.2 | Automated verification complete | Four A10-03 tests passed, including simulated revocation in both recovery paths |
| B11.3 | Passed at 3bc5e81 | G-02 run 47535760395 accepted:true; repeat on any later head |
| B11.4 | Public-safe archive complete; private archive retention open | 14 exact original files (12 close-out, 2 historical); ZIP integrity and 84/84 close-out checksums verified; full ZIPs not public |
| B11.5 | Documentation reconciled by this commit | Current decision record, tracker, core status, plan, audit index and focused handoff aligned; PR description separately updated |
| B11.6 | Complete (focused verification) | audits/phase-1.2-b11.6/; corrections 513f66f, 1a7b5f2 pending push and exact-head CI |
| B11.7 | Open | Required approving review, owner visual acceptance and explicit merge authorization |

## G-02 release checklist (all mandatory)
- [x] (3bc5e81) Current main SHA is the tested baseline and ancestor of exact proposed merge head, zero behind.
- [x] (3bc5e81) All required workflows/checks on proposed merge head complete and successful; preview corresponds to candidate.
- [x] (3bc5e81) Comparator reports added=[], changed=[], missing=[], skipped=[], accepted=true; retain existing failure identities and raw evidence privately.
- [x] (B11.6) Independent reviewer confirms corrections and approves shell merge conditionally or unconditionally within scope.
- [ ] Required approving review and owner visual acceptance/explicit merge authorization recorded.

## Remaining activation and later gates
C13-03 full-scope validation, C13-04 timeout distinction, C13-05 sheet names, C13-06 configuration cross-reference, C13-07 meaningful child progress, C13-08 OOM infrastructure, C13-09 pre-existing flake (see also B11.6-02), and applicable P12-02/03/04/07/09/10/11/13/14/15/19/20/21 remain tracked. Manual assistive-technology review, live role matrix G-01 (Option B defers only to before activation), parser threat model, full validation, actual file lifecycle, metadata mapping and owner activation approval remain open. No real imports, policy changes, public release or production merge.

## Source evidence
- [Original independent close-out report](audits/phase-1.2-closeout/PHASE_1_2_CLOSEOUT_INDEPENDENT_REAUDIT.md)
- [Original scorecard](audits/phase-1.2-closeout/SCORECARD.json)
- [Original defect register](audits/phase-1.2-closeout/DEFECT_REGISTER.csv)
- [Archive manifest](audits/phase-1.2-closeout/ARCHIVE_MANIFEST.json)
- [Core run 47535217921](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47535217921)
- [Browser run 47535217645](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47535217645)
- [Regression run 47535218229](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47535218229)
- [Focused independent handoff](INDEPENDENT_REVIEW_HANDOFF.md)

Original audit ZIPs are available in the owner conversation and checksum-identified in the manifest. Raw logs contain personal information; full archives and signed-in screenshots were deliberately not published in the public repository. Private durable full-evidence retention remains open; original reports are immutable evidence, not rewritten to reflect later findings.

Checked items apply to 3bc5e81 only. Any new head, including one carrying the B11.6 corrections, must re-satisfy every item.
