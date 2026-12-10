# Workspace schema

A portable manifest has version, mode, dataset graph, configuration, dependencies, and ordered frame descriptors. The graph identifies the active dataset and version, dataset metadata and revision chains, store references, and row identities. Each frame descriptor declares a typed representation, byte length, and SHA-256 digest. The runtime also applies dataset, revision, column, and byte limits when it constructs a staged registry.

Configuration can include an Explorer pin and view query, a Variable Selector schema and role assignments, and an Analysis Data Provider request. Each dependency pins a dataset ID and exact version. Persistence excludes open provider handles, active operations, transient results, authentication credentials, and in-memory caches.

The outer format defines an explicit migration from version 1 to version 2. The reader rejects unsupported future versions.

## Configuration families

Version 2 has an ordered, trusted family registry in `workspace-persistence.mjs`. A registration supplies a normalizer that receives the worker's registry and a function that extracts the validated dataset pin. The normalizer runs for capture and restore. The returned configuration has one slot per registered family in registration order. An unused slot is `null`. Unknown keys fail validation. Archive content cannot register a family or supply code to execute.

| Family | Compatibility check | Dependency |
| --- | --- | --- |
| `explorer` | Version 2 slot and allowed query fields, exact column identifiers, and supported filter and sort semantics | `datasetPin` |
| `selector` | Selection and analytical schema versions, role cardinality and constraints, pairing intent, policies, and options | `datasetPin` |
| `provider` | Provider and embedded selection versions, supported scope, output, and options | `selection.datasetPin` |

Dependencies use stable dataset IDs and exact revision numbers. Capture deduplicates repeated pins. Selected export includes the needed datasets, and configuration-only restore requires matching revisions already available to the user. Restore resolves pins against the staged graph before switching the active workspace. Editors reopen against those saved versions, even if the corresponding dataset now has a newer revision.

Future plot, statistical analysis, SPC, capability, regression, theme, report, and saved workflow state can use a registered family with its own schema version. A dataset-backed family declares the pins needed to reconstruct its plan. A dataset-independent family has no pins. A new family or a change incompatible with older readers requires a new outer schema version and explicit migration so old releases reject the new format predictably. Retain the version 2 family names, order, and semantics in the legacy reader. For nested schema evolution, validate the previous shape, migrate it in memory, and validate the resulting state again. Do not use arbitrary keys, runtime plug-ins, or saved executable code to bypass the compatibility boundary.

The deterministic workspace configuration contract test verifies the SHA-256 of a complete archive emitted before the family registration refactor and byte-for-byte capture after restore. It also verifies shared-pin deduplication, unsupported family and schema rejection, and preservation of the active workspace when validation fails. [Extension workflow](PHASE_1_11_DEVELOPER_GUIDE.md)
