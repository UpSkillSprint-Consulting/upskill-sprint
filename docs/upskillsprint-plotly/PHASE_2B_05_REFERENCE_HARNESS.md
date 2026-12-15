# Phase 2B.05 independent statistical reference harness

The [harness suite](../../tests/pyplot-statistical-reference-harness.test.js) runs the versioned statistical computation through the worker service. Its expected values come from the checked-in Base R 4.6.1 fixture, direct counts on synthetic inputs, hand-derived binary64 cases, and relationships between transformed datasets. The production computation supplies the actual results. The [comparison helper](../../tests/helpers/pyplot-statistical-reference.mjs) defines its own required policies, so changing a production tolerance or removing an output field cannot silently relax the comparison.

## Method-specific comparisons

| Method | Independent expectation | Required comparison |
| --- | --- | --- |
| Summary | Base R estimates with hand-derived empty, singleton, underflow, and overflow cases | Extrema and missing or unavailable outcomes are exact. Finite sums, means, sample and population variances, and standard deviations use the reference tolerance. |
| Type 7 quantiles | Base R quantiles and hand-derived endpoint and midpoint cases | Probabilities and known endpoints are exact. Other finite interpolated estimates use the reference tolerance. Empty scopes return the specified reason for each probability. |
| Histogram | Base R bins, collapsed edges between adjacent binary64 values, and bins with repeated interior and final boundary values | Bin count, membership counts, and the total are exact. Finite edges use the reference tolerance. |
| Paired alignment | Base R complete-case counts and direct selection of the eligible input rows | Source positions, X and Y values, row order, and exclusion counts are exact. Swapping the axes preserves row identity and the sign of zero. |
| Empirical distribution | Count all original eligible observations at or below each reported threshold | Every threshold is a stored value. Cumulative counts and their fractions are exact and strictly increase through the reported thresholds. The final count equals the eligible population. |

The reference tolerance is `8 * Number.MIN_VALUE + 2e-12 * abs(expected)`, carried forward from the [Phase 1.7 protocol](PHASE_1_7_REFERENCE_VALIDATION.md). The helper rejects missing comparison policies and nonfinite numeric comparisons. It reports the count of exact and numerical comparisons and the largest error as a fraction of the permitted tolerance for each method. Accepted counts, source identities and defined failure reasons have no numerical tolerance.

The seeded metamorphic test reverses row order and applies a positive scale and a shift to the same input. It checks the expected changes to the mean, variance and quantiles, and checks that histogram bin membership is conserved. A separate test swaps paired axes while retaining source order and the same exclusion accounting.

Run the harness with `node --test tests/pyplot-statistical-reference-harness.test.js`. It uses committed fixtures. The original R generator and reproduction commands are in the [Phase 1.7 reference protocol](PHASE_1_7_REFERENCE_VALIDATION.md).
