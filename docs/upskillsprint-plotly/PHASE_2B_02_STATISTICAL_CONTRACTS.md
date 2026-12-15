# Phase 2B.02 statistical computation contracts

The [versioned computation service](../../pyplot/core/statistical-computation.mjs) accepts one numeric measurement column on an immutable dataset revision. It reuses the [statistical profiling service](../../pyplot/core/statistical-profiling.mjs) for eligible observations and numerical results. The current methods are `summary` and `histogram`, both at version 1.

## Request version 1

| Field | Contract |
| --- | --- |
| `schemaVersion`, `method`, `methodVersion` | Request schema version 1 and a registered method with its declared version. |
| `source` | Exact `datasetId`, `version`, `datasetSchemaVersion` and `columnId`. The measurement is a numeric or integer column with a compatible analytical role. |
| `selection` | A zero-based source interval `{start, end}` with an exclusive end. Omit it or use null to select the full revision. |
| `eligibility` | `valid-stored-finite-numbers`. Values are classified using the pinned validation policy. Numeric text, missing, invalid, censored and unresolved values are counted as exclusions. |
| `options` | An empty object for summaries. A histogram accepts `{bins}` with an integer from 1 to 80 or null for Sturges. Omitted histogram options resolve to Sturges. |

Request normalization records resolved defaults and rejects unsupported versions, fields, methods and options. The source range must fit the pinned revision, and the measurement must satisfy the existing numeric profile role rules.

## Result version 1

The response includes the normalized request, profiling and validation versions, resolved source interval and measurement unit. Observation counts give the total, included count and mutually exclusive exclusions. The included count plus all exclusion counts equals the total. Warnings use the existing profile codes.

| Method | Result and numerical conventions |
| --- | --- |
| Summary | Minimum, maximum, sum, arithmetic mean, and sample and population variance and standard deviation. Metrics carry a finite `value` or a null `value` and an explicit reason. Sample variance divides by `n-1` and requires two observations. Population variance divides by `n`. Scaled and compensated calculations use the existing profile implementation. |
| Histogram | Method and ordered bins with finite lower and upper bounds and exact integer counts. Interior bins are left-closed and right-open. The final bin includes its upper bound. Constant observations use one bin. The implementation can collapse indistinguishable binary64 edges. An empty eligible set returns empty bins and `NO_ELIGIBLE_OBSERVATIONS`. |

The existing profile service reports cancellation, unsupported pins and resource errors through its normal error codes. The computation service preserves those errors and returns a result only after successful profiling.

## Focused validation

The [independent R reference tests](../../tests/pyplot-profile-reference.test.js) exercise the new service with the existing [Phase 1.7 fixtures](../../tests/fixtures/pyplot-reference/phase17-r.json). Counts and bin membership compare exactly. Finite numeric estimates use the existing absolute bound of eight times `Number.MIN_VALUE` and relative bound of `2e-12`. The contract tests also cover historical pins, invalid payloads, exclusion reconciliation, cancellation and isolation between returned results.

## Worker execution in 2B.03

The `statisticalComputation` workspace API operation traverses the authorized session and serialized worker request path. The worker reports source rows processed, shares the existing idle timeout and task deadline, and cooperatively cancels the scan and numerical calculation. A late success following cancellation is discarded by the client. Session changes continue to invalidate results through the shared session boundary.

Each job accepts one measurement and a selection up to the existing 500,000-row workspace limit. The histogram returns at most 80 bins. An over-budget selection or allocation failure returns `STATISTICAL_RESOURCE_LIMIT`. Invalid requests and wrong measurement types have separate error codes. The worker preserves existing errors for unavailable dataset revisions and cancellation.

Summary and histogram are deterministic. Their results record `seed: null` and their requests reject seed fields. A future stochastic method will need a versioned generator and seed contract with independent reproducibility tests. [Worker execution tests](../../tests/pyplot-worker.test.js)
