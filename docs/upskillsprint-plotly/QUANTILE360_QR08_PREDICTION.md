# Quantile360 QR08 prediction

The opening QR08 slice scores explicitly mapped scenario rows against the fitted worksheet model. It verifies the model's pinned source revision and applies the saved transformation, scaling, indicator and interaction terms. No scenario row changes the fit.

Numeric predictions outside the observed predictor bounds require explicit permission to extrapolate. The model reports the affected predictors and bounds. Missing values, unseen categorical levels and values that cannot be encoded remain visible with reasons. Each prediction retains its raw quantile value and any crossing is reported.

A central conditional quantile range requires both fitted endpoint quantiles and an ordered fit across the range. The output withholds that range when an endpoint is unavailable or the fitted quantiles cross. This range describes fitted conditional quantiles.

The engine is internal in this slice. Worksheet and scenario controls, prediction grids, compatible secondary worksheet mapping and export, and specification probability options still need integration and qualification.
