# Phase 1.9 selector browser verification

The standalone selector workflow exercised the production workspace binding and a real worker in Chromium and WebKit via a local HTTP fixture. The fixture simulates the administrator role provider and injects only a recoverable failed validation and one delayed response. The regular browser smoke suite runs the same workflow.

| Coverage | Browser observation |
|---|---|
| Discovery and metadata | Find a variable by a partial name, distinguish encoded categories from measurements, render literal markup in a column name, and reach the final variables in a 2,000-column dataset, filter numeric variables and reorder their assignments. |
| Assignment | Assign with keyboard controls, reorder with focus recovery, distinguish required and optional roles, and review assignment diagnostics. |
| Pairing | Confirm a standalone one-to-one selection by stable column IDs and compare the source metadata and observations before and after. Preview six Cartesian pairs for 3 × 2 and verify the leading pair after a reorder, reject and repair a mismatched corresponding configuration, reorder custom pairs and remove a referenced role without retaining stale pairs, and label a symmetric correlation preview by measurement. Show the first 24 of 48 pairs and reject a 576-pair selection with a visible limit message and confirmation disabled. |
| Policy and role options | Assign graphical roles and clear an optional size without changing custom pairs. Review regression with continuous and categorical predictors, detect a response conflict, reject a negative weight and fractional frequencies, and check order and subgroup requirements. |
| Editing and recovery | Retry a failed review, round-trip and revalidate a confirmed specification, exercise missing-dataset and missing-column outcomes, and cancel and reconfirm edits. Verify stable selection IDs for renamed and calculated Phase 1.8 output variables. Confirm a historical version and verify that switching to a derived dataset in Dataset Manager leaves its exported pin and specification intact. |
| Request integrity | Hold a worker result during search and verify the newer query wins. Revoke workspace access with a confirmation reply in flight, release the reply, and verify it cannot restore metadata, controls, or serialized text. A subsequent confirmation request returns `ACCESS_DENIED`. |
| Responsive layout | Keep the full page within a 390 px viewport and expose diagnostic tables as individually scrollable regions that take keyboard focus. Inspect Chromium selector screenshots at 390 px and 1,440 px. |

Run `node scripts/pyplot-browser-smoke.mjs` with the project's Playwright browsers installed. The fixture and the [final acceptance report](PHASE_1_9_FINAL_ACCEPTANCE_REPORT.md) carry the workflow and candidate qualification evidence. The browser smoke log records one set of interaction timings per engine. The benchmark records three trials per workload and dataset shape. Local fixture runs use simulated roles. Live authenticated preview and assistive technology verification require separate evidence. [Browser fixture](../../scripts/pyplot-fixtures/variable-selector-browser.mjs)

[Frontend review](audits/phase-1.9/02-frontend-engineer.md) · [Design review](audits/phase-1.9/08-ui-ux-designer.md) · [Accessibility review](audits/phase-1.9/09-accessibility-specialist.md)
