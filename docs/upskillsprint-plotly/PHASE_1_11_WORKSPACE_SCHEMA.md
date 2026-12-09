# Workspace schema

A portable manifest has version, mode, dataset graph, configuration, dependencies, and ordered frame descriptors. The graph identifies the active dataset and version, dataset metadata and revision chains, store references, and row identities. Each frame descriptor declares a typed representation, byte length, and SHA-256 digest. The runtime also applies dataset, revision, column, and byte limits when it constructs a staged registry.

Configuration can include an Explorer pin and view query, a Variable Selector schema and role assignments, and an Analysis Data Provider request. Each dependency pins a dataset ID and exact version. Persistence excludes open provider handles, active operations, transient results, authentication credentials, and in-memory caches.

The outer format defines an explicit migration from version 1 to version 2. The reader rejects unsupported future versions.
