# DOE09 Taguchi designs

Use **Stat → DOE → Create Taguchi Design** or the DOE toolbar. Choose a static design or a dynamic design with 2 to 12 numeric signal levels. The worksheet records control and noise run IDs, replicate number, stable measurement IDs, and both randomized and standard order. Select the worksheet and use **Load selected Taguchi design** to recover its recipe.

| Array | Level capacities |
| --- | --- |
| L4, L8, L12, L16, L32 | Two levels |
| L9, L27 | Three levels |
| L25 | Five levels |
| L18 | One two-level column and seven three-level columns |
| L8 mixed, L16 mixed | One four-level column and two-level columns |
| L16 mixed | One eight-level column and two-level columns |

The setup accepts up to eight control factors and four noise factors. The inner and outer arrays and the signal levels are crossed for a maximum of 4,096 measurement rows. Explicit column assignments must match the level capacities. On generated designs, each selected interaction must be orthogonal to the assigned main effects and to the other selected interactions. Array column numbering follows the PyPlot catalogue. Two-level regular arrays use parity columns, so an interaction uses the bitwise exclusive-or of its two column numbers.

## Analysis and confirmation

**Analyze Taguchi Design** accepts a generated long worksheet or an imported long or wide worksheet. In wide data, select one response column per noise condition. Dynamic analysis also uses a numeric signal column. For imported data, a control run ID can separate deliberate repeated runs at identical factor levels. With no ID, the selected settings identify the control run. Generated worksheets use the control run and replicate together.

Static S/N conventions are smaller-is-better, larger-is-better, nominal based on variance, nominal based on mean and variance, and the adjusted mean/variance convention. Dynamic fits support a free intercept, a fixed reference point, or the mean response at a reference signal. Dynamic S/N is based on slope squared over residual mean square, with an optional inverse-signal-sum-of-squares adjustment. Free and mean-anchored fits use residual degrees of freedom of n−2, and a known fixed reference uses n−1. Undefined values are identified in the result while available statistics remain usable.

Each control run contributes once to the response tables and fitted linear model. Reports include level averages, deltas, ranks, regression coefficients and adjusted ANOVA where estimable. Predictions are for specified observed factor levels or the preferred levels from the selected response table. For mean or slope, the suggested levels maximize the statistic. Enter an explicit scenario for a target. A combination of preferred levels is a starting point for confirmation.

Use **Create confirmation worksheet** to start a separate worksheet with the selected settings, source version, predicted statistics, and planned signal and noise runs where available. Copy the measured response column, or signal and responses for dynamic designs, into **Independent confirmation measurements** in the Results editor. Confirmation values stay outside the fitted model. Dynamic confirmation differences are shown after measurements cover the planned or observed signal levels. The confirmation worksheet records the originating fit settings and values at creation.

Results provide main-effects, interaction, residual and dynamic signal plots, the shared chart controls and CSV export. The workspace restores the design recipe, study roles, S/N convention, reference, scenario, confirmation readings, chart view and formatting.

## Qualification

Each shipped array is tested for pairwise balance. The focused suite also checks interaction aliases, reproducible scheduling, formula calculations, zero or undefined S/N, long/wide equivalence, rank-deficient or saturated models, and confirmation linked to the original worksheet revision. The browser fixture checks the docked editor, schedule recovery, report, chart, independent confirmation worksheet and local save/reopen.

The Golf Ball data reproduced the published static response table and ranking. The Basil Growth study reproduced the published S/N, slope and standard deviation tables, with Fertilizer's S/N model p-value rounding to 0.033. [Golf Ball example](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/how-to/taguchi/analyze-taguchi-design/before-you-start/example-of-analyzing-a-static-design/) · [Basil Growth example](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/how-to/taguchi/analyze-taguchi-design/before-you-start/example-of-analyzing-a-dynamic-design/) · [Taguchi formula reference](https://support.minitab.com/en-us/minitab/help-and-how-to/statistical-modeling/doe/how-to/taguchi/analyze-taguchi-design/methods-and-formulas/methods-and-formulas/)
