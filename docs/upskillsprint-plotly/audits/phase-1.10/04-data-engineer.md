# Phase 1.10 audit 04 — Data Engineer

Reviewer context. Independent AI review of the provider's source adapter and immutable scope handling with implementation-author review of typed structure helpers. Reviewed `a2efb13360bca2beb52ef9e06863780aebbe437b` and the integration corrections.

- Scope. Stable dataset, variable and row identities, cross-column alignment, typed categories, grouping, ordering, and lineage.
- Files inspected. `analysis-data-projection.mjs`, `analysis-data-provider.mjs`, `analysis-data-structures.mjs`, `dataset.mjs`, and `tests/pyplot-analysis-structures.test.js`.
- Acceptance criteria. A single source position addresses every projected value. Group identity preserves both type and tuple boundaries. Fixed and repeated-run subgroup membership is assigned before eligibility filtering, and sequence diagnostics preserve source membership.
- Findings. Medium. Phase 1.9's default time warning was skipped for a source-order sequence without an explicit time tie option.
- Remediation and re-verification. The provider now audits selected temporal keys under the default warning policy and retains the original source order. The integration regression checks one duplicate, a structured warning, and an unchanged three-row order. Structure tests exercise typed compound grouping, positional gaps, staged subgroups, stable multi-run sorting, and ordered category identity.
- Observation. Preparation uses the selected scope for sequence positions. The absolute source row and stable row ID are also delivered for consumers that need to reason about scope exclusions. Root byte caps account separately for prepared metadata and retained membership vectors.
- Resource finding and re-verification. Medium. Ordering and membership temporary arrays were addressed by absolute source position, which consumed unnecessary space for high-offset sparse scopes. Sparse scopes now use compact slots. The targeted regression covers three observations across offsets 12, 460,000 and 499,999, with exact ordering, stage and subgroup membership, gaps, and weight totals.
- Resource finding and re-verification. Medium. Ordering and membership temporary arrays were addressed by absolute source position, which consumed unnecessary space for high-offset sparse scopes. Sparse scopes now use compact slots. The targeted regression covers three observations across offsets 12, 460,000 and 499,999, with exact ordering, stage and subgroup membership, gaps, and weight totals.
- Disposition. Scoped engineering tests complete. Hosted qualification and approval are recorded separately.
