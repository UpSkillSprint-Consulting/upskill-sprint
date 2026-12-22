# Quantile360 QR08 prediction

Use **Prediction options** in Quantile Regression Results. Create one scenario or vary one numeric predictor over observed distinct values, an evenly spaced point count, a step, or a custom list. Hold other numeric predictors at the training median, training mean or a custom value, and categorical predictors at a fitted reference or chosen observed level. Grids are bounded to 1,000 rows. Editing scenarios uses the pinned, already fitted coefficients and encodings.

Numeric predictions outside the observed predictor bounds require explicit permission to extrapolate. The model reports the affected predictors and bounds. Missing values, unseen categorical levels and values that cannot be encoded remain visible with reasons. Each prediction retains its raw quantile value and any crossing is reported.

A central conditional quantile range requires both fitted endpoint quantiles and an ordered fit across the range. One-sided limits use their corresponding fitted quantile. Unavailable endpoints and crossings leave the affected ranges blank with a reason. These limits describe fitted conditional quantiles, distinct from the coefficient confidence intervals.

**Scenario predictions CSV** exports every scenario and fitted quantile, with unrounded input and prediction values, source version, ranges, and status. Workspace schema 46 stores the scenario recipe and rebuilds its predictions on reopen. A change in predictor roles clears the scenario recipe.

Explicit mappings are supported by the scoring engine. Secondary worksheet mapping controls and specification probability estimates remain outside this release.
