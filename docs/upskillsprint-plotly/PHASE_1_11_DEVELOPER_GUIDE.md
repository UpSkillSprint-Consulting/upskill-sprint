# Workspace persistence developer guide

The app entry point is the Workspace Persistence panel inside Dataset Manager. It submits the `workspacePersistence` operation through the verified session. The worker owns configuration validation and coordinates archive capture, storage, and staged restoration. The persistence view updates the existing registry-dependent panels after a committed restore.

Use `workspace-persistence.mjs` for orchestration, `workspace-portable.mjs` for container parsing and serialization, `workspace-local-storage.mjs` for IndexedDB operations, and `workspace-cloud-storage.mjs` for isolated RPC integration. Existing Explorer, Selector, and Provider schemas define the supported configuration. Persisted row and column representations are defined by the dataset registry and column store.

[Verification commands and coverage](PHASE_1_11_TEST_STRATEGY.md)
