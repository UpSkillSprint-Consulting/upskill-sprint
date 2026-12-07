# Phase 1.7 statistical conventions

Validation classifies each source observation as valid, missing, invalid, censored or unresolved. Those mutually exclusive counts sum to the selected cells. Compatible numeric text remains visible in the validity count and in its own numerical exclusion tally. Numerical routines use stored finite numbers. Temporal and Boolean values use the existing validated interpretation. Explicit categorical roles use typed stored identities, including casing, whitespace, leading zeroes, and signed zeros. A numeric zero of either sign counts as arithmetically zero.

Let (n) be the eligible count, (m) its arithmetic mean, (d_i=x_i-m), and (M_k=\sum_i d_i^k/n). Numeric rows only unless stated. Undefined results provide a reason code, and the UI formats scalars for readability while preserving exact identifiers and boundaries.

| Statistic | Definition and conditions |
| --- | --- |
| Count, positive, negative, zero | Predicate counts, including zero for an empty selection |
| Minimum, maximum, range | Extremes and maximum minus minimum; requires (n≥1) |
| Sum, arithmetic mean, sum of squares | Sum of values, sum divided by (n), and sum of squared raw values; requires (n≥1) |
| Population and sample variance | (M_2) and (\sum d_i^2/(n-1)); sample requires (n≥2) |
| Population and sample standard deviation | Square root of the corresponding variance; scaled computation can return a finite SD when variance overflows |
| Standard error and coefficient of variation | Sample SD divided by √n; 100 × sample SD divided by absolute mean for acknowledged ratio scale and nonzero mean; requires (n≥2) |
| Mean absolute deviation | Mean of absolute deviations from arithmetic mean |
| Geometric and harmonic means | Exponential of mean log; reciprocal of mean reciprocal; each requires all values strictly positive |
| Median, quartiles and percentiles | Hyndman–Fan Type 7; interpolate ordered values at zero-based (h=(n-1)p); median at 0.50, quartiles at 0.25 and 0.75 |
| Interquartile range and raw median absolute deviation | Q3 minus Q1; Type 7 median of distances to the median, without a consistency factor |
| Population and adjusted sample skew | (g_1=M_3/M_2^{3/2}); adjusted by √(n(n−1))/(n−2) for (n≥3); positive variance required |
| Population and adjusted sample excess kurtosis | (g_2=M_4/M_2^2−3); adjusted to ((n−1)((n+1)g_2+6)/((n−2)(n−3))) for (n≥4); positive variance required |
| Exact repetition, modes and frequencies | Per-identity counts, repeated groups, group membership and excess rows. Tied modes require one repeat. Category fractions use eligible and all-source denominators. Top-20 and least-five lists omit identities beyond their display limit. |
| Histogram | Equal width over the observed extent, automatic Sturges ceiling of (1+\log_2 n) or fixed count, left-closed/right-open except for the closed final edge. Adjacent floating-point edges may collapse. Constant input uses one bin. |
| Box and flags | Fences at Q1 − 1.5×IQR and Q3 + 1.5×IQR. Whiskers are the most extreme observed in-fence values. Counts beyond the fences are descriptive. |
| Empirical distribution | Displayed thresholds carry the exact count and fraction at or below each value; intermediate steps may be omitted from the bounded display. |
| Boolean, temporal | True/false counts and proportions, exact temporal extrema and elapsed span, distinct counts, and bounded calendar-year, hour-of-day or duration groups. Calendar groups use UTC. |
| Constant and near constant | Equality of eligible values; numeric near-constant range uses a scaled range ≤32 binary64 epsilon. Treat as a diagnostic warning. |
| Population and sample covariance | Sum of aligned cross deviations divided by (n) and (n−1); sample requires two pairs. |
| Pearson and Spearman | Pearson divides cross deviations by the square root of the product of sums of squared deviations. Spearman applies the same calculation to average ranks of ties. Both require two eligible pairs and two varying variables. |

Paired rows require a stored numeric observation for each measurement. When more than one exclusion applies, count censored, missing, invalid, unresolved and compatible text in that precedence. No substitution for censored values occurs. Tuple duplicates compare eligible stored values, with scalar kind tags preserving identity.

Floating-point algorithms use power-of-two scaling, compensated sums, centered and rescaled moments, overflow-aware interpolation and adaptive exact binary integer arithmetic for highly canceling totals and paired covariance. The coefficient of variation uses the mean in scaled coordinates, since rounding an absolute mean may erase an otherwise usable denominator. Subnormal paired coefficients use exact nearest-even rounding. Binary64 result overflow and underflow have explicit outcomes. Results use exact empirical enumeration within their admitted resource scope. [R and analytic qualification](PHASE_1_7_REFERENCE_VALIDATION.md)
