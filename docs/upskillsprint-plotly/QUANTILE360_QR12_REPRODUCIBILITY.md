# Quantile360 QR12 reproducibility

QR12 starts from QR11 commit `47e48d279e530d46fe5f4fa47887112e025a306d` after all five workflows passed, including the [full regression comparison](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/51196763761).

Choose **Fitted model JSON (without training rows)** in the Quantile Regression result’s export menu. The versioned export contains the source worksheet pin and resolved analysis recipe, solver versions, full-precision coefficients, predictor transformations, reference levels and numeric domain. Where available it adds inference and aggregate validation results. The chart theme and dashboard panel settings travel with the file.

The export requires the existing Results authorization. It excludes training and held-out observations, fitted row arrays, realized fold membership, row IDs and current row filters. Column names and fitted factor labels are model metadata included in the file. This file is separate from the workspace archive and needs no workspace migration.

Focused qualification checks exact reproduction of a conditional range from the exported basis and coefficients with no new fit. The browser fixture exercises download through Results. The next QR12 steps are verified saved-model scoring with explicit input mapping and reproducible script generation.
