# Transformation contract

`workspaceApi.transform(request, {signal, onProgress})` uses the existing workspace binding. A version-1 specification has `operation`, `sourcePins` of `{datasetId,version}`, structured `parameters`, `output.name`, and optional `executionPolicy`. Pins resolve inside the authorized worker. The worker accepts one or two bounded inputs, depending on the operation. The optional invalid-output policy is `reject` or `null`.

| Action | Input and outcome |
| --- | --- |
| list | Worker operation descriptors for the current contract |
| validate / estimate | Specification and resource plan, including declared input compatibility |
| preview | Specification, exact dimensions and warnings, bounded first 12 rows and 24 variables, and worker-owned confirmation token |
| execute | Preview token, stable request key, `confirmed:true` and any required expansion acknowledgement. Returns output pin. |
| status | Stable request key and committed, deleted, or absent outcome within the current worker |
| history | Pinned derived dataset and canonical replay specification |
| lineage | Pinned derived dataset and bounded row-member and column-origin pages |

Early failures use structured error codes such as `INVALID_TRANSFORMATION`, `TRANSFORMATION_DOMAIN`, `STALE_PREVIEW`, `DATASET_LIMIT`, `WORKSPACE_LIMIT`, or `CONFIRMATION_REQUIRED`. Existing auth, unknown-pin, cancellation and worker errors propagate through the same channel. Browser teardown discards volatile state.

The preview scan checks output values using the same deterministic plan as execution. Dimensions, warnings and exact text/missing outcomes reconcile before publication. Preview action returns bounded text prefixes and labels. The worker stages output column storage and lineage separately, then publishes them together. The preview cache retains six bounded summaries. The retry ledger caps at 256 entries in a session.
