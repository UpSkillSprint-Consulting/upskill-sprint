# B11.6 focused independent verification — PR #439

Repository: UpSkillSprint-Consulting/upskill-sprint; branch feature/pyplot-import-wizard; PR https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/439. Prior independent audit: 090631dfb0188d0052efd81277b83dec3bfd62ee (68.5/100). Pre-documentation evidence head 62048ac154b530bc39709dc908d4c48a5caf1431, main 2f27b1ba5189473f1b07628f53dce32cff84ee7c. Pin the actual current proposed merge SHA on arrival; do not assume it is 62048ac. This is a focused re-verification, not another 17-persona audit unless changed scope or new findings justify it. Do not merge, deploy, publish, enable imports, change access policies or create accounts.

## Read first
- FINAL_ACCEPTANCE_RECORD.md
- PHASE_1_2_REMEDIATION_TRACKER.md and DATASET_CORE.md
- audits/phase-1.2-closeout/PHASE_1_2_CLOSEOUT_INDEPENDENT_REAUDIT.md, EXECUTIVE_SUMMARY.md, DEFECT_REGISTER.csv, SCORECARD.json and ARCHIVE_MANIFEST.json
- Original comparator repro source/output and CI observations in audits/phase-1.2-closeout/
- Original full archives in owner conversation if private evidence access is needed. Do not publish raw logs or authenticated screenshots.

## Required focused verification
1. Pin current head and current main; confirm zero behind and main ancestry. Compare diff from 090631d to proposed merge head. Verify that changes concern comparator, A10-03 recovery, and documentation/evidence only; expand review if scope differs.
2. C13-01: inspect scripts/pyplot-regression-compare.mjs and workflow root arguments. Reproduce the original root-level ENOENT case and demonstrate that normalized identical errors match. Confirm genuinely different root-relative filenames, unrelated absolute paths, prefix lookalikes, different codes/messages/nested causes, new failure identities, missing/skipped tests and incomplete streams still block acceptance. Run comparator unit tests. No gate waiver.
3. G-02: read exact-current-head completed comparison artifact or logs; confirm baseline=current main, candidate=proposed merge head, added=0, changed=0, missing=0, skipped=0, accepted=true. Record both terminal counts, failures, existingCount and resolved; existing failures remain failures. If running, missing, stale, or red, report HOLD/NO-GO, never substitute prior results. Reproduce unexpected discrepancies without changing thresholds.
4. A10-03: inspect real controller/view recovery injection tests, run all four; verify abort and cleared pending state, retry, sibling configuration/validation preservation, disabled import, revocation blocks stale completion and feedback. Confirm no new parser hooks or authorization changes.
5. C13-02 and archive: verify current acceptance record, PR description, tracker and core status align. Verify public-safe original files against ARCHIVE_MANIFEST.json. Both original ZIPs CRC checked and closeout 84/84 manifest entries verified internally; private full retention still outstanding. Do not imply a complete public mirror or independently verified original audit beyond evidence.
6. Verify exact-head native, navigation, Chromium/WebKit smoke and benchmark workflows and all other required checks, and inspect actual preview status. If live roles or manual AT unavailable, record the limitation. Owner Option B defers live role matrix only before activation.
7. Issue separate shell merge, Phase 1.3 and actual import verdicts, exact head/base, raw counts, findings/gates and explicit recommendation. Keep prior 68.5/100 historical at 090631d; if scoring again, state independent method and scope, do not inherit score. No approval if G-02 remains unresolved.

## Current observed evidence
Core 47535217921: 154 native, 11 nav, 4 comparator tests and 4 A10-03 tests passed at 62048ac. Browser 47535217645 passed. Full comparison 47535218229 in_progress at inspection. These are not proof for a later documentation commit. Use the proposed merge head's runs.

## Open gates
No real imports; C13-03/04, P12-02/03/04/07/10/11/13/14/15/19 and other activation findings remain. C13-05/06/07 and direct transport design belong in Phase 1.3. C13-08/09/10 remain tracked. Manual assistive technology and live role matrix outstanding. Required approving review, owner visual acceptance and explicit merge authorization separate from engineering recommendation.
