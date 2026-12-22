# Quantile360 QR11 qualification

The first QR11 slice adds an independent known-answer integration test. It starts from QR10 commit `6fe9138aa61c1f2fa8838156e9f85e54664da0df`, which passed the [browser workflow](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/51187547357) and [full regression comparison](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/51187547499) against `main` at `78d10ae1116f4f076d07bfc972aca87ba2968cda`. The first browser attempt failed during the multivariable benchmark. The local benchmark passed in Chrome and WebKit and the GitHub job passed on retry.

The reference has 120 eligible observations and one incomplete row. Three independent lots contain the same four settings, two shifts and five residual values in each cell. At quantiles .15, .50 and .85, enumeration of the five residuals gives offsets −4, 0 and 6 and mean pinball losses .69, 1.50 and .81. The test supplies those values directly and compares with an absolute tolerance of 1e−8.

The test checks the public computation path, categorical interaction with a standardized predictor, grouped validation without lot leakage, held-out loss and median predictions, bounded scenario scoring, fitted conditional endpoints, and the completeness of the observation CSV. It verifies that producing the dashboard and report leaves the solver call count at the three validation fits and one final fit.

Run `node --test tests/pyplot-quantile-qualification.test.js`.

Further QR11 work includes reference coverage for remaining numerical paths, broader worksheet and authorization lifecycle cases, manual accessibility review, calibrated performance and memory evidence, and exact-candidate requalification before release.
