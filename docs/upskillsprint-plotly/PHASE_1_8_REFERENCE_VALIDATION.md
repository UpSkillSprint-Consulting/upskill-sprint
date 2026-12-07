# Phase 1.8 independent transformation references

Base R 4.6.1 generated 83 cases across 22 synthetic datasets. The worker reproduced those outcomes across 6,128 exact structural and invariant comparisons and 282 numerical comparisons with zero unexplained divergences. SQLite 3.54.1 independently checked the relational expectations with 138 exact comparisons and zero divergences from the R fixture. A separate analytic check passed 17 exact assertions and eight floating-point comparisons. Maximum absolute and relative differences in the analytic check were 2.220446049250313e-16 and 2.202484062921988e-16.

## Reproduction

```sh
Rscript --vanilla scripts/pyplot-transform-reference/generate.R tests/fixtures/pyplot-reference/phase18-r.json
node --experimental-sqlite scripts/pyplot-transform-reference/verify-sqlite.mjs
node scripts/pyplot-transform-reference/verify-analytic.mjs
node --test tests/pyplot-transform-reference.test.js
```

The generator ran twice with base R `4.6.1 (2026-06-24 ucrt)` on `x86_64-w64-mingw32` and both outputs were byte-identical. SQLite, the analytic checks and the worker adapter ran on Node.js 24.22.3. The environmental fixture uses R's Mersenne-Twister generator, inversion normal draws, and seed 180132. Other inputs use fixed values. The checked-in UTF-8 JSON has SHA-256 `b77cb52198bdacb841f26d7b79fba9c0724bf0b2b6e4a3fb85274a606d1edcdd`. The fixture carries schema and R versions. [Generator](../../scripts/pyplot-transform-reference/generate.R) · [Fixture](../../tests/fixtures/pyplot-reference/phase18-r.json) · [SQLite verification](../../scripts/pyplot-transform-reference/verify-sqlite.mjs) · [Analytic checks](../../scripts/pyplot-transform-reference/verify-analytic.mjs) · [Worker comparison tests](../../tests/pyplot-transform-reference.test.js)

## Case coverage

| Family | Cases | Independent expectations |
| --- | ---: | --- |
| Filter and completeness | 4 | R logical vector operations and explicit completeness predicates. SQLite independently checks compound predicates, row ordering and unknown counts. |
| Sorting and ranking | 7 | Base `order`, `rank`, and distinct ordered values. SQLite checks sorting and three rank methods. |
| Column selection and conversion | 2 | Native column selection and integer-to-text conversion. |
| Expressions | 3 | Vector arithmetic, explicit branching and canonical calendar days. |
| Imputation | 10 | Explicit target masks, counts, R means and medians, stable encounter-mode selection, ordered lookup and `approx(rule = 1)`. |
| Recoding | 2 | R named vectors and explicit typed-identity oracle, including exact numeric, string and Boolean distinctions. |
| Binning | 3 | `findInterval(rightmost.closed = TRUE)`, fixed breaks, equal-width `seq`, and Type 7 quantile breaks. |
| Scaling | 9 | R `scale`, `median` and `IQR`, affine equations and independently reparameterized binary64 extremes. |
| Mathematical transforms | 16 | R scalar functions and explicitly evaluated Box–Cox and Yeo–Johnson equations, including values near both limiting parameters. |
| Ordered transforms | 6 | Explicit offsets, vector differences and within-group cumulative operations. |
| Reshaping | 11 | R `reshape` and `tapply` with encounter-ordered factors. |
| Rejection controls | 2 | Duplicate pivot combinations and integer preflight dimensions. |
| Append | 1 | An empty, schema-compatible append input with the original ordered rows as its oracle. |
| Relational joins | 6 | R `merge` plus explicit unmatched-row projections. SQLite joins and existence queries independently verify source maps, multiplicity and order. |
| Grouped aggregates | 1 | Base R counts, extrema, quantiles, center and spread. SQLite verifies exact basic summaries and group order. |

The fixture contains marketing, finance, manufacturing, mining, healthcare operations, retail, engineering projects, and environmental monitoring. Auxiliary cases include empty and singleton datasets, missing and censored data, mixed typed keys, numeric/text ambiguity, signed zero, leading zeros, delimiter-containing composite-key collisions, a unique and duplicated key mix, duplicate pivot cells, normalization-sensitive Unicode identities, extreme binary64 magnitudes and a large offset with small variation. Healthcare data are synthetic and contain no individual identifiers.

## Comparison conventions

- Input values are stored in ordered column arrays. Dates use canonical integral days since 1970-01-01 and time-of-day uses integral milliseconds. Source row and source column positions are zero-based offsets for translating to immutable registry IDs. A missing join-side row is represented by `null`.
- Structural data such as order, output shape, masks, counts, categorical labels, exact typed identity and source mappings require exact equality. Signed zero has separate stored identity in categorical comparisons. It compares equal to positive zero in arithmetic rank and order.
- Filters use three-valued logic. Select rows whose predicate returns true and count unknown outcomes separately. R `NA` and SQL `NULL` represent unknown in these checks. Missing key rows are removed before base R `merge` to yield SQL-style null nonmatching. The reference reorders R join results by the driving row and matching source row. Full joins append unmatched right rows. Semi and anti joins carry only left row identity.
- The ordered reference fixtures use code-point-compatible text and explicit original source indices for tie breaks. Nulls are placed last in the sorting fixture. For rank ties, ordinal means first source order and dense means consecutive ranks. The pivot fixture constructs factor levels by first encounter, since default R factor ordering would alphabetize headers. An absent pivot cell has zero observations for the count policy and a missing result for the other policies.
- Quantiles use Hyndman–Fan Type 7. Remove repeated quantile boundaries and use right-closed final bins. Reference bin membership is zero-based. The analytic offset fixture works in known exact deltas, then uses the sample denominator. Population standardization divides by the population scale. Robust scaling uses unscaled IQR. The ordered interpolation fixture uses its explicit coordinate and omits extrapolation.
- Use a bound of `2e-12 * abs(expected)` plus `2e-13` absolute for dimensionless results, or `8 * Number.MIN_VALUE` absolute for values in physical units. Apply tolerance only to calculated floating-point metrics such as scaling, interpolation, quantile thresholds and aggregate moments. A null, integer count, identifier, Boolean, source mapping, category or ordering outcome is exact regardless of a case's numerical classification.

## Worker differential results

The test calls the worker service to preview, execute and read the registered output for every constructive case. It checks that the preview is read-only, preview and commit values agree, original source values stay identical, and registered lineage matches the reference row and column mappings where specified. Both rejection cases verify an unchanged registry. The local run passed 102 tests, including the 18 family groups and a separate join cardinality regression. The normal native PyPlot test glob includes the test file.

| Family | Cases | Exact matches | Numerical matches | Max absolute error | Max relative error |
| --- | ---: | ---: | ---: | ---: | ---: |
| Filter | 3 | 214 | 0 | 0 | 0 |
| Remove missing | 1 | 60 | 0 | 0 | 0 |
| Sort | 1 | 83 | 0 | 0 | 0 |
| Rank | 6 | 534 | 0 | 0 | 0 |
| Select columns | 1 | 85 | 0 | 0 | 0 |
| Convert | 1 | 90 | 0 | 0 | 0 |
| Calculate | 3 | 298 | 5 | 0 | 0 |
| Impute | 10 | 789 | 59 | 0 | 0 |
| Recode | 2 | 178 | 0 | 0 | 0 |
| Bin | 3 | 315 | 48 | 8.88e-16 | 1.57e-16 |
| Scale | 9 | 412 | 37 | 2.22e-16 | 1.72e-16 |
| Mathematical transforms | 16 | 1,260 | 92 | 3.55e-14 | 1.13e-15 |
| Ordered transforms | 6 | 347 | 19 | 3.55e-15 | 1.24e-16 |
| Reshape | 11 | 418 | 0 | 0 | 0 |
| Safe rejection | 2 | 2 | 0 | 0 | 0 |
| Append | 1 | 113 | 0 | 0 | 0 |
| Join | 6 | 824 | 0 | 0 | 0 |
| Aggregate | 1 | 106 | 22 | 2.84e-14 | 1.78e-16 |

The independent review found and rechecked large-offset Z-scores, limiting Box–Cox and Yeo–Johnson parameters, text type compatibility, unmatched duplicate-key cardinality, filter unknown counts, and measurable residuals under extreme centering and scaling. The remediated worker passed the associated cases. The exact-head CI report records the hosted run separately.
