# Phase 2B.02 statistical computation contracts

The [versioned computation service](../../pyplot/core/statistical-computation.mjs) accepts numeric measurement columns on an immutable dataset revision. It reuses the [statistical profiling service](../../pyplot/core/statistical-profiling.mjs) for eligible observations and numerical results. The version 1 methods are `summary`, `histogram`, `quantiles`, `paired-alignment`, and `empirical-distribution`.

## Request version 1

| Field | Contract |
| --- | --- |
| `schemaVersion`, `method`, `methodVersion` | Request schema version 1 and a registered method with its declared version. |
| `source` | Exact `datasetId`, `version`, and `datasetSchemaVersion`, with `columnId` for one measurement or distinct `xColumnId` and `yColumnId` for alignment. Each measurement is a numeric or integer column with a compatible analytical role. |
| `selection` | A zero-based source interval `{start, end}` with an exclusive end. Omit it or use null to select the full revision. |
| `eligibility` | `valid-stored-finite-numbers`. Values are classified using the pinned validation policy. Numeric text, missing, invalid, censored and unresolved values are counted as exclusions. |
| `options` | A histogram accepts `{bins}` with an integer from 1 to 80 or null for Sturges. Quantiles accept `{probabilities}` with 1–24 finite values from zero to one. Values are sorted and deduplicated and the default is 0.25, 0.50 and 0.75. Other methods use an empty options object. |

Request normalization records resolved defaults and rejects unsupported versions, fields, methods and options. The source range must fit the pinned revision, and the measurement must satisfy the existing numeric profile role rules.

## Result version 1

The response includes the normalized request, profiling and validation versions, resolved source interval and measurement unit. Observation counts give the total, included count and mutually exclusive exclusions. The included count plus all exclusion counts equals the total. Warnings use the existing profile codes.

| Method | Result and numerical conventions |
| --- | --- |
| Summary | Minimum, maximum, sum, arithmetic mean, and sample and population variance and standard deviation. Metrics carry a finite `value` or a null `value` and an explicit reason. Sample variance divides by `n-1` and requires two observations. Population variance divides by `n`. Scaled and compensated calculations use the existing profile implementation. |
| Histogram | Method and ordered bins with finite lower and upper bounds and exact integer counts. Interior bins are left-closed and right-open. The final bin includes its upper bound. Constant observations use one bin. The implementation can collapse indistinguishable binary64 edges. An empty eligible set returns empty bins and `NO_ELIGIBLE_OBSERVATIONS`. |
| Quantiles | Type 7 interpolation at each resolved probability. An empty selection returns a null value and `NO_ELIGIBLE_OBSERVATIONS` for each probability. |
| Paired alignment | `Uint32Array` source positions and `Float64Array` X and Y values in matching source-row order. Positions are zero-based and resolve against the exact pinned revision. A row contributes only when both measurements are eligible. When more than one exclusion applies, count censored, missing, invalid, unresolved and compatible text in that order. |
| Empirical distribution | Bounded report thresholds with the exact number and fraction of eligible observations at or below each threshold. The final threshold includes every eligible observation. A renderer can use these reported points for an empirical view. Intermediate steps can be omitted. |

The existing profile service reports cancellation, unsupported pins and resource errors through its normal error codes. The computation service preserves those errors and returns a result only after successful profiling.

## Focused validation

The [independent R reference tests](../../tests/pyplot-profile-reference.test.js) exercise the new service with the existing [Phase 1.7 fixtures](../../tests/fixtures/pyplot-reference/phase17-r.json). Counts and bin membership compare exactly. Finite numeric estimates use the existing absolute bound of eight times `Number.MIN_VALUE` and relative bound of `2e-12`. The contract tests also cover historical pins, invalid payloads, exclusion reconciliation, cancellation and isolation between returned results.

## Worker execution in 2B.03

The `statisticalComputation` workspace API operation traverses the authorized session and serialized worker request path. The worker reports source rows processed, shares the existing idle timeout and task deadline, and cooperatively cancels the scan and numerical calculation. A late success following cancellation is discarded by the client. Session changes continue to invalidate results through the shared session boundary.

Each job accepts one measurement or one X/Y pair, with a selection up to the existing 500,000-row workspace limit. The histogram returns at most 80 bins. Alignment transfers three numeric buffers with at most 10,000,000 bytes of backing storage. An over-budget selection or allocation failure returns `STATISTICAL_RESOURCE_LIMIT`. Invalid requests and wrong measurement types have separate error codes. The worker preserves existing errors for unavailable dataset revisions and cancellation.

The implemented methods are deterministic. Their results record `seed: null` and their requests reject seed fields. A future stochastic method will need a versioned generator and seed contract with independent reproducibility tests. [Worker execution tests](../../tests/pyplot-worker.test.js)

The 2B.04 primitive set covers the first scatter and empirical marginal consumers. Parametric fits, distribution tails, and KDE remain scoped to consumers that require and qualify them. [Phase 2B roadmap](ROADMAP.md#phase-2b--statistical-computing-foundation-mandatory-before-phase-3)
