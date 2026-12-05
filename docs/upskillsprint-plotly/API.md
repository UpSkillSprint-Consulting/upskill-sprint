# PyPlot data access API v1

Status: Phase 1.2 candidate. All future UI/analysis consumers use the worker boundary, not registry internals. The worker owns all dataset versions; only bounded results cross the boundary. No persistence or cloud transmission.

## Worker commands

Each command is called through the authorized workspace binding, `await binding.request(operation,args)`. Transport envelope: {protocol:1,id,operation,args}; reply {protocol:1,id,ok,value} or {protocol:1,id,ok:false,error:{code,message}}. One outstanding operation per binding; no automatic mutation retry. A lost worker requires explicit page reload and reimport.

| Operation | Arguments | Result |
|---|---|---|
| register | input: normalized dataset, registrationKey? | metadata summary |
| registrationStatus | registrationKey | not-found, committed (version 1 summary), or deleted |
| list | none | datasets, activeId, usage |
| revise | id, version, patch | updated metadata |
| delete | id, version | null |
| duplicate | id, name | metadata of copy of current version |
| activate | id | null |
| metadata | datasetId, version | snapshot metadata, no rows |
| range | datasetId, version, columnIds?, offset?, limit? | column-major raw arrays, rowIds, total, offset |
| projectNumeric | datasetId, version, columnIds, missingPolicy?, blankPolicy?, invalidPolicy? | column metadata + Float64Array, rowIds, Int32Array sourceIndices, counts, exclusions |
| provenance | datasetId, version, offset?, limit? | source/unmapped/identity relation, pinned parent and paginated identity mapping where available |

Legacy preview and analysis commands are internal service-test compatibility helpers only; the authorized binding and actual worker entry reject them with UNKNOWN_OPERATION. Range and numeric output are bounded to 100,000 cells; range also 1,000 rows. Numeric limit applies before exclusions. Source indices are zero-based ingestion positions within the pinned dataset, not spreadsheet row numbers. Results are detached copies or newly allocated transferred buffers, not live storage handles. Consumer mutations never change registry values.

## Numeric policy

Only number and integer columns allowed. Missing defaults to listwise exclusion; invalid and blank default to error. Explicit exclude is allowed for blank/invalid. Preserve is not allowed. No casts. Errors take precedence over exclusion; where several exclusion reasons occur on one row, current reporting attributes one reason in order missing, invalid, blank. Full multi-reason reporting is deferred to 1.10. No implicit sorting or imputation. Empty projection is valid data, not a valid statistical estimate.

## Internal read-store boundary

`createDataAccessFromStore(store)` accepts a trusted adapter with open(id,version) returning metadata, rowId(index), value(rowIndex,columnIndex), and optional provenance implementation required when called. Adapter validates pins and returns consistent immutable metadata and scalar values. Row and experimental column fixture parity verified; production registry still row-oriented. Write-store abstraction is deferred until transformations/alternate production storage require it.

## Worker-side computation design (P2-01)

Future analyses execute against a pinned reader inside the worker; return small summaries, diagnostics and bounded plot payloads, not every input observation. Method registry must whitelist method names, version algorithms and validate arguments; never evaluate user code. Apply one shared observation selection contract, report counts/exclusions and ordering. Streaming algorithms (e.g. stable online variance) avoid materializing full projections. For plots use explicit sampling/aggregation with reproducible seed, method and original counts; never sample silently. Long work needs cooperative cancellation and progress before import or analysis workflows expose it. Typed transfers are appropriate for bounded numeric output; do not transfer registry-owned buffers. A minimal reference numerical consumer will be validated in 1.10; no production statistical estimator is introduced here.

## Mutation and retry

Current binding serializes commands and rejects overlapping calls with WORKER_BUSY. Routine same-identity verification no longer invalidates successful mutations. No automatic replay on error. Registration accepts an optional session-scoped key (16–128 ASCII letters, digits, underscores or hyphens). Up to 1024 successful keys are retained per worker without eviction. Identical normalized replay returns original version 1 metadata; conflicts and deleted registrations error. Failed validation does not reserve a key. The ledger stores dataset IDs, not input copies; replay normalizes column metadata and compares raw cells against the immutable original without creating a second dataset or generating new IDs. Input message cloning and comparison cost remain performance considerations. Keys are discarded on worker destruction. An operation with unknown outcome must reconcile registry state before retry. Phase 1.2 must supply stable keys and reconcile unknown outcomes; no automatic retry across lost sessions.

See [temporal and observation contracts](TEMPORAL_AND_ROW_CONTRACTS.md), [error reference](ERRORS.md), and [remediation tracker](AUDIT_REMEDIATION.md).

Metadata units charge strings (length plus one), scalar entries and container entries; this is a structural budget, not measured bytes. Both legacy and typed selection share exclusion precedence via selectionReason.

## Cooperative registration (Phase 1.2.0c)

Use `binding.request('register', {input, registrationKey}, {signal})` with a fresh AbortController per import. The signal stays on the main thread; the client posts a correlated cancel control message. Preflight cancellation rejects without dispatch. Worker registration yields at bounded row-cell checkpoints (8,192 cells, at most one additional row) and before atomic commit. No registry or retry-ledger entry is created on ABORTED; existing active dataset remains unchanged. A late cancel after commit returns the actual committed result. No automatic mutation retry; reconcile unknown outcomes by registration key. Current synchronous metadata preparation, keyed replay comparison, final budget accounting/commit, and structured-clone transport are not interruptible; later parser work must yield independently. Other commands do not support cancellation yet. Hard timeout/revocation still discards worker. No imports are enabled by this change.

## Modern workspace facade

New UI consumers use `createWorkspaceApi(binding)` from `core/workspace-api.mjs`, not the generic request dispatcher. Explicit methods omit legacy preview/analysis, and register requires a caller-owned stable key. `registrationStatus(key)` is a read-only worker-ledger query for unknown outcomes, authorized through the same binding. It distinguishes not-found, committed version 1, and deleted without resubmitting data. It is meaningful only inside the same surviving workspace epoch; a lost worker has lost its ledger. Never retry an uncertain mutation in a replacement workspace automatically. Low-level legacy helpers remain for internal compatibility tests only. The binding and worker entry enforce the explicit transport allowlist independently; this is command-surface restriction, not a replacement for authorization.

## Progress-aware registration watchdog (P12-01)

All client registration commands now use cooperative worker execution, even without a user AbortSignal. The worker emits internal protocol-1 correlated progress messages after completed row chunks. Only strictly increasing completed-row counts with the original total reset the inactivity timer. No progress data is exposed to UI consumers. Monotonic performance.now() enforces idle and absolute budgets. Development defaults: 30 seconds inactivity, 300 seconds total registration duration, 5 seconds cancellation acknowledgement grace; non-cooperative commands retain a hard 30-second inactivity timeout. On expiry the client requests cooperative cancellation first; an ABORTED response preserves existing datasets, a late success reports committed truth, and no terminal reply within grace terminates the worker and explicitly loses the workspace. No automatic retry. These defaults are provisional, not owner-approved production import limits. Synchronous metadata, replay, final commit and clone can still delay cancellation. Separate parser fault isolation, parser progress and benchmarking remain required before real imports; actual worker crashes cannot be recovered by this watchdog.
