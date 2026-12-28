# DOE05 binary response and variability

Open **Stat → DOE → Analyze Factorial Design** and choose a response format. The same controls appear in **Edit analysis** in Results.

| Response format | Worksheet layout |
| --- | --- |
| Binary response | One outcome per row. Specify the two recorded values and identify the event. |
| Binomial events and trials | Whole event and trial counts in separate columns on each row. |
| Variability from repeated columns | Two or more readings of the same response on each run row. |
| Variability across replicate runs | One measurement per run row. Rows at identical factor settings within a block form one group. |
| Variability from SD and count | Sample SD and count in separate columns, with an optional recorded sample mean. |

Binary analysis uses binomial logistic regression. The report includes coefficient confidence intervals, odds ratios for two-level main effects without interactions involving that factor, and probability estimates with confidence intervals. Goodness of fit combines equal predictor patterns, including blocks. Saturated fits and sparse expected counts have no approximate goodness-of-fit p-value. Complete and quasi separation can prevent a finite fit.

Variability analysis is available for two-level factorial and Plackett–Burman designs. It uses the normal-theory sampling distribution of sample variances, with a log-variance link and each independent group's sample size. Predictions are transformed to the SD scale. Groups with fewer than two readings are listed and excluded. Zero SD prevents fitting the positive-variance model. The optional sample mean is displayed in the group report. Data used in a variability group should be independent readings with a common variance at the group's settings.

Both reports include fitted values, confidence intervals, residuals, leverage, worksheet row links, and CSV. The workspace stores the exact source version, response format, column assignments, model and confidence level, and rebuilds the fitted result when reopened.

[Minitab binary response analysis options](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/how-to/factorial/analyze-binary-response/perform-the-analysis/specify-the-analysis-options/) · [Minitab variability model information](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/how-to/factorial/analyze-variability/methods-and-formulas/model-information/)
