# Phase 2B.01 numerical inventory

The inventory uses [merged main at `ab89bce`](https://github.com/UpSkillSprint-Consulting/upskill-sprint/commit/ab89bce94392387dd31d354a133a1ad38daa92a2). The owner authorized this package while the remaining Phase 2A qualification is open. Use focused checks for the changed contract or consumer and run required CI on each PR. Reuse evidence when the code path, workload, and test conditions still apply. Group broader browser, device, and reference-host testing at integration and release milestones, or run it earlier when a changed path needs that coverage.

## Numerical routines and reuse

| Foundation method | Existing implementation | Reuse boundary |
| --- | --- | --- |
| Summary | [Numeric profile](../../pyplot/core/profile-numeric.mjs), [binary64 helpers](../../pyplot/core/profile-binary.mjs), [profile worker operation](../../pyplot/core/statistical-profiling.mjs), and [analysis reductions](../../pyplot/core/analysis-data-structures.mjs) | Use the scaled and compensated reductions as the reference implementation for identical estimators. Keep sample and population denominators, eligible counts, and undefined or overflow outcomes explicit. Provider reductions describe prepared rows and their weights. Each public estimator needs a versioned convention. |
| Quantiles and box statistics | [Numeric profile](../../pyplot/core/profile-numeric.mjs) and [transform operation contract](PHASE_1_8_REFERENCE_VALIDATION.md) | Extract the shared Type 7 interpolation only where conventions match. Profile whiskers and fences are descriptive. Preserve transform-specific edge deduplication, source identities, and derived dataset lineage. |
| Bins and empirical distribution | [Numeric profile](../../pyplot/core/profile-numeric.mjs) and [discrete profile](../../pyplot/core/profile-discrete.mjs) | Preserve histogram closure, constant-input handling, and exact counts over eligible values. An empirical distribution can return bounded display thresholds with exact cumulative counts at those thresholds. Keep display truncation and presentation rules outside the estimator contract. |
| Paired alignment and measures | [Variable pairing](../../pyplot/core/variable-pairing.mjs), [provider eligibility and ordering](../../pyplot/core/analysis-data-projection.mjs), and [paired profile](../../pyplot/core/profile-paired.mjs) | Use the provider for pinned row identities, role checks, common or pair-specific eligibility, and deterministic order. The profile provides covariance, Pearson and average-rank Spearman kernels. Preserve pair membership and the denominator when adapting those methods. |
| Parametric distributions | The profile implements descriptive empirical distribution. The [tool registry](STATISTICAL_TOOL_REGISTRY.json) lists parametric distribution work as proposed. | Define each required CDF, quantile, or fit with its own domain, tail and precision reference checks before exposure. Select only the methods needed by the first qualified consumer. |
| Grouping, frequency and ordered preparation | [Analysis structures](../../pyplot/core/analysis-data-structures.mjs), [provider](../../pyplot/core/analysis-data-provider.mjs), and [transformation service](../../pyplot/core/transformation-service.mjs) | Reuse approved role mappings, group keys, scope, lineage, and resource budgets. Keep results aligned to exact dataset revisions. Distinguish frequency weights from analytic weights and treat subgroup estimates as separate methods. |

The baseline registry entries cover the statistical profile, analysis data provider, and synthetic theme preview. The preview supplies rendering evidence only. The [current method registry](STATISTICAL_TOOL_REGISTRY.json) tracks foundation implementation, and the [statistical contracts](PHASE_2B_02_STATISTICAL_CONTRACTS.md) record the primitives delivered in 2B.04. Future plotting, inference, capability, and control-chart tools qualify their numerical methods in their own roadmap packages.

## Independent reference inventory

| Source | Checked-in evidence | Coverage to carry forward |
| --- | --- | --- |
| Phase 1.7 · Base R and analytic cases | [Reference conventions and reproduction](PHASE_1_7_REFERENCE_VALIDATION.md), [fixture](../../tests/fixtures/pyplot-reference/phase17-r.json), [test](../../tests/pyplot-profile-reference.test.js) | Univariate estimators, fixed and automatic bins, Type 7 quantiles, covariance, correlation, missingness and extreme magnitudes. |
| Phase 1.8 · Base R, SQLite and analytic checks | [Reference protocol](PHASE_1_8_REFERENCE_VALIDATION.md), [fixture](../../tests/fixtures/pyplot-reference/phase18-r.json), [test](../../tests/pyplot-transform-reference.test.js) | Arithmetic and ordered transforms, exact identities and lineage, ranking, bin boundaries and numerically sensitive cases. |
| Phase 1.9 · Base R and SQLite | [Reference protocol](PHASE_1_9_REFERENCE_VALIDATION.md), [fixture](../../tests/fixtures/pyplot-reference/phase19-r.json), [test](../../tests/pyplot-variable-reference.test.js) | Role eligibility, pairing combinations, aligned and missing observations, tie policies and stable selection order. |
| Phase 1.10 · Base R and SQLite | [Reference protocol](PHASE_1_10_REFERENCE_VALIDATION.md), [R fixture](../../tests/fixtures/pyplot-reference/phase110-r.json), [SQLite fixture](../../tests/fixtures/pyplot-reference/phase110-sqlite.json), [test](../../tests/pyplot-analysis-reference.test.js) | Exact row and column identities, source pins, weighted reductions, groups and subgroups, paired masks and empty outcomes. |

Carry forward exact comparisons for identities, order, counts, eligibility and bin membership. Use each reference suite’s documented tolerances for its numerical assertions. A new method or changed estimator needs its own independent references, tolerances and edge cases. Compare against checked-in expectations during routine development. Regenerate independent fixtures when the method, fixture data, or reference version changes.

## Inputs to 2B.02

Specify method and schema versions, exact dataset and role pins, eligibility and missing-value policy, and typed results with diagnostics and provenance. Name estimator conventions explicitly where more than one is legitimate. Keep execution, cancellation and resource handling in the shared worker pathway. Keep rendering and display formatting downstream of the numerical result. Use the existing summary or histogram workflow as the first contract comparison and retain the original fixture as the reference.

## Qualification carried forward

| Open item | Disposition |
| --- | --- |
| Reference-host performance and independent re-audit | Reuse the existing PR #472 scrolling and full-process memory measurements for review. Resolve the late WebKit memory observation and any reference-host retest the reviewer identifies before activating the affected workspace. [Performance evidence](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/472#issuecomment-7751994557) |
| Deferred hosted Edge and real Safari coverage | Run the remaining required browser checks on the affected release candidate at integration or before activation. Keep engine and hosted browser evidence separate. The owner’s manual screen-reader closeout decision remains recorded. [Owner decision](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/471#issuecomment-7729467583) |
| Phase 1 integration, capacity and portability | Assess each gap before a numerical consumer takes a dependency on the affected path. The inventory uses local code and synthetic fixtures. It requires no live sign-in, cloud storage, portable import, or parser expansion. Retain the affected activation checks in the Phase 1 register and runbook. [Activation and rollback](PHASE_1_11_ACTIVATION_AND_ROLLBACK.md) |

Phase 2 and Phase 2A acceptance are tracked separately from this inventory. Production activation requires its own approval and evidence.
