# Phase 1.9 audit 04 — Data Engineer

Reviewer type: author review. Reviewed revision: `4c5995c59934eaf2c14025a0ffee3e8b83b2252c` and its Phase 1.9 remediation working tree. Exact-head reruns are recorded in the PR.

- Scope. Registry column identity, metadata, provenance, and migration.
- Files inspected. pyplot/core/dataset.mjs, variable-selection-service.mjs; scripts/pyplot-fixtures/variable-selector-browser.mjs.
- Acceptance criteria. Pin exact versions and distinguish same-dataset identity, direct derivation, unrelated sources, and missing metadata.
- Tests and evidence. Native same-dataset, direct lineage and deleted-source recovery tests. Browser compares original, historical, and Phase 1.8-derived data.
- Finding, severity and remediation. Medium. Automatic recovery needed to distinguish one-to-many origins from absent origins. The remap result now identifies ambiguous destinations and requires explicit mapping.
- Re-verification and disposition. Local tests confirm stable and explicit paths. Ambiguity handling was reviewed independently in audit 03.

## Independent verification

Ran the selector schema, worker-service and independent R reference suites on the remediation working tree. All 98 tests passed. A separate worker fixture registered two numeric columns with the same display name and verified that they retained distinct IDs and aligned on source row identity. One row with a missing X value was excluded and the other was eligible. Using the Phase 1.8 column duplication operation created an ambiguous origin for X and preserved the direct lineage of Y. The selector required a destination column ID for X, then reproduced the same exclusion counts on the exact derived pin. The original specification retained its original pin. No blocking data engineering finding remained in the reviewed paths.
