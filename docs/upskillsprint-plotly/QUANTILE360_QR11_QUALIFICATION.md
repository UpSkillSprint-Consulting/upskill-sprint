# Quantile360 QR11 qualification

The first QR11 slice adds an independent known-answer integration test. It starts from QR10 commit `6fe9138aa61c1f2fa8838156e9f85e54664da0df`, which passed the [browser workflow](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/51187547357) and [full regression comparison](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/51187547499) against `main` at `78d10ae1116f4f076d07bfc972aca87ba2968cda`. The first browser attempt failed during the multivariable benchmark. The local benchmark passed in Chrome and WebKit and the GitHub job passed on retry.

The reference has 120 eligible observations and one incomplete row. Three independent lots contain the same four settings, two shifts and five residual values in each cell. At quantiles .15, .50 and .85, enumeration of the five residuals gives offsets −4, 0 and 6 and mean pinball losses .69, 1.50 and .81. The test supplies those values directly and compares with an absolute tolerance of 1e−8.

The test checks the public computation path, categorical interaction with a standardized predictor, grouped validation without lot leakage, held-out loss and median predictions, bounded scenario scoring, fitted conditional endpoints, and the completeness of the observation CSV. It verifies that producing the dashboard and report leaves the solver call count at the three validation fits and one final fit.

## Qualification matrix

| Area | In-scope evidence |
| --- | --- |
| QR01–QR05 model and data | The existing versioned scikit-learn reference checks bivariate and multivariable training and holdout objectives. QR11 adds an irregular six-term design and compares seven objectives, including .001 and .999, against a base R 4.6.1 exhaustive enumeration of residual-zero vertices. It recomputes loss from returned coefficients and reverses the input order. |
| QR06 inference | Existing independent vertex bootstrap reference checks interval endpoints. Analytic median cases, singular draws, cancellation, interval resolution and simultaneous Bonferroni coverage are exercised in the QR06 tests. |
| QR07–QR09 validation, scenarios and reports | The factorial reference exercises grouped folds and checks held-out loss, scenario rows, range endpoints, worksheet rows and unsampled exports against known values. Repeat and rolling isolation, crossing predictions, unsupported endpoints and all 15 panels have dedicated tests. |
| QR10 accessibility and lifecycle | Chrome and WebKit cover keyboard operation, result duplication with independent view settings, narrow-layout reflow, targeted axe rules, saved workspace replay, account revocation and independence from model fitting. The data table now uses the same custom axis labels as its chart. Summary reuse is scoped to the result tab as well as the fitted data, so switching between copies restores each tab's settings. |
| Historical data and exports | Independent replay after a worksheet column rename and deletion checks revision pinning, unchanged row IDs and coefficients, CSV formula neutralization and aborting an export after the result changes. |
| Runtime and budgets | The qualified browser benchmark covers repeatable bivariate fits at 480 and 10,000 eligible rows, a hard rejection at 10,001, and multivariable fits at 336×6 and 2,000×16 with seven quantiles. It checks cancellation, recovery and zero off-origin requests. The complete PyPlot comparison checks the shared large-worksheet workflows against current main. |

Run `node --test tests/pyplot-quantile-*.test.js`. Regenerate the reference with `Rscript scripts/generate-pyplot-quantile-qr11-reference.R tests/fixtures/pyplot-reference/quantile-qr11-r-v1.json`.

## Release disposition

This qualification applies to the implemented unweighted LP and pairs-bootstrap workflows inside their existing limits. Local Application Control blocked loading the optional R quantreg binary package. The base R reference uses a different optimization approach from the product. A package-specific quantreg comparison, human specialist sign-off, screen-reader sessions, reference-device peak-memory calibration and owner acceptance remain separate release evidence. New weighted estimators, asymptotic inference, and larger model budgets require their own qualification. The existing workspace archive rollback and schema 49 contract are unchanged. No public activation is part of QR11.
