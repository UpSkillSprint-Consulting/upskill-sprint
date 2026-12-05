# Phase 1.2 final acceptance record — PR #439

## Current decision
**HOLD — NOT APPROVED TO MERGE.** This record reconciles B11.5 documentation against evidence observed on 62048ac154b530bc39709dc908d4c48a5caf1431 (pre-documentation head), with main 2f27b1ba5189473f1b07628f53dce32cff84ee7c, verified zero commits behind. New documentation commits require their own exact-head checks. This is not a new independent score or an approval.

| Decision | Status |
|---|---|
| Phase 1.2 shell | HOLD pending G-02, focused independent verification, required review and owner approval |
| Phase 1.3 parser development | Conditional only after approved merge; resolve C13-05/06/07 and P12-02 transport design in phase |
| Real imports | NO-GO; administrator-only synthetic shell remains disabled for actual registration |

## Evidence by exact revision
| Revision | Evidence | Result |
|---|---|---|
| 4788d94 | Earlier independent audit | 70.1/100 historical |
| 090631d | Independent close-out re-audit | 68.5/100; 146 native, 11 navigation, 23 probes, Chromium local and WebKit CI pass; 48 axe scans zero violations; G-02 failed |
| 59a9c4f | C13-01 explicit checkout-root normalization | Implemented; four focused tests later passed |
| da7d456 | A10-03 recovery tests/late feedback guard | 154 native, 11 navigation, both browsers, benchmark jobs passed; G-02 not accepted at inspection |
| 62048ac | Archive and checksum index | 154 native and 11 navigation, all four A10-03 and four C13-01 new tests passed in core run 47535217921; browser workflow 47535217645 passed; full comparison 47535218229 in_progress at inspection |

On the audited 090631d, G-02 reported baseline/candidate failures 173/173, added/resolved/missing/skipped zero, 96 changed causes in 19 files, accepted false. Independent review traced all 96 to checkout paths in root-level ENOENT messages. A fix is not acceptance until the comparator passes on the exact proposed merge SHA against current main. No threshold relaxation, missing-test waiver, or treating pre-existing failures as passing. Historical local OOM and flaky test discrepancies remain documented.

## B11 package checklist
| Step | State | Evidence / next action |
|---|---|---|
| B11.1 | Automated verification complete | C13-01 correction and four tests passed; G-02 separate |
| B11.2 | Automated verification complete | Four A10-03 tests passed, including simulated revocation in both recovery paths |
| B11.3 | Open | Require complete current-main regression and all required checks on exact merge head |
| B11.4 | Public-safe archive complete; private archive retention open | 14 exact original files (12 close-out, 2 historical); ZIP integrity and 84/84 close-out checksums verified; full ZIPs not public |
| B11.5 | Documentation reconciled by this commit | Current decision record, tracker, core status, plan, audit index and focused handoff aligned; PR description separately updated |
| B11.6 | Open | Focused independent verification of C13-01, C13-02, A10-03, evidence integrity and exact-head CI |
| B11.7 | Open | Required approving review, owner visual acceptance and explicit merge authorization |

## G-02 release checklist (all mandatory)
- [ ] Current main SHA is the tested baseline and ancestor of exact proposed merge head, zero behind.
- [ ] All required workflows/checks on proposed merge head complete and successful; preview corresponds to candidate.
- [ ] Comparator reports added=[], changed=[], missing=[], skipped=[], accepted=true; retain existing failure identities and raw evidence privately.
- [ ] Independent reviewer confirms corrections and approves shell merge conditionally or unconditionally within scope.
- [ ] Required approving review and owner visual acceptance/explicit merge authorization recorded.

## Remaining activation and later gates
C13-03 full-scope validation, C13-04 timeout distinction, C13-05 sheet names, C13-06 configuration cross-reference, C13-07 meaningful child progress, C13-08 OOM infrastructure, C13-09 pre-existing flake, C13-10 benchmark revision, and applicable P12-02/03/04/07/09/10/11/13/14/15/19/20/21 remain tracked. Manual assistive-technology review, live role matrix G-01 (Option B defers only to before activation), parser threat model, full validation, actual file lifecycle, metadata mapping and owner activation approval remain open. No real imports, policy changes, public release or production merge.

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
