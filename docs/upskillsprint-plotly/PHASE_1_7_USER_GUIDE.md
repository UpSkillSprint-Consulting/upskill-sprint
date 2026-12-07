# Statistical Profile user guide

In the administrator PyPlot workspace, choose a dataset in Dataset Manager, optionally select a historical version, and open **Statistical Profile**. Check the dataset name and version before comparing results. Choose **Dataset overview** for a validation and completeness summary. Use the profile controls for one or two variables, one aligned relationship, or a selected-key duplicate check. Reviews of historical data leave those versions immutable.

## Numerical measurements

Use **Distribution details** to see quantiles, histograms, quartiles, box summaries and empirical cumulative values. Use **Summary values** for a quicker view without the distribution work. Type percentile positions as percentages and choose automatic or a supported fixed number of bins. Enable CV only for quantities measured on a scale with meaningful zero, such as elapsed time or mass.

For manufacturing dimensions, check eligible count and excluded observations before interpreting the center and spread. Quartiles are the values at the quarter, middle and three-quarter positions under the documented interpolation rule. Positive skew often accompanies a longer right tail. Excess kurtosis describes tail weight relative to a normal distribution and can be sensitive to extremes. For a logistics dataset with delivery times, a histogram counts observations per interval. A box spans the first and third quartiles, and its whiskers end at observed values within the fences. A flag beyond a fence suggests checking that record and its context.

## Categories, quality and pairs

For education attendance categories, frequencies show the number of records in each identity and shares of eligible and total rows. The table identifies omitted categories or a resource ceiling. For laboratory data, a missing result has no reported value; invalid data fails the column rule; entries such as `<0.1` are censored and remain separate from eligible measurements. To understand or correct a classification, inspect **Validation** and check the source in Data Explorer.

For advertising spend and revenue, select two numeric variables under **Relationship**. Read the eligible pair count first. Pearson describes linear association. Spearman describes association in rank order. Covariance carries the product of the variables’ units. Duplicate counts identify repeated values across chosen keys. A data-quality review can use those counts to find groups that deserve investigation.

Displayed tables and distribution summaries use observed eligible data. Extreme numerical results and bounded resources show an explanation where a value is unavailable. The cumulative chart displays exact counts at selected steps. Use **Cancel** during a run and then submit a new profile. If a result cannot load, check the selected dataset/version and validation rules and retry.
