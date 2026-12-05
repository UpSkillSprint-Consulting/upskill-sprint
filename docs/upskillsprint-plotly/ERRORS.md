# PyPlot error reference

Stable codes, not message strings, are the programmatic contract. Do not log imported cells or raw files. Show actionable messages; do not retry mutations automatically. Worker loss discards volatile data. The list below includes codes emitted by current core paths; messages may vary by operation.

| Code | Representative meaning |
|---|---|
| `ABORTED` | Import cancelled |
| `ACCESS_DENIED` | Administrator workspace is not available |
| `AUTH_SUSPENDED` | Temporary verification failure; workspace locked; in-flight mutation outcome may be unknown, reconcile before retry |
| `BLANK_ANALYSIS_VALUE` | Selected data contains a blank value |
| `DATASET_LIMIT` | Too many declared category levels |
| `DEPENDENT_ANALYSES` | Remove dependent analyses before deleting |
| `DEPENDENT_DATASETS` | Remove derived datasets before deleting their parent |
| `DUPLICATE_ID` | Duplicate column patch |
| `INVALID_ADAPTER` | Adapter must implement parse |
| `INVALID_ANALYSIS_TYPE` | Numeric projection requires declared numeric columns |
| `INVALID_ANALYSIS_VALUE` | Selected data contains a value incompatible with its declared type |
| `INVALID_CLOCK` | Invalid timestamp |
| `INVALID_COLUMNS` | At least one column is required |
| `INVALID_DATASET` | Rows and columns must be arrays |
| `INVALID_LEVELS` | Levels must be an array |
| `INVALID_LIMIT` | Invalid dataset limit |
| `INVALID_LINEAGE` | Parent dataset and version must be supplied together |
| `INVALID_OPERATION` | Unsupported dataset operation |
| `INVALID_PAGE` | Invalid provenance page |
| `INVALID_PATCH` | Only name and column metadata can be revised |
| `INVALID_POLICY` | Unsupported missing-value policy |
| `INVALID_RECORD` | Expected a data access request |
| `INVALID_ROWS` | Rows must be an array |
| `INVALID_SELECTION` | Select at least one column |
| `INVALID_SESSION` | Invalid session configuration |
| `INVALID_SNAPSHOT` | Expected a validated dataset snapshot |
| `INVALID_TEMPORAL_METADATA` | Temporal metadata requires a temporal column |
| `INVALID_TIMEOUT` | Invalid worker timeout |
| `INVALID_TYPE` | Unsupported column type |
| `INVALID_VERSION` | Invalid source version |
| `MESSAGE_FAILED` | Unable to send worker request |
| `OUTPUT_LIMIT` | Numeric projection exceeds current response budget |
| `REVALIDATING` | Administrator authorization is being checked |
| `ROW_WIDTH` | Row width does not match declared column count |
| `STALE_SESSION` | Workspace was cleared during import |
| `UNKNOWN_COLUMN` | Column ID not found |
| `UNKNOWN_DATASET` | Dataset not found |
| `UNKNOWN_OPERATION` | Unsupported worker operation |
| `UNKNOWN_VERSION` | Dataset version not found |
| `VERSION_CONFLICT` | Dataset changed; reload before editing |
| `WORKER_BUSY` | Wait for the current operation |
| `WORKER_CLOSED` | Workspace worker is closed |
| `WORKER_LOST` | Workspace worker failed. Unsaved data was discarded; reload to start again. |
| `WORKSPACE_LIMIT` | Workspace dataset limit reached |
| `WORKER_TIMEOUT` | Worker deadline exceeded; workspace terminated |
| `WORKER_FAILURE` | Worker or transport error |

Temporal parsing helpers throw RangeError for unsupported or invalid source tokens; adapters must translate these into explicit import validation outcomes.

## Keyed registration

| Code | Meaning |
|---|---|
| `INVALID_REGISTRATION_KEY` | Key must be 16–128 ASCII letters, digits, underscores or hyphens |
| `REGISTRATION_CONFLICT` | Key already committed with different normalized input |
| `REGISTRATION_DELETED` | Previously committed dataset was explicitly deleted |
| `REGISTRATION_LIMIT` | Session ledger has reached its 1,024-key capacity |

## Additional core validation codes

| Code | Meaning |
|---|---|
| `INVALID_CELL` | Cell is not a supported scalar |
| `INVALID_MESSAGE` | Invalid worker envelope |
| `INVALID_ROLE` | Unsupported analytical role |
| `INVALID_SOURCE` | Unsupported data source |
| `INVALID_TEXT` | Required text is absent or invalid |

| `INVALID_WORKSPACE` | Authorized workspace API binding is missing |

## Wizard state

| Code | Meaning |
|---|---|
| `INVALID_WIZARD_INPUT` | Invalid or oversized wizard input |
| `WIZARD_UNAVAILABLE` | Wizard closed or authorization locked |
| `WIZARD_BUSY` | Pending task must finish or be cancelled |
| `WIZARD_STEP` | Step requirements not met or action not available |

## Isolated preparation

| Code | Meaning |
|---|---|
| `INVALID_PREPARATION` | Invalid internal preparation configuration |
| `PREPARATION_FAILED` | Child preparation worker failed; no registry commit implied |
| `PREPARATION_TIMEOUT` | Preparation exceeded idle or absolute budget |

## Source location

| Code | Meaning |
|---|---|
| `INVALID_SOURCE_LOCATION` | Invalid or unsupported versioned source/location/selection descriptor |

| `INVALID_DIAGNOSTICS` | Invalid structured diagnostic report, coordinates or resource budget |
