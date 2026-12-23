# Quantile360 QR12 reproducibility

QR12 starts from QR11 commit `47e48d279e530d46fe5f4fa47887112e025a306d` after all five workflows passed, including the [full regression comparison](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/51196763761).

Choose **Fitted model JSON (without training rows)** in the Quantile Regression result’s export menu. The versioned export contains the source worksheet pin and resolved analysis recipe, solver versions, full-precision coefficients, predictor transformations, reference levels and numeric domain. Where available it adds inference and aggregate validation results. The chart theme and dashboard panel settings travel with the file.

The export requires the existing Results authorization. It excludes training and held-out observations, fitted row arrays, realized fold membership, row IDs and current row filters. Column names and fitted factor labels are model metadata included in the file. This file is separate from the workspace archive and needs no workspace migration.

## Score a saved fit

Open **Stat → Regression → Score saved quantile model**. Select the fitted-model JSON and a CSV with a header and up to 1,000 rows. Map every predictor to a distinct CSV column, choose an optional conditional quantile range or one-sided limit, then select **Score saved model**. Extrapolation is off by default. The table shows missing predictors, unseen categories, out-of-range inputs and crossed quantiles. Download a full-precision predictions CSV from the scoring panel.

To replay a scoring input you already exported, select **Saved scoring-input JSON** under **Scoring input source** and choose the file. The replay uses the file’s original mapping, prediction range, and extrapolation settings. Select **Score saved model** to check the file against the fitted-model JSON currently loaded. A scoring input from another fit is rejected even when both models use the same worksheet revision.

The model reader checks the schema and solver versions, predictor coding, domains, and coefficient dimensions. It also reconstructs the ordered terms from the recipe and fitted coding and checks that each coefficient slot has the expected term. Files are processed locally. The scorer uses the existing fitted transformation and prediction implementation. The scorer has no workspace import or worksheet write action. Loading, scoring and downloading use the current workspace authorization, and access changes clear the scoring panel.

## Reproduce the score in Python

Choose **Reproducible Python scoring script** in the original result’s export menu. After scoring the CSV, select **Download inputs for Python** in the scoring panel. Run the script from a terminal with Python 3.10 or later.

```powershell
python quantile360-score.py quantile360-scoring-input.json > predictions.json
```

The script uses the Python standard library and embeds the model artifact, including solver versions, resolved options and seeds. Its input file carries the exact fitted-model ID, worksheet pin, explicit predictor mapping and typed scoring values. PyPlot and Python reject inputs created from another fit even when it uses the same worksheet revision. Older fitted-model JSON files still work. Generate fresh scoring inputs and export a new Python script for replays created before fitted-model binding. Training observations are omitted from the script. Quantile, extrapolation and conditional-range checks reproduce browser scoring from the saved coefficients. The focused parity test runs the generated script against browser-engine results for central and one-sided ranges and for unavailable rows.
