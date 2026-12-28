# DOE07 response surfaces

Use **Stat → DOE → Create Factorial Design** to create a central composite or Box–Behnken design. Preview the ordered runs, center counts, and physical axial ranges before creating the worksheet. Use **Add Axial Points** to append a separately identified axial block to an eligible two-level factorial worksheet. The operation creates a new worksheet pinned to the exact source version and retains the original run IDs, settings, responses, and extra worksheet columns.

| Design | Qualified scope |
| --- | --- |
| Central composite | Two through six continuous factors. One optional two-level categorical factor can be crossed with the design. Full factorial corners, axial points and center repeats. The alpha options are rotatable, face-centered, manual and orthogonal when the axial runs are in separate blocks. Inscribed designs treat the entered levels as physical bounds and move the factorial corners inward. |
| Box–Behnken | Three through five continuous factors. Each pair runs all four combinations of extreme levels while the remaining factors stay at their midpoints. Center counts, whole-design replication and replicate blocks are configurable. |
| Axial augmentation | Two through six continuous factors from a generated full or resolution V factorial. The axial stage runs new star and center points in a separate block. The preview shows any axial settings beyond the original levels. |

Analyze generated and custom worksheets under **Analyze Factorial Design → Factorial model → Response surface**. For custom worksheets, use the declared low and high values to define the factor scale. The model supports linear terms, two-factor interactions and selected numeric squares. Continuous analysis uses rank-aware least squares and an adjusted F test for joint curvature. Binary analysis uses binomial logit for individual outcomes or events and trials, with a likelihood-ratio test for joint curvature. Both use the same term and worksheet version controls. Numerical optimization across multiple responses belongs to a separate milestone.

Select two continuous factors for the axes and hold the other factors at specific settings. Contour and 3D views share the same grid. The 3D view uses a contour fallback where WebGL is unavailable. The displayed minimum and maximum identify sampled grid locations, which can guide further investigation. Exact convex hull masks apply to complete Box–Behnken and full central composite geometries, with additional limits from eligible observations. For custom and fractional designs, the support check uses observed coordinate ranges within the selected category. This check can flag extrapolation beyond those ranges. It does not guarantee local coverage within them. PNG, SVG and CSV use the current view. Observed points on the slice link to source rows.

## Validation

Focused tests verify geometric designs and orthogonal block moments, a continuous quadratic fit and a binomial surface, curvature tests, extrapolation warnings, axial lineage and replay of saved model settings. The Chromium and WebKit workflow creates an axial stage, applies a view change, and saves and reopens the workspace.

On the published 31-run SealStrength worksheet, the continuous fit matched R² of 78.58%, residual SD of 4.40228, the coded temperature × dwell-time coefficient of −5.812, and the joint square F of 4.80 to the published precision. The source worksheet was used locally and is not bundled. [Minitab response-surface example](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/how-to/response-surface/analyze-response-surface-design/before-you-start/example/)

[Minitab design geometry](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/supporting-topics/response-surface-designs/response-surface-central-composite-and-box-behnken-designs/) · [Minitab axial augmentation](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/how-to/factorial/display-and-modify-design/perform-the-analysis/add-axial-points/)
