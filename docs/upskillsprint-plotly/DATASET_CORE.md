# PyPlot Phase 1.1 — Dataset core

Status: Phase 1.1 merged under owner-approved Option B. Phase 1.2 administrator-only synthetic wizard remains draft PR #439. Independent re-audit at 090631d scored 68.5/100 and G-02 failed on 96 path-only changed causes. C13-01 correction 59a9c4f and A10-03 recovery coverage da7d456 passed focused tests at 62048ac (154 native, 11 navigation, browser smoke/benchmarks green). Full comparison 47535218229 in_progress at inspection; exact merge-head acceptance, independent review and owner approval remain mandatory. See FINAL_ACCEPTANCE_RECORD.md for current evidence, PHASE_1_2_REMEDIATION_TRACKER.md for open findings, and audits/phase-1.2-closeout/ARCHIVE_MANIFEST.json for original evidence. Actual imports disabled; live role matrix deferred only until activation. Read ROADMAP.md first.

## Architecture audit

The repository uses a static HTML/vanilla JavaScript site, Netlify staging and functions, and Node's built-in test runner (package.json). The staging script copies public directories recursively; browser ES modules under pyplot/ therefore fit this structure without introducing React, a new build system or a Python runtime. Tests belong under tests/ to participate in npm test. PR #436 introduced navigation and the administrator-only landing page; PR #437 integrates the workspace session controller and worker connectivity check. The roadmap is available on main.

## Data flow

Source adapter -> normalized input -> validated immutable dataset snapshot -> session-scoped registry -> version-pinned analysis projection -> future chart consumers.

No rendering, network calls, persistence, DOM dependencies, external packages or authentication secrets in the core.

## Contracts

Import input: {name, source:{kind, filename?, sheet?, table?, range?, encoding?, delimiter?}, columns:[{name,type?,roles?,unit?,levels?}], rows:[[scalar,...],...]}. Cells are finite numbers, strings, booleans or null. Dates, times and durations use canonical integer encodings defined in [Temporal and row contracts](TEMPORAL_AND_ROW_CONTRACTS.md); parsers must normalize explicitly in later milestones. Missingness is null only; empty strings, zero, false and identifiers with leading zeros are not implicitly changed. Invalid cells or ragged rows fail atomically. Duplicate display headers are allowed because stable IDs are authoritative.

Snapshots are frozen and include schemaVersion, dataset ID, row and column IDs, version, parentVersion, timestamps, operation and dimensions. Metadata changes use optimistic version checks, share immutable row storage and retain the original snapshot. Type overrides do not cast values. Duplicate datasets have fresh IDs and source lineage. Dependency guards prevent accidental deletion; deletion is explicit and version checked.

During development, PyPlot is administrator-only until explicit owner approval for public release. Verify server-managed administrator authorization before initializing the workspace; deny on errors and revoke on identity or role changes. Future protected services must independently enforce administrator access. Registry is in-memory and must be instantiated per authorized workspace/session, never as a global singleton. Clear the registry and cancel pending imports on sign-out or identity change. The pure module is public client code, not an authorization mechanism. Future server APIs and persistence require independent verified authorization, user isolation and explicit consent. No data is transmitted by this module.

Analysis requests pin datasetId/version and ordered columnIds; default listwise-null, blank-error and invalid-error policies return row IDs, aligned values, counts and excluded row IDs. No independent column filtering. More complex policies, weights, grouping and selection schemas belong to later milestones. Treat imported strings as plain text; future UI must use text rendering and exports must mitigate formula injection.

## Minimal consumer

```js
import { DatasetRegistry } from '/pyplot/core/dataset.mjs';
import { createDataAccess } from '/pyplot/core/data-access.mjs';
const registry = new DatasetRegistry();
const dataset = registry.register({
  name: 'Example', source: {kind:'manual'},
  columns: [{name:'X',type:'number'},{name:'Y',type:'number'}],
  rows: [[1,2],[null,3],[4,5]]
});
const result = createDataAccess(registry).projectNumeric({
  datasetId:dataset.id,version:dataset.version,
  columnIds:dataset.columns.map(c=>c.id),missingPolicy:'listwise'
});
// result.columns contains Float64Array values [1,4] and [2,5].
// result.rowIds and counts preserve alignment and exclusion evidence.
```

## Review gates and known limits

Run node --test tests/pyplot-dataset-core.test.js, npm test and npm run build:site. Review the 17 personas specified in ROADMAP.md before phase completion. No claim of executed tests, full persona audits or measured performance until evidence is available. This candidate uses immutable row arrays for simplicity; benchmark before selecting a columnar or chunked representation. No file parsers, inference, transforms, persistence, full workspace UI, live browser tests or production plots are included. File size/decompression limits, stale async work on account switch and security testing must be addressed before enabling uploads. The registry does not implement authorization. The integrated workspace session controller provides client-side lifecycle isolation; live acceptance and future server-side authorization are separate gates. Do not mark Phase 1 complete.

## Worker boundary (Phase 1.1)

The dedicated module worker owns a single volatile registry. The main thread uses DatasetWorkerClient, with one in-flight request, versioned messages, request correlation and bounded replies. Worker registration returns metadata, not the complete dataset. Preview is limited to 1000 rows and 100000 cells, and initial analysis responses to 100000 cells. Worker-local snapshots are immutable; structured-cloned replies are detached copies and should be treated as read-only. Do not route full files or unrestricted results through main-thread state. Bounded numeric buffers are transferred. Actual file parsing inside the worker, progress events, streaming results and browser memory benchmarks remain future work.

Initialize a new client only after server-confirmed administrator authorization. Terminate it on logout, identity changes, authorization failure, or component disposal. Hard cancellation and timeout terminate the whole worker and discard unsaved datasets; this is deliberately destructive and must be clearly disclosed in the future UI. Do not use this as a normal per-task cancellation feature. Worker isolation is not server authorization. No cloud persistence is introduced.

Native validation commands: npm run test:pyplot and npm run benchmark:pyplot. The dedicated PyPlot core validation workflow runs these on Node 22. Full repository regression and browser verification remain separate gates. Workspace limits account for cell strings in UTF-16 units and cell counts, not actual heap usage; separate metadata text budgets include retained versions; transient allocations and actual heap usage are not covered.

## Integrated session lifecycle

The landing page now uses WorkspaceSession and bindWorkspace. Server-managed role verification gates worker initialization and each operation, plus focus, visibility and periodic 60-second rechecks. Superseded authorization waits settle and clear their timers; stale outcomes cannot restore access. Pagehide and account changes dispose or replace the worker. The existing role RPC remains the authority; static code is public and no new protected backend endpoints exist.

See PHASE_1_1_VALIDATION.md for exact reviewed commit, 34-test native CI evidence, benchmark data and remaining browser gates. The integration candidate is not full Phase 1 completion.

## Phase 1.1b data access contract (candidate)

New consumers use `createDataAccess` or worker `metadata`, `range`, `projectNumeric` operations, all version-pinned. Raw range returns independent column arrays, row IDs, offset and total. Numeric projection requires declared number/integer columns, rejects preserve policies, and returns finite Float64Array values with shared row IDs and exclusion counts. Missing defaults to listwise deletion; blanks and invalid values default to errors. Explicit exclusion is supported. No implicit casts. Legacy row-shaped registry and worker operations remain internal/compatibility surfaces pending migration; do not build new tools against them. The current 100,000-cell response cap remains; typed transfer and experimental storage parity are verified in Node; worker-side computation and browser memory tests remain outstanding.

See [API](API.md) and [error codes](ERRORS.md) for new consumer integration. Duplicate provenance uses a pinned identity mapping, with parent-deletion protection. General derived lineage is not implemented. No new statistical tools should use legacy row-shaped APIs.
