# DOE08 mixture designs

Use **Stat → DOE → Create Mixture Design** to define the components and worksheet units, preview a seeded run order, and create a worksheet. Reloading a generated worksheet restores the design recipe.

| Family | Qualified scope |
| --- | --- |
| Simplex centroid | Every equal-proportion blend of a nonempty component subset, with optional lower bounds and interior blends. |
| Simplex lattice | Integer lattice of degree 1 through 10 in two through six components, with optional lower bounds and interior blends. |
| Extreme vertices | Component bounds and up to eight linear inequalities in two through six components. The implementation enumerates active-constraint vertices, rejects an empty or lower-dimensional region, and places a midpoint on each edge for degree-two designs. Select **Include region centroid** to add that run independently of interior blends. Existing worksheets replay their recorded points, including schedules created with the earlier face-centroid rule. Loading an existing recipe and creating a new worksheet uses the current edge-midpoint rule. |
| Mixture–process and mixture–amount | Each feasible blend crosses up to two numeric or two-level categorical process variables and up to four positive totals. Run counts, replicates, blocks, and randomization apply to the crossed schedule. |

Linear constraints are entered on actual proportions. Supply one coefficient per component in order and an upper bound for each weighted sum. Negate both sides to express a lower bound. The design supports proportions, percentages, component amounts, and lower-bound pseudocomponents. An amount worksheet carries a separate total column for each run. The model validates the declared total, bounds, and inequalities without rescaling an invalid recipe.

## Analyze and visualize

**Analyze Mixture Design** works with generated and custom worksheets. The result pins the exact worksheet version, selected columns, design bounds and constraints, and model options. The Scheffé fit offers linear, quadratic, special cubic and full cubic bases in actual proportions or lower-bound pseudocomponents. Selected quadratic products and their dependent higher-order terms can be omitted. Process and amount modifiers interact with the blend terms. The amount can include a square when three or more totals are declared. Predictions average fixed blocks.

The report provides coefficient intervals, residual diagnostics, and pure error and lack of fit where estimable. The pure blend coefficients have no significance test in this report. Rank-deficient designs fail before inference. Predictions require feasible recipe proportions and process and amount settings within the declared range.

Ternary views select three components and hold the other components at their reference proportions. The optional 3D view uses a 2D ternary fallback where WebGL is unavailable. Response traces support Cox directions in proportions and Piepel directions in lower-bound pseudocomponents. Both trace directions are clipped to the declared bounds and inequalities. The default reference for a generated design is the centroid of its vertices. A custom worksheet defaults to the mean of eligible blends. The reported slice extrema are feasible grid estimates. They provide candidates for further investigation and do not assert global optimality. CSV contains full-precision fitted values and the visible slice or traces.

## Qualification

Tests verify the exact centroid and lattice points, a five-vertex constrained region, infeasible designs, all four unit round trips, fixed-seed process and amount crossings, a known mixed model, clipped traces, and workspace replay. Chromium and WebKit exercise all three design selectors, worksheet entry, ternary and trace views, prediction, CSV, and local save/reopen.

The published 18-run Fondue Recipe model matched the reported coefficient table, residual SD of 0.276960 and R² of 99.98%. The source worksheet was used for local verification. [Minitab Fondue Recipe example](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/how-to/mixtures/analyze-mixture-design/before-you-start/example/)

[Minitab mixture design geometry and units](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/how-to/mixtures/analyze-mixture-design/methods-and-formulas/design-information/) · [Minitab Cox and Piepel directions](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/supporting-topics/mixture-designs/cox-s-and-piepel-s-directions/)
