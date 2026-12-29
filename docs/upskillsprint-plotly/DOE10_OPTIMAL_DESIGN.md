# DOE10 optimal design

Open **Stat → DOE → Optimal Design** or the DOE toolbar. Use a worksheet of candidate runs, or select factor columns and enter legal levels for a generated grid. Two-level and multilevel fixed-effects factorial, quadratic response surface, and linear or quadratic Scheffé mixture models are supported. Use actual proportions for mixtures. Mixture grids retain only nonnegative blends that sum to one.

## Tasks

| Task | Run rules |
| --- | --- |
| Select | Choose a fixed number of runs from the eligible pool. Mandatory and completed rows are protected. |
| Exchange | Improve a marked design at the same run count. Initial rows can be exchanged and protected rows remain. |
| Augment | Keep the marked design and append runs to reach a larger budget. In generated-grid mode, use all worksheet rows as existing runs by leaving both status and completed-measurement roles blank. |
| Audit | Evaluate the marked design or, with no marked rows, all eligible worksheet rows. A rank-deficient design reports dependent columns and unavailable model measures. |

Optional worksheet statuses are candidate (0 or blank), selected (1), mandatory (−1), excluded (−2), and completed. Selecting measurement columns automatically protects rows with any nonblank selected measurement. An explicitly excluded measured row must be resolved before planning. Display-filtered rows are excluded from the candidates while marked or measured runs remain visible to the calculation. The tool accepts up to 12 linear constraints. Enter one coefficient per factor in order and an upper bound for the weighted sum. Negate both sides for a lower limit. Use zero coefficients for categorical factors.

## Objectives and audit

- **D-optimal** maximizes the log determinant of the coded information matrix for the chosen model. Numeric process factors are coded to −1 through 1, categorical levels use sum-to-zero contrasts, and Scheffé terms use proportions with a no-intercept basis. The audit reports model rank, dependent columns, the condition number of the coded design, maximum leverage, and the determinant root divided by run count. Compare D values only within the same model and coding.
- **Distance-based** maximizes the smallest Euclidean distance between distinct settings and then the mean squared pair distance. Numeric factors are scaled to 0 through 1, changing a categorical level contributes one unit to squared distance, and mixtures use actual proportions. Distance search chooses distinct new settings. Existing protected replicates remain and coverage is audited at their distinct settings.
- Small candidate sets use exhaustive enumeration within the work budget. Larger problems use sequential selection followed by bounded single-run exchanges from seeded starts. The report distinguishes exhaustive results from the best design found and records how the search stopped. Grid candidates allow up to four copies for D-optimal selection. Repeated worksheet rows are eligible D-optimal candidates.

The qualified bounds are eight factors, 16 categorical levels per factor, 400 feasible candidate rows, 80 final runs and 24 fitted coefficients. The optional randomization shuffles only added runs. Initial and final audit results, coverage or leverage, row drill-down, and full-precision CSV are available in Results.

**Create run worksheet** stores the schedule as a separate worksheet linked to the pinned source revision. It copies the original columns and cells for selected source rows. Newly generated rows contain factor settings and blank measurement cells. Its run-status column can be used in a later augmentation. Saving and reopening the project restores the pinned pool, constraints, model, seed and search settings. Replaying the report reproduces the decisions on that revision.

## Qualification

The tests independently enumerate small sets and compare against a closed-form determinant and directly calculated maximin distances. Tests also cover deterministically repeated seeded searches, candidate exclusions, conflicting constraints, mixed categorical and numeric scaling, simplex feasibility, rank diagnostics, protected observations and worksheet lineage. The Chromium and WebKit fixture exercises through the Results editor, including saving and reopening and checking the original measurements in the derived worksheet.

[Optimal design methods and criteria](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/how-to/factorial/select-optimal-design/methods-and-formulas/methods-and-formulas/) · [Optimality metrics](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/how-to/factorial/select-optimal-design/interpret-the-results/optimality-metrics/)
