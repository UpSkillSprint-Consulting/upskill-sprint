# PyPlot Phase 2A exit audit

## 2A.15 — Merged baseline and remediation

The audit starts from [merged main at `76c0437`](https://github.com/UpSkillSprint-Consulting/upskill-sprint/commit/76c0437714901b08ba2859abc4f8d66b215b7c76). PR #466 was tested at `6b1f58af`. Both commits have the same PyPlot tree, and the tests, scripts and GitHub workflows are identical. PR #466 passed 22 enabled checks. A bounded-concurrency run on merged main passed 774 PyPlot tests. The first parallel run reproduced a wall-clock-sensitive watchdog failure. The audit changes use a deterministic test clock and preserve the production timeout settings.

| Finding | Remediation or acceptance disposition |
| --- | --- |
| A16, B17 — Leaving an open Theme gallery let its Plotly renderer remain mounted. Result metadata updates also recreated unchanged plots. | Close the gallery on navigation, dispose late renders, and retain the active renderer and exact table when its data and presentation are unchanged. Browser checks cover both lifecycle paths. |
| 2A.11, B19, B20 — Theme favorites and formatting exchange were absent. | Added browser-local, account-scoped favorites and versioned, size-bounded theme JSON. Imports apply a preview and require an explicit save. Theme exports contain public preset IDs and formatting only. |
| 2A.11, B13 — The Theme gallery lacked a qualified print path. | Added print for the gallery's synthetic chart and source table. The print layout hides the rest of the workspace. The browser journey checks a one-page Chromium PDF and layout behavior in WebKit. |
| B15 — Workspaces with result documents could not be opened by older PyPlot builds. | Added an explicit compatible portable copy. It exports the existing archive configuration shape while excluding result documents and pane preferences. Ordinary saves and modern exports retain them. |
| B19 — The npm audit found four high-severity development dependency entries. | The remediation resolves Vite 8.4.2, DOMPurify 3.5.1, source-map-js 1.3.0, and Undici 7.30.5. A clean install reported zero npm audit findings. This scan covers the lockfile. The vendored-browser inventory and release qualification remain separate. |
| B04 — In-place row and column insertion, deletion and reordering. | Worksheet commands create immutable, authorized revisions. Surviving rows and columns retain their IDs, and earlier results keep their exact pins. Undo and redo restore the shape, values, and identities. Complete and selected exports carrying structural revisions use archive version 3. Existing archives retain their reader and older-reader copies reject histories they cannot represent. |
| B21, B22 — Browser and accessibility coverage is incomplete. | Chromium and WebKit automation, keyboard tests and the scoped axe result audit provide engineering evidence. The [current B21 matrix](ROADMAP.md#second-pass-architecture-audit--binding-continuity-requirements) applies. Real Safari and hands-on screen-reader coverage remain open. Earlier attempts remain in the [PR #468 evidence](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/468#issuecomment-7717036473). |
| B24 — The exact merged commit lacks a hosted qualification record. | Read-only Netlify Deploys showed [production published at `b0717e5`](https://app.netlify.com/projects/upskillsprint/deploys/6b1c05257a9b8f30a4ce7e57). The production and staging lists had no identifiable deploy for `76c0437` or the PR head. GitHub reported no deployments for the merge commit. Merged source retains default-off cloud persistence and portable import controls. The deployment evidence does not establish the private Supabase flag or an exact-commit hosted replay. |

The remediation passed 776 local PyPlot tests and the Chromium and WebKit shell suites. The scoped result axe audit reported no violations. Chromium also exported a one-page sample-chart PDF, and both browser engines decoded a compatibility workspace export without the results family. Local site staging included the updated PyPlot client assets and excluded private server files.

A bounded desktop benchmark on Windows, Node 24.24.0, and an Intel Core 7 240H passed registration, bounded range reads and numeric projection for synthetic datasets from 10,000 through 2 million cells. At 2 million cells, one baseline/candidate sample measured 29.10/27.11 ms to register and 0.17/0.17 ms for the bounded range, with roughly 28.2 MB of sampled heap increase during registration. The 1 million cell sample varied across runs. The 5 million cell cases were excluded by the local budget. These are sampled heap deltas and timings from a workstation. Peak memory, calibrated budgets and exact-head CI are separate evidence.

Structural worksheet edits address the pinned revision and use its current source positions. Column moves and deletions reuse immutable storage. A row change builds replacement columns cooperatively and charges their cells to retained history. Edits that exceed the existing dataset or workspace budgets fail before publication. Insertions start blank. Undo and redo create new versions from the session's edit history. Saving retains the versions and their IDs, and reopening starts a new undo session.

## 2A.16 — Specialist findings and re-audit coverage

These are internal code and evidence reviews by discipline. Independent human approval remains a separate gate.

| Discipline | Evidence and remaining finding |
| --- | --- |
| Software architecture | The dependency register keeps 2B behind Phase 2 and 2A acceptance. Result documents retain exact source pins, and data work uses the existing shared worker and operation manager. |
| Frontend engineering | Verified tool navigation, keyboard result tabs and renderer cleanup. The gallery now leaves one active preview only while its surface is open. |
| Backend and database | Exercised local revision and legacy restore fixtures plus the isolated PGlite cloud application. Compatible exports preserve the older workspace schema. Hosted replay and private activation checks are separate. |
| Data engineering | Instrumented CSV import and pre-commit authorization remain covered by existing fixtures. Structural edits check the version and item identity, allocate new IDs only for insertions, and enforce the workspace history budget. Archive restore validates each structural revision against its predecessor. |
| Data science | Result documents retain pinned requests and exact tables. Manual, frozen and live refresh behavior keeps data revisions observable, and failed refresh preserves the previous result. |
| Applied statistics | The profile view and charts use worker results. Existing reference tests cover the statistical calculations. No additional estimator was introduced in this audit. |
| Quality engineering | Replaced scheduling-dependent watchdog waits with a mock clock and retained the original timeout and cancellation assertions. |
| UI and UX | Ran the nested workspace, gallery exchange, result inspector, saved layout and mobile flow. The owner approved the written design and engineering screenshots as the evidence for visual comparison. |
| Accessibility | Qualified scoped axe, keyboard navigation, focus return and narrow reflow. Screen-reader operation and real Safari remain unqualified. |
| Cybersecurity | Verified default-off gates, worker role revocation, input constraints, sanitization-sensitive dependencies and mutation boundaries. The registry scan covers the package lock. |
| Privacy and governance | Theme files exclude input data and account IDs. The synthetic print surface hides the worksheet. Portable exports retain their existing confirmation and privacy notice. |
| Performance engineering | Profile and gallery renderer lifecycle checks now cover unchanged-result reuse and navigation cleanup. Record sampled workload timings independently of release-wide budgets. |
| QA engineering | Current-main browser and PyPlot suites exercise import, validation, transformations, results and persistence. Run the GitHub comparison on the remediation PR's exact head. |
| Educational technology | The theme print and preview identify their synthetic nature. Statistical profile output retains method labels and exact tables. |
| Deployment engineering | Verified the production and staging deploy lists read-only. Hosted preview qualification remains a separate approved operation. |
| Maintainability | Kept formatting validation and storage in the existing gallery services. Tests cover old archives and enforce bounded input contracts. |
| End-user workflow | Exercised editing, result tabs, theme exchange and compatibility export with synthetic fixtures. Structural editing uses the worksheet's source order, including when the displayed view is sorted or filtered. External device coverage remains an acceptance item. |

## 2A.17 and entry to 2B

Engineering captures include the [empty workspace at 1120 × 640](baselines/2a-exit/empty-1120.png) and [1600 × 900](baselines/2a-exit/empty-1600.png), [populated workspace at 1120 × 640](baselines/2a-exit/results-inspector-1120.png) and [1600 × 900](baselines/2a-exit/results-inspector-1600.png), and [restored result at 320 px](baselines/2a-exit/results-restored-320.png). On 2026-12-13 the owner approved using the [written design](ROADMAP.md#approved-visual-reference--preferred-full-desktop-style-mockup) and these screenshots for visual signoff. Record the owner's review of both states on [PR #467](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/467). External qualification remains open. Keep 2B.01 and 2B.02 behind the Phase 2 and Phase 2A exit gates.
