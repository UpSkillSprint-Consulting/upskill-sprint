# Phase 2A.01 workspace baseline

The baseline is [`3ebb93c`](https://github.com/UpSkillSprint-Consulting/upskill-sprint/commit/3ebb93c301c62efbc8585160ec9e125c59538179). [PR #460](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/460) changed the roadmap only. [PR #459](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/459) merged named custom themes at `904f048`. Its tested head `503c9aa` passed 22 GitHub checks, with the PR #449-only memory qualification skipped. Its private preview tested the gallery with synthetic data and browser IndexedDB. The baseline merge itself recorded two unrelated push checks (lesson search and the stateless test bank). The PR #459 checks and this local baseline have separate provenance.

## Workspace and migration inventory

The live entry is `/pyplot/`. It uses the existing sign-in route and verifies the administrator role before revealing workspace controls. Navigation currently uses page anchors. The binding rechecks authorization before a worker operation; the session and worker enforce identity and lifecycle boundaries. The publisher is a separate Netlify function behind cloud activation controls. Use the [machine-readable inventory](WORKSPACE_INVENTORY.json) for exact anchors, transport operations, routes, module entry points, browser fixtures and CI entry scripts.

| Surface | Current workflow and parity to preserve | Migration package |
| --- | --- | --- |
| Workspace | New, save, save as, reopen and history with browser-local opt-in; portable export; cloud and portable restore remain gated. Preserve consent, revisions, cancellation and recovery. | 2A.12 |
| Dataset manager | Sample load, search, sort, version selection, rename, duplicate, delete and lineage. Preserve identity and dependency warnings. | 2A.05 |
| Import wizard | Source, location, setup, preview, validation and registration. Production source UI uses the synthetic path, with real CSV limited to the authorized isolated pilot. Check cancellation, retry and denied registration. | 2A.07 |
| Data explorer | Bounded table, filter, sort, profiles and authorized edits. Preserve dataset versions, stable row and column IDs, and historical read-only behavior. Expanded worksheet editing and tab behavior need their own qualification. | 2A.06 |
| Validation, profile and transformations | Preserve findings, chosen policies, profile scopes, previews, transaction semantics and undo/redo. Reuse the current controllers and worker services. | 2A.07 |
| Variable selector and analysis-data provider | Preserve role validation, dataset pins, alignment, exclusion states, prepared pages and disposal. The provider prepares data for consumers. | 2A.09 |
| Theme gallery | Keep immutable built-ins, live preview, overrides/reset and browser-local named themes scoped to the authorized account. Favorites and theme import/export enter through the shell. | 2A.11 |
| Analysis results and Graph Options | Existing synthetic gallery chart is the renderer fixture. Result tabs, analysis identity, the shared full-edit dialog and contextual inspector are target functionality. | 2A.08–2A.10 |

### Browser and CI parity

The browser smoke entry runs real workers with synthetic Auth and covers transport, registration retry, authority changes, dataset management, profiling, transformations, variable selection, analysis-data preparation and local persistence/recovery. Dedicated E2E and benchmarks cover authorized fixture imports, preparation, registries, archive handling and isolated publisher cases. The inventory retains direct browser workflow script and local JavaScript fixture paths. Phase 2A.15 must preserve those assertions and regression fingerprints as the corresponding commands migrate. The register test triggers the existing core workflow and runs through its PyPlot test glob. For future register-only edits, run the validator locally or dispatch core validation.

## Visual baseline

| Current state | 1120 × 640 | 1600 × 900 | 390 × 844 |
| --- | --- | --- | --- |
| Empty administrator workspace | [Desktop](baselines/2a01/empty-workspace-1120.png) | [Wide](baselines/2a01/empty-workspace-1600.png) | [Narrow](baselines/2a01/empty-workspace-390.png) |
| Explorer populated with built-in sample data | [Desktop](baselines/2a01/populated-explorer-1120.png) | [Wide](baselines/2a01/populated-explorer-1600.png) | [Narrow](baselines/2a01/populated-explorer-390.png) |
| Gallery with rendered synthetic chart | [Desktop](baselines/2a01/theme-preview-1120.png) | [Wide](baselines/2a01/theme-preview-1600.png) | [Narrow](baselines/2a01/theme-preview-390.png) |

The [capture manifest](baselines/2a01/manifest.json) pins the source revision, Chromium version, platform and hashes. The [capture script](../../scripts/capture-pyplot-2a-baseline.mjs) serves commit assets on loopback, injects a synthetic administrator, and blocks external requests. Run it with Playwright Chromium installed, from the repository root. The original approved empty and populated raster mockups were absent from the tracked revision. The roadmap preserves both written specifications. Attach both originals when available and record owner visual acceptance in 2A.17.

## Registers and gate ownership

- [Master requirements](MASTER_REQUIREMENTS.json) indexes A01–A18, B01–B30 and C01–C25 and links the existing Phase 1.11 evidence. Its gate records distinguish consumer blockers, external qualification and activation work.
- [Dependency matrix](DEPENDENCY_MATRIX.json) tracks the stable Phase 2 service checkpoint, 17 Phase 2A packages, eight Phase 2B packages and phase exit dependencies. Phase 2 and 2A exit evidence precedes 2B. The package graph allows the shell to integrate existing qualified consumers while Phase 1 gaps remain recorded.
- [Statistical tool registry](STATISTICAL_TOOL_REGISTRY.json) records existing profiling, data preparation and synthetic chart capabilities and the planned tool families. Proposed entries leave configuration versions, reference fixtures and renderer qualification unset until the owning package supplies evidence.

The Phase 1 execution registers remain authoritative for their detailed requirement evidence. In particular, retain the [parser execution register](PHASE_1_3_EXECUTION_REGISTER.md), [persistence execution register](PHASE_1_11_EXECUTION_REGISTER.md), [owner-approved deferrals](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/449#issuecomment-7622798836) and [activation runbook](PHASE_1_11_ACTIVATION_AND_ROLLBACK.md). Broader parser/security and capacity qualification block expanding the affected consumers. Independent Phase 1 acceptance, two-device portability, human keyboard and screen-reader testing, and an authorized exact-commit application preview remain qualification work. Production cloud and portable-import activation require their own authorization and evidence.

Next package is 2A.02, application design tokens and the semantic SVG registry. Phase 2A.01 changes documentation, evidence and CI validation. No runtime migration, deployment or activation is part of the package.
