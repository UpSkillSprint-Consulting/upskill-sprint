# Phase 1.10 audit 01 — Software Architect

Reviewer context. Independent AI review of the provider integration and implementation-author review of structure helpers. Reviewed checkpoint `a2efb13360bca2beb52ef9e06863780aebbe437b` and its Phase 1.10 corrections.

- Scope. Immutable planning, consumer adapters, exactness, worker lifecycle and the boundary between the selector and provider.
- Files inspected. `analysis-data-contract.mjs`, `analysis-data-provider.mjs`, `analysis-data-projection.mjs`, `analysis-data-structures.mjs`, `worker-service.mjs`, and provider integration tests.
- Acceptance criteria. The selector's canonical pin and roles supply one planning authority. The provider plans without retained or sampled observations and publishes reusable exact worker-owned outputs after complete preparation.
- Findings. Medium. Listwise correlation advertised a matrix while supplying only pair projections. Medium. A provider-specific missing-group setting could override a mandatory selector rejection. Both were verified against the checkpoint flow.
- Remediation. Correlation now exposes a common measurement matrix with a single exact row scope when requested under a common completeness policy. Pairwise inputs remain pair-specific and carry an explicit scope warning. Mandatory missing rejection now takes precedence over group preservation or subgroup exclusion and creates no handle.
- Disposition. Regression verification covers common matrix output, unchanged pairwise behavior, and mandatory group and subgroup rejection. Exact-head CI and independent human approvals are recorded separately.
