# DOE04 screening, planning, and foldover

## Designs

Plackett–Burman uses the published 12-run cyclic construction for up to 11 two-level factors. The full planned foldover option adds the sign-reversed base runs. New designs place the added stage in separate blocks by default so the analysis can account for a stage shift. Older schedules retain their saved block assignment. Folding an existing worksheet adds new block IDs and preserves its original IDs and measurements. Standard order and seeded within-block randomization are reproducible in PyPlot. The preview compares the largest correlation between a main-effect column and a two-factor interaction before and after foldover.

Definitive screening uses Paley conference matrices of orders 6, 8, 10, and 12. It supports two to eleven factors with at least one continuous factor. Continuous factors use their low, midpoint, and high settings. Two-level categorical factors get opposite level assignments within each paired run and two pseudo-center runs. When categories admit multiple pseudo-center pairs, PyPlot chooses the pair with the smallest summed squared categorical main-effect correlation. The design matrix is qualified by its properties. Exact row order and the choice among equally valid mixed designs are version-specific.

The factorial Results editor supports selected pure squares, hierarchical terms, adjusted ANOVA, fitted means, prediction at declared levels, and the diagnostic plots. The alias report uses eligible model rows, including squares where available. It reports correlations of model-matrix columns. A rank-deficient set of terms must be revised before fitting.

## Quick Design and power

Choose a screening, interaction, or curvature objective. Quick Design compares feasible full or regular fractional factorial, Plackett–Burman, planned foldover and definitive screening options given the selected factors. It reports run counts, budget, partial aliasing, supported model terms, and power. The recommendation uses the objective, budget, target power, and run count. Selecting an alternative loads its design settings before you create a worksheet.

Power uses a two-sided noncentral Student t test of a low-to-high linear effect under a fixed-effects model containing all main effects and any replicate blocks. It reports power for the current design, the minimum effect at target power, and the first replicate count that reaches the target within budget. For nonorthogonal designs, it uses the factor with the highest coefficient variance. Power is unavailable for a saturated or rank-deficient planning model. Use the power here for individual linear effects. The quadratic and interaction estimability columns describe the design separately.

## Fold over an existing DOE worksheet

Select a PyPlot worksheet generated from a regular fraction or an unfolded Plackett–Burman plan. Choose all factors or a subset to reverse. Preview the number of appended runs and before-and-after aliasing. The action creates a derived worksheet pinned to the exact source version. It retains the existing run IDs, settings, block assignment, measurements, and additional columns in their original order. It appends new run IDs with blank responses and notes. Within-block randomization applies only to the new runs. Importing an arbitrary worksheet does not qualify it for this operation.

## Verification

Focused tests check all supported continuous conference sizes, mixed pseudo centers, selected quadratic fits and predictions, a closed-form noncentral t case, saturated power, target inversion, budget comparisons, exact foldover, replay, and edited-schedule rejection. The browser journey creates and saves work with the current worksheet editor, reopens a foldover with the original measurements, and restores the definitive design objective and power settings.

[Minitab Plackett–Burman design table](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/supporting-topics/factorial-and-screening-designs/plackett-burman-designs/) · [Minitab definitive screening model information](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/how-to/screening/analyze-screening-design/methods-and-formulas/model-information/) · [Minitab screening power formulas](https://support.minitab.com/en-us/minitab/help-and-how-to/statistics/power-and-sample-size/how-to/linear-models/power-and-sample-size-for-plackett-burman-design/methods-and-formulas/methods-and-formulas/)
