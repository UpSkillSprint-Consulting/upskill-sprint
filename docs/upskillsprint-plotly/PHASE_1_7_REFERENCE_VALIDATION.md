# PyPlot Phase 1.7 numerical reference validation

The reference suite passed four tests with Node.js 24.22.3 and a fixture generated with base R 4.6.1. It evaluated 14 univariate datasets and five paired datasets with zero divergences across 935 differential comparisons. Separate assertions checked finite binary64 edge cases and mathematical properties.

## Reproduce

From the repository root, run the generator with R 4.6.1 and compare the generated fixture with the checked-in copy. The Node tests use the committed fixture and run without R.

```sh
Rscript --vanilla scripts/pyplot-profile-reference/generate.R tests/fixtures/pyplot-reference/phase17-r.json
node --test tests/pyplot-profile-reference.test.js
```

The generator uses base R without add-on packages. Seed 740417 governs the exponential, Student's t, and normal draws. The 16,384-value case uses a documented integer generator with seed 98317 and reconstructs its inputs in both runtimes. [Generator](../../scripts/pyplot-profile-reference/generate.R), [R fixture](../../tests/fixtures/pyplot-reference/phase17-r.json), [differential and property tests](../../tests/pyplot-profile-reference.test.js)

## Statistical definitions and independent methods

| Statistic | Definition | Reference calculation in base R 4.6.1 |
| --- | --- | --- |
| Population counts, extrema, range, sum, and sum of squares | Counts of eligible values by sign, endpoints and their difference, sum of values, and sum of uncentered squared values | Logical counts, `min`, `max`, `diff(range(x))`, `sum(x)`, and `sum(x^2)` |
| Arithmetic mean, population and sample variance, standard deviation, and standard error | Arithmetic mean, squared deviations divided by *n* or *n − 1*, square root of the corresponding variance, and sample standard deviation divided by √*n* | `mean`, `stats::var` with the population conversion (*n − 1*)/*n*, and `stats::sd` with the corresponding population conversion |
| Median, IQR, and percentiles | Type 7 interpolation at rank (*n − 1*)*p* in zero-based order, and Q3 minus Q1 | `stats::quantile(type = 7)` and `stats::IQR(type = 7)` |
| Mean and median absolute deviation | Mean of distances from the mean and median of distances from the median | `mean(abs(x - mean(x)))` and `stats::mad(constant = 1)` |
| Coefficient of variation | 100 times the sample standard deviation divided by the absolute mean on a ratio scale with nonzero mean | `100 * stats::sd(x) / abs(mean(x))`, with applicable preconditions |
| Geometric and harmonic mean | Exponential of average logs and reciprocal of average reciprocals for strictly positive values | `exp(mean(log(x)))` and `1 / mean(1/x)` |
| Population and sample skewness and excess kurtosis | Standardized central third and fourth moments with 3 subtracted from the fourth; adjusted Fisher–Pearson skewness and bias-adjusted Fisher excess kurtosis for sample measures | Explicit standardized-moment and finite-sample equations in R over independently normalized inputs |
| Equal-width histogram | Sturges default or an explicit bin count, left-closed intervals with a right-closed last bin, and one bin for a constant | `grDevices::nclass.Sturges`, `seq`, `findInterval(rightmost.closed = TRUE)`, and `tabulate` |
| Tukey box statistics | Type 7 quartiles, fences at Q1 − 1.5 IQR and Q3 + 1.5 IQR, and observed whiskers inside those fences | Type 7 quartiles with explicit fence inequalities and exact whisker and outlier selection |
| Duplicate summary | Distinct stored values, repeated groups, rows in those groups, and rows beyond the first in each group | `match(x, unique(x))` and `tabulate` for ordinary finite values. A separate analytic case checks stored positive and negative zero identities and the shared arithmetic zero count. |
| Population and sample covariance | Cross-deviation sum divided by *n* or *n − 1* over complete pairs | `stats::cov` with the population conversion (*n − 1*)/*n* |
| Pearson and Spearman correlations | Normalized covariance of complete pairs and Pearson correlation of their averaged ranks | `stats::complete.cases` and `stats::cor` with Pearson and Spearman methods |

## Datasets and acceptance

The univariate fixture covers arithmetic sequences, empty and singleton samples, a constant, mixed signs and duplicates, an outlier, exact bin edges, a large offset with low variance, binary64 values scaled by 2⁴⁰⁰ and 2⁻⁴⁰⁰, skew, heavy tails, a mixture, and a large seeded integer sample. The synthetic contexts include engineering, manufacturing, steel production, mining, finance, healthcare operations, marketing, retail, supply chain, and education. The paired fixture covers positive correlation with a gap, negative correlation, zero correlation, tied ranks with missing observations, and constant values.

Counts, exact endpoints, and histogram membership must agree exactly. The maximum allowed numerical error is the sum of an absolute bound and `2e-12 * abs(reference)`. The absolute bound is `2e-13` for dimensionless metrics and `8 * Number.MIN_VALUE` for values in the units of the data or their powers. R's unavailable values map to scalar results with a null value and an explicit reason. Separate analytic checks exercise out-of-range reason codes and ensure finite metrics retain their values when adjacent metrics overflow or underflow.

| Differential group | Datasets | Comparisons | Max absolute error | Max relative error | Max fraction of allowed error | Divergences |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Univariate | 14 | 905 | 2.961193260766428e225 | 5.676468150161938e-14 | 0.02838234 | 0 |
| Paired | 5 | 30 | 1.1102230246251565e-16 | 1.1102230246251568e-16 | 0.00005046 | 0 |

The univariate absolute maximum occurs for quantities measured in squared data units at the 2⁴⁰⁰ scale. The tolerance fraction compares errors across scales and units.

| Statistic and fixture | Expected | Actual | Absolute error | Relative error | Acceptance bound | Result |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| Population variance, manufacturing integers | 2 | 2.0000000000000004 | 4.44e-16 | 2.22e-16 | 4e-12 | Pass |
| Sample variance, manufacturing integers | 2.5 | 2.5000000000000004 | 4.44e-16 | 1.78e-16 | 5e-12 | Pass |
| Sample covariance, reversed integers | −2.5 | −2.5 | 0 | 0 | 5e-12 | Pass |
| Pearson correlation, reversed integers | −1 | −0.9999999999999999 | 1.11e-16 | 1.11e-16 | 2.2e-12 | Pass |
| Spearman correlation, reversed integers | −1 | −0.9999999999999999 | 1.11e-16 | 1.11e-16 | 2.2e-12 | Pass |

The analytic cases also check cancellation in sums, magnitudes beyond safe intermediate products, translation, scaling, row permutation, quantile ordering, nonnegative variance, and total histogram assignment. Row-role classification, censoring, and immutable version selection are covered by the worker integration suite. [Worker integration tests](../../tests/pyplot-statistical-profiling.test.js)
