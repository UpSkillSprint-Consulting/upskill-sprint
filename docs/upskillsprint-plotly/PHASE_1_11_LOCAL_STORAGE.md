# Phase 1.11 browser-local workspace storage

The browser-local adapter leaves session-only as the default. Creating an adapter performs no IndexedDB operation. The workflow explains consent before opening the local manager for saves. Withdrawal disables subsequent writes and aborts writes still in flight. Deletion remains an explicit operation, and withdrawing consent leaves committed copies in place.

IndexedDB qualifies for this phase because it stores binary chunks in Chromium and WebKit and supports one read/write transaction across the workspace, revision, payload and receipt stores. Local Storage has synchronous string-only access and no multi-store transactions. Browser file systems still require separate retention and commit protocols. This phase uses uncompressed chunks, with no new persistence dependency.

## Adapter and revision lifecycle

`createWorkspaceLocalStorage({ownerId,isAuthorized,indexedDB,storage})` is internal to the verified worker. No public persistence action takes an owner identifier. The account is checked before starting a transaction and before publishing a result. Compound keys scope every workspace, revision, chunk and request receipt to that account.

- `enable({consent:true})` explicitly enables local writes. `list` searches and sorts compact metadata. `history({id})` returns the retained revisions.
- `get({id,revision,signal})` verifies size and SHA-256 for each chunk and reconstructs a Blob. Omit `revision` to open the current revision.
- `save({id,name,expectedRevision,requestId,payload,datasetCount,signal})` commits a new revision. Omit `id` for a new workspace. A prior successful request replays from its bounded receipt. A stale expected revision returns a conflict, preserving both the stored revision and the caller's unsaved state.
- `rename` creates a new revision using the retained payload. `duplicate` creates a new workspace ID and independent history with the same internal pinned configuration. Registry IDs within a portable graph are resolved within the restored workspace.
- `remove` requires explicit deletion confirmation and the current expected revision. It removes locally committed revisions and chunks, then marks matching bounded receipts as deleted so stale retries cannot recreate a workspace.

## Atomicity and resource limits

During preparation the adapter hashes bounded chunks outside the transaction. A single transaction checks the expected revision and accounting, writes binary chunks and new metadata, truncates expired revision history and writes the idempotency receipt. Transaction abort rolls back all of those operations. An IndexedDB version change closes the handle. The application reports saved only after successful transaction completion.

The per-revision envelope is 192 MiB, stored in ArrayBuffer chunks of at most 1 MiB. The per-account application budget is 512 MiB across up to 20 saved workspaces with five retained revisions per workspace. Capacity is evaluated in the same transaction as the pointer update. Save receipts are valid for at most 24 hours and the next successful save removes expired entries, with a cap of 256 retained requests. Published workspace and revision bytes are logical payload sizes. IndexedDB copies, indices, manifests, decoded registration and browser heap or disk overhead have separate costs. Browser storage estimates, when present, are advisory and cover the origin.

IndexedDB schema version 2 adds one optional pending cloud publication slot keyed by account. The migration retains the four existing stores and their records. Saving a checkpoint requires the cloud gate, the current verified account, browser-local saving consent, and an explicit checkpoint choice. Its bounded, verified chunks count toward the same account budget. Recovery and cleanup access require renewed local consent after a browser restart. [Cloud persistence](PHASE_1_11_CLOUD_PERSISTENCE.md)

The adapter validates digest-table size before reading payloads and verifies each chunk before publishing the snapshot. A corrupted current revision can be inspected in history and an older retained revision selected explicitly. Interrupted transactions leave no application-visible partial revision. Durable copies are retained until the user deletes them, revision retention removes them, or the browser evicts or clears the origin's data. Explicit deletion does not reach exports or other devices.

## Security and compatibility

IndexedDB enforces transactional isolation between tabs and origin scoping. Application account scoping denies a different authenticated account through PyPlot's interface. The origin's storage does not serve as an encryption or ownership boundary against malicious same-origin code, browser developer tools or a compromised device. Backups and exports may contain raw data. No credentials or execution handles are stored.

Initial WebKit testing returned an IndexedDB `UnknownError` when the adapter stored Blob values in the transaction. The production representation now stores bounded ArrayBuffers and returns a verified Blob at the adapter boundary. The synthetic native control tests and the real Chromium and WebKit browser fixture exercise consent, Unicode, transaction rollback, stale receipts, competing saves, ownership, recovery, deletion and quota. Hosted qualification is tracked separately in the Phase 1.11 execution register.
