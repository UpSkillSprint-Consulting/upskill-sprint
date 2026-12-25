# Quantile360 QR10 appearance

**Graph Options** opens the same side panel as other results. It uses the shared PyPlot themes and palettes. Font size, line width, marker size, grid lines and legends can inherit their defaults or use an explicit override. Choose **All graphs** under **Graph to edit** for the dashboard defaults, or **Edit graph** on a chart to override those defaults and set its title, axis labels, bounds, scale, mark colors and band opacity.

Preview renders the draft styling, Apply records it, and Discard restores the saved styling. Reset to Auto clears the selected scope. Categorical axes keep their category scale. Log axes require positive plotted values. Appearance changes reuse the current fitted results.

**Dashboard templates** save panel selection, order, layout, formatting, report precision and link preferences for reuse in the same workspace. A template contains presentation settings only. Workspace schema 49 also restores individual panel overrides, the highlighted source row and the linked zoom range when a result is reopened.

**Linked interaction** highlights the same source row across applicable charts and the observation report, including repeated predictions. Select a plotted mark, choose a row from the chart's keyboard-accessible data table, or enter a worksheet row. Use **Go to linked worksheet row** to open its source. Linked zoom applies to compatible unbounded linear quantile axes. Each available chart has a paged data table and the linked row is identifiable by text weight and a border as well as color.

| Control | Applies to |
| --- | --- |
| Theme, palette, fonts, grid and legend | All available panels, with individual overrides |
| Title and axis labels | All available panels |
| Bounds, log scale and reversed scale | Numeric axes, with positive values required for log |
| Line, marker and band appearance | Panels with the corresponding trace type |
| Worksheet row link | Panels with individual observations and the observation report |
| Quantile zoom | Coefficient, intercept and scenario profiles, calibration, and pinball loss |
