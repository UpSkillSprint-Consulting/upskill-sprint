# Phase 1.10 reference validation

The local independent reference suite passed 46 Node test events, including case subtests, and the combined reference, provider and structure suites passed 63. The independent fixtures use SQLite 3.54.1 and Base R 4.6.1. Neither generator imports the production provider or its dependencies.

| Cases | Independent expected outcomes and comparison |
| --- | --- |
| A–C | SQL selects exact common and pair-specific rows, applies scope first and includes explicit grouping companions. Optional labels and tooltips remain missing where entered. The worker adapter checks exact pair order, every row ID, and projected column IDs against a pinned registry view. |
| D | Analytic left, right and configured non-detect censoring cases check typed limits with null exact values, separate exclusion reasons, and rejection without a prepared handle. |
| E–F | SQL groups type-tagged scalars and compound keys, including numeric and text lookalikes, booleans, real missing values, separators, and canonically distinct Unicode strings. Counts conserve eligible observations. |
| G–H | SQL ordering and window functions verify deterministic primary, secondary and stable source tie order, per-stage fixed membership before exclusions, noncontiguous explicit runs, and incomplete and empty subgroups. |
| I–J | Base R and SQL agree on 110/6 for represented frequencies and 140/6 for analytic weights. Worker cases also check zero, missing, negative and extreme weights and verify compact rows. |
| K | SQL verifies positive denominators and finite nonnegative integral counts. The worker distinguishes invalid sample size, one true defective-count violation, and valid continuous exposure. |
| L–M | A real edit and rename verify both historical and latest pinned values. SQLite verifies filtered, sorted, calculated, joined and aggregated values and every transformed row's source lineage. |
| N–O | Multiple page sizes produce identical rows, order, and membership. Complete sets, selected ranges, stable row IDs, typed masks and validated filter scopes are exercised. Empty input, scope, pair and subgroup outputs and all-zero weights have explicit outcomes. |
| Generated cases | All 64 missingness patterns in two variables across three positions are compared to ordered SQL set intersections. |

Structural identities, positions and counts compare exactly. Numerical assertions use `abs(actual - reference) <= 1e-12 + 4e-15 * abs(reference)`. Large offsets, reversed cancellation, extreme finite inputs and overflowing sums keep explicit outcomes. Both directions of the cancellation-sensitive sequence have an analytically exact sum of 1, independent of R's platform-specific extended-precision accumulator.

Reproduce from the repository root using Node 24.22.3 and the named R version. Generate to a scratch file for byte comparison.

```text
node scripts/pyplot-analysis-reference/generate.mjs phase110-sqlite.check.json
Rscript scripts/pyplot-analysis-reference/numerical.R phase110-r.check.json
node --test tests/pyplot-analysis-reference.test.js
```

All inputs are synthetic. The reference suite qualifies data preparation and simple authorized reductions. Future statistical modeling and inference require independent validation of their own methods. [Data Scientist](audits/phase-1.10/05-data-scientist.md) · [Applied Statistician](audits/phase-1.10/06-applied-statistician.md) · [Quality Engineer](audits/phase-1.10/07-quality-engineer.md)
