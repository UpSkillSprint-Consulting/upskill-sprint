# Dataset management contract

## Authority and pins

`manageDatasets` is an allowlisted workspace worker request. It takes a closed action and fields. A pin is `{id, version}`. IDs and versions are checked within the current worker registry. The transport binds the workspace identity to the verified user. No caller-supplied workspace identity is accepted by management operations. Payloads and replies use the existing protocol, authorization, cancellation and stale-epoch checks.

`list` returns up to 32 bounded entries, current active pin, logical quota and deduplicated tracked storage. `details` returns schema pages of at most 24 columns, history pages of at most 20 versions, and reachable lineage within the registered dataset count. It never returns observations. The existing explorer fetches bounded raw tiles when selected. Source metadata, phase 1.5 summary counts and policies are shown as available. Compact validation status retains per dataset the current and most recently reviewed historical versions, without storing observations. No validation operation is triggered by rendering details.

`select` sets the requested version as the active pin. A selected current version tracks successful current-dataset revisions. An explicitly selected historical version remains pinned and read-only. Registering or copying a dataset selects the new entry. Deleting the active dataset selects the earliest remaining registered entry. Other operations that change focus reconcile through the registry. No operation changes the dataset/version inside another request.

## Lifecycle

- `rename` accepts the current pin and a nonempty name within the existing metadata ceiling. It creates a metadata-only revision if the name changes. Duplicate names are valid and the UI distinguishes them using stable IDs.
- `duplicate` accepts a source pin, expected current source version, name and retry key. The copy receives distinct dataset, row and column IDs with an identity mapping to the pinned source. Future edits use sparse immutable overlays. The same key and parameters acknowledge the original copy.
- `replacementPreview` checks both current pins and compares positional column names, types, roles, units, levels and metadata policies. `replace` requires explicit confirmation and the reviewed pins. The operation stages no new input files. It creates a linked successor with new identities and shares the registered source's storage. The predecessor and source remain available and both are deletion-protected by the successor. Current and historical references preserve their semantics.
- `deletePreview` reports all retained versions, logical resources, direct and transitive dependents and registered consumers. `delete` requires confirmation and the current pin, then rechecks dependencies at commit. Deletion is non-cascading. Other in-flight registry commands are serialized through the existing transport.
- Historical versions can be browsed and duplicated. Restoration, persistent recovery, and general transformations remain later-phase work.

Mutations are atomic within the worker's one-command boundary. Cancellation before dispatch prevents admission. Cancellation after a synchronous commit preserves the successful result. Read-only requests discard a result cancelled after dispatch. Lost-worker recovery follows the existing volatile-workspace policy.

## Resource accounting and privacy

Logical cells, text, metadata, dataset count, and version ceilings remain the existing registry budgets. Duplicate views are charged logically even when buffers are shared. Tracked storage deduplicates arrays, dictionaries and overlays retained by any version and estimates small store references. It excludes allocator overhead, browser heap and unrelated browser memory. Per-dataset totals include its own shared references and are not additive across a workspace.

The manager uses the existing administrator-only worker and network-free in-memory registry. It uses text nodes for source metadata. Untrusted labels do not become markup. No file upload bypass, TTL, persistent state, or telemetry is introduced. Deletion confirmation affects only temporary workspace data. Existing authored test fixtures use synthetic data.

Future profiling and selection should consume versioned metadata. Transformations should register derived pins with lineage. Analysis should hold its own immutable pins and register dependencies. Workspace persistence requires its own separate design and authorization.
