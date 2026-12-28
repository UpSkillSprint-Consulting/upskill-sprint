# DOE00 · Factorial qualification plan

The first PyPlot DOE review covers a two-level experiment from planning through local workspace replay. This is the entry slice of the DOE00–DOE12 plan.

| Reference workflow | First-slice boundary |
| --- | --- |
| Create 2-Level Factorial Design | Full designs, regular half fractions, typed levels, corner replicates, optional numeric center points, standard and seeded run order. Replicate blocks keep run randomization within blocks. |
| Define Custom 2-Level Factorial Design | Choose existing worksheet columns and explicit low/high settings. Validate combinations, rank and optional center, run identification and block roles. Preserve the worksheet. |
| Display Design | Generated worksheets expose run ID, standard order, run order, block, point type and replicate. Record and replay the seed and design recipe. |
| Analyze Factorial Design | Continuous fixed-effects model, hierarchical terms, adjusted sums of squares, coefficient and effect intervals, center curvature, pure error and lack of fit when estimable. |
| Graphs and worksheet storage | Effects, residuals, fitted values, source-row lookup, CSV and native local workspace replay. |
| Subsequent qualifications | Wider fraction catalogs, general factorial extensions, formal power, automatic selection, restricted randomization, binary and dispersion, screening, surfaces, mixtures, Taguchi and optimization follow their own slices. |

Official references: [Create 2-Level Factorial Design](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/how-to/factorial/create-factorial-design/create-2-level-factorial-default-generators/before-you-start/overview/), [Define Custom Design](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/how-to/factorial/define-custom-factorial-design/define-custom-2-level-factorial/before-you-start/overview/), [factorial model terms](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/how-to/factorial/analyze-factorial-design/methods-and-formulas/model-information/), [adjusted ANOVA](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/how-to/factorial/analyze-factorial-design/methods-and-formulas/analysis-of-variance/).

## Reference experiment

Use an original synthetic packaging fixture. Three quantitative factors have two corner levels each, with two replicates of all eight settings and four center runs. Use standard order to pair desktop Minitab output with PyPlot. The published seed must reproduce PyPlot's own randomized plan. Compare run identities and settings, factor and interaction signs, curvature sum of squares, adjusted term sums, residual and pure-error degrees of freedom, p-values, and fitted values. Use full calculation precision for fixtures. When qualifying printed desktop output, compare to its displayed precision.

A center-point indicator estimates aggregate curvature at the center. It does not estimate independent squared effects for each factor. A saturated or aliased model must never return ordinary p-values with an invalid denominator.

Test additional cases for an unreplicated saturated fit, alias relationships, a design with no numeric center, an infeasible center, missing response and rank deficiency, repeated measurements entered as a distinct response or replicate, and stale results after worksheet edits. Native workspace and ordinary worksheet import are in scope. Cloud persistence and portable workspace import remain disabled.

## Desktop reference results

Minitab 22.21 and PyPlot used standard order, one block, two complete corner replicates, and four centers. Factors A, B, and C used levels 150/170, 2/4, and 30/50. The two-level design puts A on the fastest-changing column.

| Check | Desktop result |
| --- | --- |
| Coded effects A, B, C, AB, AC, BC | 6, −4, 3, 4, 1.5, −1 |
| Coded constant and center coefficient | 50 and 5 |
| AC and BC p-values | 0.031 and 0.128 |
| Adjusted model SS | 401 over 7 DF |
| Curvature | SS 80 over 1 DF, F 53.33 |
| Residual error | SS 18 over 12 DF |
| Pure error | SS 18 over 11 DF |
| Lack of fit | SS 0 over 1 DF, p = 1 |
| R², adjusted R², predicted R² | 95.70%, 93.20%, 87.08% |

The focused numerical test uses the same responses and compares the desktop results at the displayed precision. It also checks the first fitted value and residual against the fixture's known coefficients.

## DOE03 general factorial and prediction

The qualified general model covers two to eight factors with ordered levels and a continuous response. It uses sum-to-zero factor contrasts and their products, constrained to selected hierarchical terms. Numeric labels in a general design identify levels. They do not introduce a trend or imply interpolation. Block effects use sum-to-zero contrasts. Fitted main-effect means and scenario predictions weight fitted blocks equally. The report separates the confidence interval for the mean from the prediction interval for one new response.

The browser fixture creates a replicated 3 × 2 design with three materials and two numeric temperature levels. The worker fixture uses hand-computed cell means, residuals, leverage, Cook’s distance, and a Student t reference for the intervals. It then removes one response, checks the changed error degrees of freedom and sum of squares, and verifies that the pinned analysis, prediction settings, ordered levels, diagnostic selection, and custom terms survive archive replay. The 20-run desktop fixture still covers conventional coded two-level effects and center curvature.

The report offers residuals versus fit, run order, factor and leverage, the residual histogram and normal Q–Q plot, Cook’s distance, and observed versus fitted. Standardized Pareto and normal or half-normal effect plots apply to estimable two-level effects. The Q–Q reference is a diagonal for internally standardized residuals. These residuals are correlated, so the report does not use an independent-observation confidence band. The model caps the design at 4,096 runs and the fit at 96 columns, and suppresses ordinary inference for saturated or effectively zero-error fits.

[Minitab design matrix and coefficient conventions](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/how-to/factorial/analyze-factorial-design/methods-and-formulas/model-information/) · [Minitab adjusted ANOVA](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/how-to/factorial/analyze-factorial-design/methods-and-formulas/analysis-of-variance/)
