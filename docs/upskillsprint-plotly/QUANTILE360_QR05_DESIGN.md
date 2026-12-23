# Quantile360 QR05 worksheet model

QR05 builds on the qualified QR04 solver from PR #541. Open **Stat → Regression → Quantile Regression** to configure the typed worksheet model. The setup and Results editor use worker method `regression.quantile.multivariable` version 1.

| Setting | Behavior |
| --- | --- |
| Worksheet roles | One numeric response and distinct numeric or categorical predictors from the pinned worksheet revision |
| Rows | Full worksheet or an explicit source interval. The shared analysis provider evaluates complete cases across the entire design and records excluded rows by primary reason. |
| Numeric terms | Identity, natural log or square-root transforms, optional population scaling on the selected eligible rows, and powers one through three |
| Categorical terms | Treatment coding with an observed reference. With the intercept disabled, the first factor uses all its indicators and later factors retain treatment coding. |
| Interactions | Products between the encoded columns of two selected predictors. The main effects remain in the design. |
| Limits | 2,000 complete rows and 16 expanded terms, within the QR04 quantile and worker budgets |

The statistical worker hands the response and design to the qualified HiGHS child worker. The result keeps original source-row IDs, term descriptors and preprocessing metadata. Intermediate feature columns stay inside the worker. Coefficients apply to their reported encoded terms. No coefficient is reported for an unsuccessful solver outcome. The opening slice uses only unweighted estimation. Its preprocessing is fitted on the requested source interval, so any later holdout or fold consumer must fit that preprocessing using training rows alone.

Tests cover a missing predictor, stable source identity, ordered feature expansion, an exact known-coefficient fit, scaling, duplicate interactions, unknown reference levels, forbidden roles, request normalization and a mismatched schema pin. The browser benchmark exercises the authorized statistical worker contract with a nested solver worker in Chromium and WebKit.

The Results report shows estimates, solver status, mean pinball loss, row exclusions and predictor coding. Its coefficient CSV retains numerical precision. Workspace schema 43 stores the model recipe, including the worksheet revision and row selection. Reopening recomputes the report from the pinned data. QR06 covers inference.
