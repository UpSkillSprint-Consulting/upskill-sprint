# Quantile360 QR06 inference

The first QR06 slice adds an internal pairs percentile bootstrap for coefficients from the qualified multivariable solver. Each seeded draw samples whole eligible worksheet rows with replacement. Each draw uses the original model's design coding and numeric scale so its coefficient columns align with the reported estimates. This first method assumes independent rows.

Intervals are pointwise across terms and quantiles. The engine reports converged, rank-deficient and other unsuccessful draw counts per quantile. It withholds intervals when fewer than 90% of draws succeed or the requested tail probability has fewer than four successful draws in expectation. Requests are bounded before fitting by rows, expanded terms, quantiles and draws.

The initial tests cover an analytical median example, repeatability, loss of a rare factor, tail resolution, work limits and cancellation. Worker and report integration, broader reference validation, robust and iid inference, bandwidth selection, and multiplicity adjustment remain QR06 work.
