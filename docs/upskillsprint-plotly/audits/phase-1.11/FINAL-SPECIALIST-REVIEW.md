# Phase 1.11 independent specialist recheck

The reviewer was the separate AI audit context `final_audits`, which authored this review and did not author the affected implementation, earlier fixture or operator kit. The reviewed GitHub candidate was `0e37d8ac044bd788853589cd952a092c35351af4`. The scoped production runtime matches `37fe226c333c476723bbf1da9e947ced704903f9`. Changes between those revisions affect documentation and the browser qualification workflow. Main was `668e5663e6b3d40069c45c2ec20983eea51ff272` in the exact-head evidence. If a later candidate changes a reviewed entry point or fixture, rerun the checks that cover that change.

All 17 original records were read and independently rechecked below. This is technical audit execution with recorded scoped dispositions. Unresolved performance, human or application evidence remains visible. Formal full-record closure or approval was recorded in zero scopes. The owner, required GitHub approver and genuine human operators retain their respective decisions. [Exact-head CI and current hosted evidence](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/449#issuecomment-7591210650)

## Rechecks executed independently

| Focus | Cases passed | Source and environment |
| --- | ---: | --- |
| Workspace admission, role revalidation, browser close, archives, portability kit and production defaults | 20 | Node 24.22.3 on Windows. `tests/pyplot-workspace-api.test.js`, `tests/pyplot-workspace-binding.test.js`, `tests/pyplot-workspace-persistence.test.js`, `tests/pyplot-workspace-portability-kit.test.js`, `tests/pyplot-activation-gate.test.js`. |
| Persistence storage, authorization, exact-byte transport, expiry and certification | 12 | Same runtime with the existing PGlite dependencies. `tests/pyplot-workspace-cloud.test.js`, `tests/pyplot-workspace-cloud-expiry.test.js`, `tests/pyplot-workspace-local-storage.test.js`. |
| Independent analytical oracle | 8 | Same runtime with Node SQLite. The eight existing cases in `tests/pyplot-workspace-reference.test.js` passed before the new directed fixtures. |

The first storage command could not read the installed PGlite package through the workspace junction under filesystem sandboxing. The same command passed after it was authorized to read the existing dependency. No test or dependency changed for this replay.

The recheck used exact browser and regression workflow evidence. It independently read the redacted signed-in replay record for both engines and the deterministic browser fixture entry points. Existing hosted tests and the operator rehearsal retain their original provenance. [Browser smoke and artifacts](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/48497769124) · [Regression comparison](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/48497769153)

## Record-specific findings and dispositions
### 01 Software architect

**Requirement 196.** Workspace persistence orchestrator, worker admission and client, workspace binding, registry restore, managed-dataset views and the architecture decision record.

The prior split-workspace reset and stale reply finding was remediated in `e7efcbdf`. The worker stages graph and configuration validation before replacing the registry and dispatch services. It distinguishes cancellable reads from a committed write response. New analytical configuration must use the existing validators and extension envelope.

Native API, binding and round-trip controls passed. Browser smoke covered recovery from a dedicated worker termination fixture. The real signed-in menu interrupted active local save and restore in both engines. The baseline browser fixture and the real authenticated interruption are distinct evidence.

Architectural controls independently accepted in the inspected runtime. Active local session-expiry and future enabled cloud UI remain G05 evidence gaps. [Original specialist record](01-software-architect.md)

### 02 Frontend engineer

**Requirement 197.** Workspace persistence view and managed-dataset views, `pyplot/index.html`, `pyplot/wizard.css`, signed-in menu insertion in `auth.js` and the persistence browser fixture.

Stale dirty-state and response handling, mobile caption clipping, lost button focus and blank-name feedback were remediated in `e7efcbdf`, `346745ef` and `37fe226c`. Consent, save and recovery controls derive availability from the operation and authorization state.

Exact browser smoke covers focus return, workspace conflicts, transient reauthorization and stale dataset selection. Genuine menu confirm and cancel passed in Chromium and WebKit, including account switching.

Scoped frontend fixes accepted. Broader control inventory and session-expiry UI coverage remain under 135 and G05. [Original specialist record](02-frontend-engineer.md)

### 03 Backend and database engineer

**Requirement 198.** `20261207190000_pyplot_workspace_cloud.sql`, `supabase/access-levels.sql`, trusted publisher and cloud adapter.

The medium restoration-validity gap was remediated in `fd90ef0f`. Current-grant timing was remediated in `346745ef`. The private schema uses owner predicates, serialized mutations, an expected head and service-only certification. It uses private PostgreSQL parts without an external object bucket. Tombstone reservation preserves deletion at the tested limit.

Nine focused PostgreSQL authorization, write and expiry tests passed. Real isolated gateway and real JWT expiry, exact-byte restore, cross-owner restrictions and verified cleanup are recorded separately.

Scoped backend controls accepted. Provider operations such as capacity, backup retention and scheduled cleanup remain activation work. [Original specialist record](03-backend-and-database-engineer.md)

### 04 Data engineer

**Requirement 199.** Portable parser, workspace graph restore in `dataset.mjs`, column representations and native reference and portability tests.

Version normalization, checked frame digests, stable row identity, historical versions, missingness, multi-parent lineage and pinned configuration were rechecked. Stage validation completes before the active registry is replaced. No new source defect was identified.

Native archive, kit and eight SQLite reference cases passed, including a selected export from a two-parent join. A one-machine two-engine kit replay exercised all six archives. Physical requirement 107 needs independent device evidence.

Data integrity accepted for the tested payloads. Physical portability remains an external qualification. [Original specialist record](04-data-engineer.md)

### 05 Data scientist

**Requirement 200.** Persistence configuration normalization, pinned Provider inputs, feature roles and historical references in the SQLite suite and managed views.

Restored configuration keeps exact pins and feature roles, clears temporary prepared handles, and re-prepares against persisted source observations. The native selected-archive test checks closure over both parent datasets.

Eight SQLite reference cases passed. Finance selects a historical pin, retail preserves a literal category alongside a missing group, and healthcare applies the stable row-ID scope. Browser smoke restores and re-prepares an analysis.

Accepted in the tested preparation scope. Additional directed fixture fields and editable advanced configurations remain separately traceable. [Original specialist record](05-data-scientist.md)

### 06 Applied statistician

**Requirement 201.** Reference oracle tests for Pearson pairs, grouped retail and healthcare weights and manufacturing subgroup boundaries.

The independent SQLite expectation uses centered Pearson sums, aligned row IDs, explicit null policy, frequencies, weighted reductions and stable subgroup order. Identity, membership and counts use exact comparison. Continuous values use the documented tolerance.

Eight original SQLite reference cases passed in an independent re-execution. Scope includes tested descriptive statistics and selected analyses, including ordering and grouping before and after restore.

Accepted for measured structural and numerical equivalence. The fixture extensions under 153, 155, 157 and 158 require their own results. [Original specialist record](06-applied-statistician.md)

### 07 Quality engineer

**Requirement 202.** Numbered trace, persisted graph and migration cases, archive-kit test, managed dataset invalidation, browser smoke and CI workflow receipts.

The stale Selection and Provider configuration after dataset deletion was remediated in `e7efcbdf`. The active views now invalidate the corresponding pin and the real-worker fixture saves a replacement after deletion.

The exact browser fixture prepares an analysis, deletes its selected data and saves a one-dataset workspace. Native tests preserve historical pins, abort invalid restores and reject unknown operations. The exact-head report retains workflow and synthetic-merge identity.

Scoped defect and recheck accepted. The complete numbered lifecycle, fixture and operational trace remains in the ledger. [Original specialist record](07-quality-engineer.md)

### 08 UI/UX designer

**Requirement 203.** Workspace HTML, CSS, accessibility fixture and keyboard interaction source for mode, conflict recovery, editability and export.

Responsive caption visibility, focused action retention, dialog feedback and whitespace names were remediated in `346745ef` and `37fe226c`. The interface exposes browser-local consent and distinctly labels saved-state versus session-only operation.

Exact browser fixture and prior automated accessibility evidence show keyboard focus, dialogs, conflicts, revision actions and narrow layout behavior. The real-account menu replay verifies dirty confirm and cancel.

Scoped design changes accepted. Complete proportions and human workflows remain under 134 and the operator checks. [Original specialist record](08-ui-ux-designer.md)

### 09 Accessibility specialist

**Requirement 204.** Workspace labeling and dialog markup, heading focus restoration, error and progress text, accessibility scanner and human guide.

The caption, naming feedback and keyboard-focus regressions were remediated in `346745ef` and `37fe226c`. The reviewed controls expose the expected accessible names and statuses. The kit includes the observed-announcement and focused-element return fields.

Previous exact candidate scanner covered 24 states across Chromium and WebKit, with zero axe violations. Independent source inspection checked labels, names and the Workspace heading recovery. Browser smoke exercised repeat focus and Escape.

Automated accessibility remediation accepted. Real assistive technology and human observation are outstanding for 133 and 188. [Original specialist record](09-accessibility-specialist.md)

### 10 Cybersecurity specialist

**Requirement 205.** Worker admission, portable parser, workspace validation, cloud adapter, publisher and private migration.

The medium certification gap shared with audit 03 was fixed in `fd90ef0f`. Denial after the Administrator grant deadline was rechecked after `346745ef`. The threat model maps authorization, injection, malicious archives, replay, retained storage and diagnostic boundaries.

Nine independent PostgreSQL cases and relevant binding, parsing and activation cases passed. The hosted evidence verifies real Auth expiry, forbidden service-only certification and cross-owner isolation.

In-scope remediations accepted. Live provider operational policy and activation remain outside this scoped security finding closure. [Original specialist record](10-cybersecurity-specialist.md)

### 11 Privacy and governance specialist

**Requirement 206.** Local and cloud adapter consent, view controls, serializer export boundaries, deployment controls, privacy guide and diagnostic source trace.

Separate local and cloud consent, retention, deletion and origin-level confidentiality limits remain documented. The application diagnostics trace records production console, telemetry and network limits. Hosted backup retention and log configuration require activation-specific checks.

Independent native scope found default-deny local admission and real PostgreSQL model retention, prior-head preservation and deletion. Scoped hosted and real menu tests used synthetic data and verified disposal of their accounts.

Application consent and dataflow controls accepted in the inspected scope. Production privacy, backups and provider logging stay under activation review. [Original specialist record](11-privacy-and-governance-specialist.md)

### 12 Performance engineer

**Requirement 207.** Exact registry and persistence benchmark artifacts, benchmark scripts, prior independent memory review and bounded storage paths.

The prior registry process PSS exceedance was 102.69 MiB against 96 MiB. The benchmark retains the original outcome, exact candidate repeats and logical cleanup counters. Recent exact workspace save, restore and cancellation met the published timing thresholds.

The exact closure work retained ten fresh WebKit samples and three Chromium controls below the bound. Results remain separate from the earlier exceedance. The independent memory reviewer owns the detailed uncertainty and residual-risk disposition.

Timing scope accepted. Registry process-memory disposition remains G01/G11 until the independent decision and any required owner authorization are recorded. [Original specialist record](12-performance-engineer.md)

### 13 QA engineer

**Requirement 208.** Workspace persistence browser fixture, signed-in browser replay, Worker recovery fixture and smoke summary, exact regression evidence.

Dirty sign-out warning added in `e7efcbdf` and verified through the real menu. Native checks guard the isolated storage and account paths.

The exact baseline browser fixture confirms recovery from a worker stop. Both browsers passed the genuine signed-in active operation menu replay. Six exact workflows and normalized regression comparison passed.

Specific worker and menu findings accepted. Full interruption, browser restart and expiry matrix still tracked by numbered requirements. [Original specialist record](13-qa-engineer.md)

### 14 Educational technology specialist

**Requirement 209.** User guide, browser persistence walkthrough and operator-kit entry instructions and result formats.

The class workflow starts session-only, asks for explicit browser storage permission, discloses portable file sensitivity, and guides reopening an analysis with its pinned data. Synthetic tests cover the procedural workflow for a repeatable manufacturing exercise.

Read the owner-scoped restore guidance and reviewed exact browser restore and re-prepare assertions and the rehearsed operator package. An observed class or learner session was not available.

Guided workflow technical review complete. Human educational acceptance still requires learner observation. [Original specialist record](14-educational-technology-specialist.md)

### 15 Deployment engineer

**Requirement 210.** Workflow entry points, activation and rollback instructions, exact GitHub state receipt, migration flag and publisher environment gate.

The earlier Netlify preview belongs to an earlier candidate. The application source equivalence check carries functional evidence forward. The deploy guard remains on the PR. The rollout instructions require authorization and cover flags, flags-off verification, isolation, cleanup and rollback.

Reviewed the exact head, base and synthetic merge receipts, six completed workflows, signed-in loopback evidence and five focused default-ingestion checks. Isolated native tests assert the cloud flag is disabled by default.

Release controls accepted for the reviewed candidate. Eligible GitHub approval, owner merge approval and production activation remain separate decisions. [Original specialist record](15-deployment-engineer.md)

### 16 Maintainability reviewer

**Requirement 211.** Explicit worker API, validators, version-one migration, registry staging, cloud error boundary, developer guide and fixture structure.

The public workspace API retains one allowlisted entry point. Shared validators avoid duplicate restore semantics. The cloud adapter normalizes read interruptions and preserves the same retry identifier. The version-one normalization stays inside the portable parser.

Native API and binding checks, exact portable tests, and PostgreSQL replay and retry cases passed. Prior hosted replay verifies actual transport retry and exact bytes.

Accepted for the inspected design and supported schemas. Future tool configurations require the same validation and schema-evolution discipline. [Original specialist record](16-maintainability-reviewer.md)

### 17 End-user workflow reviewer

**Requirement 212.** Dataset and transformation browser fixtures, workspace transitions, development test-only import, verified actual account menu and portability guide.

Technical review follows registration/import on the authorized fixture, transform, configuration, save, close, reopen, editing, recovery, export and deletion. Real signed-in tests cover owner scoping. The public preview keeps imports and cloud saving gated.

The exact smoke entry invokes import/data management, transformation, selector, provider and persistence fixtures. Both real authenticated engines passed save and restore, dirty menu, switch and active local operations. One-host rehearsal proved two browser profiles can exchange all synthetic archives.

Scripted journey review complete within permitted fixture paths. Real physical transfer, human workflow observation and remaining G05 application coverage are still due. [Original specialist record](17-end-user-workflow-reviewer.md)

## Findings register

- The two original explicitly medium-severity security entries in records 03 and 10 describe one restore-grade certification gap. This gap was independently rechecked after remediation. The separate stale grant clock finding was independently rechecked at the SQL statement boundary. [Certification and grant review](INDEPENDENT-GRANT-CERTIFICATION-REVIEW.md)
- The frontend author recorded medium-severity separation of the reset and consent transitions. The worker now resets the registry and clears active consent within the operation. The real-worker browser suite verifies recovery and application state. [Frontend record](02-frontend-engineer.md)
- The responsive caption, focus and validation findings were remediated and rechecked in automated scope. Original explicit low-severity UI and accessibility findings remain identified in records 08 and 09. Human results remain required. [UI/UX record](08-ui-ux-designer.md) · [Accessibility record](09-accessibility-specialist.md)
- The performance author recorded a low-severity unbounded metadata read risk and confirmed the bounded chunk shape checks. The WebKit process-memory exceedance remains a separate measurement and risk decision. [Performance record](12-performance-engineer.md) · [Independent memory investigation](INDEPENDENT-MEMORY-REVIEW.md)
- Several originals contain observations without a severity label. No severity has been inferred or downgraded. No critical or high finding was reproduced within the reviewed application-security scope.

This review closes the requirement to perform the scoped reviews. The open findings and missing qualification remain tracked under their originating requirements and gate G07 through G08. The review supplies independent AI provenance for requirement 213. It does not claim whole-phase issue closure under requirement 214.
