# Phase 1.2 final internal persona review — PR 439

Reviewed functional candidate: de86da5017819282bdd989c6355ed782fb5317d5. Integrated main: 2f27b1ba5189473f1b07628f53dce32cff84ee7c (verified ancestor; zero behind). Scope: administrator-only synthetic demonstration, not production imports. This is an internal source and CI evidence assessment by the implementation assistant, not independent certification. Corrections in the accompanying commit require fresh CI.

Evidence: core run 47494840722 (144/144 native, 11/11 navigation, six benchmark cases); browser run 47494840583 (Chromium and WebKit smoke, B9.1/B9.2/B9.5/B9.6, twelve benchmark cases). Full comparison 47494840579 running at review. Other completed workflows green; Netlify preview status success, not an independent visual inspection. No live role matrix or manual screen-reader testing performed in this review.

| Persona | Finding / evidence | Disposition |
|---|---|---|
| 1 Software architect | Separate controller/view/contracts; nested supervisor verified with real synthetic child; parent registry preserved | Shell acceptable; actual authorized parser orchestration and direct transport P12-01/02 remain open before activation |
| 2 Frontend engineer | Source review: obsolete detached buttons/radios/pickers could still invoke actions; focus-loss callback race previously fixed | Guard detached actions in closeout patch; retest |
| 3 Backend/database engineer | Changed-file comparison shows no database migration/policy edits; simulated role denial/account switch passed | Live role matrix G-01 deferred under owner Option B, mandatory before activation |
| 4 Data engineer | Versioned source descriptors and per-location drafts, five synthetic Excel selectors | Real fingerprint/discovery, named range semantics and parser adapters pending |
| 5 Data scientist | Explicit type/role/unit metadata; no conversion, inference or full profile | P12-19 and registry mapping before activation |
| 6 Applied statistician | Demo validation distinguishes scope, errors and warnings; UI could leave pending task after validation exception | Cancel failed UI task in closeout patch; full-data validation and temporal checks remain open |
| 7 Quality engineer | Explicit LSL/USL/target; subgroup and stage distinct; ordering is metadata; cancellation ledger verified | No implied control limits or real process validation; mapping/traceability acceptance before activation |
| 8 UI/UX designer | Browser responsive and multi-location workflow passed; collapsible configuration controls | Actual visual review of latest preview, compact mobile UX and JSON-array usability remain outstanding |
| 9 Accessibility specialist | Explicit accessible labels and browser keyboard/contrast passed; initial authorization render steals focus by source inspection | Preserve initial focus in closeout patch; manual AT/zoom/forced colors outstanding |
| 10 Cybersecurity specialist | 13 rejected operations at both transport boundaries in both engines; simulated revocation passed | Static worker modules not auth credentials; parser security and live access matrix required |
| 11 Privacy/governance specialist | Lock clears drafts; no file bytes or persistence; same-user temporary recovery policy unchanged | Owner decision on draft retention, file disposal and actual lifecycle before activation |
| 12 Performance engineer | All six core and twelve browser cases passed; 5m tall registration 3993.5/5155 ms Chromium/WebKit; largest timer gaps 137.5/289 ms | Main-thread clone blocking unresolved; browser heap data not reliable peak memory; direct ingestion before activation |
| 13 QA engineer | 144 native, 11 nav, two engines green; full comparison still running | G-02 mandatory before merge; fresh exact-head CI after closeout |
| 14 Educational technology specialist | Five distinct synthetic industry datasets; import disabled; metadata is declaration only | Acceptable demo scope; educational usability review not independently performed |
| 15 Deployment engineer | Current main ancestor, mergeable draft, preview status green | Owner visual acceptance and required approving review outstanding; no merge |
| 16 Maintainability reviewer | Controller subscription after dispose accepted despite closed lifecycle; historical docs stale | Reject closed subscriptions and reconcile tracker/PR; remaining duplicated regex low priority |
| 17 End-user workflow reviewer | Independent drafts, all-location gates, invalid apply, discard, role reset tested | Retest closeout corrections; real import intentionally unavailable |

## Closeout findings
- A10-01 (P3, frontend): obsolete detached actions; patch and regression test.
- A10-02 (P3, accessibility/P12-12): initial authorization focus steal; patch and regression test.
- A10-03 (P3, QA): recover from invalid synthetic preview/validation completion at UI boundary; patch, targeted failure-path verification outstanding.
- A10-04 (P4, maintainability/P12-21): closed subscription rejection; patch and focused test.
- A10-05 (P3, documentation/P12-17): reconcile historical tracker and PR; handoff prepared.
- G-02: full current-main regression comparison not yet complete. Do not waive, alter thresholds or merge.
- Independent audit, required approving review and owner approval remain mandatory. No numerical audit score fabricated. Earlier independent score 70.1/100 applies only to 4788d94.

No new feature or actual parser activation. This review does not close future activation findings.
