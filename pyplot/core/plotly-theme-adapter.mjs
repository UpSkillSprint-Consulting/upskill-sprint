import { DEFAULT_THEME_ID, getPalette, getTheme } from './theme-catalog.mjs';

function colorScale(colors) {
  return colors.map((color, index) => [index / (colors.length - 1), color]);
}

function axisDefaults(colors) {
  return {
    showline: true,
    linecolor: colors.axis,
    tickcolor: colors.axis,
    tickfont: { color: colors.mutedText },
    gridcolor: colors.grid,
    zerolinecolor: colors.axis,
  };
}

export function createPlotlyThemeTemplate(themeId = DEFAULT_THEME_ID, overrides = {}) {
  const theme = getTheme(themeId);
  if (!theme) throw new RangeError('Unknown PyPlot theme ID');

  const { colors, typography, marks, paletteIds } = theme;
  const replacementPalette = getPalette(overrides.paletteId);
  const categorical = replacementPalette?.kind === 'categorical'
    ? replacementPalette.colors
    : getPalette(paletteIds.categorical).colors;
  const sequential = getPalette(paletteIds.sequential).colors;
  const diverging = getPalette(paletteIds.diverging).colors;

  return {
    layout: {
      paper_bgcolor: colors.paper,
      plot_bgcolor: overrides.plotColor ?? colors.plot,
      font: { family: typography.family, size: overrides.fontSize ?? typography.size, color: overrides.textColor ?? colors.text },
      title: { font: { size: typography.titleSize } },
      xaxis: axisDefaults(colors),
      yaxis: axisDefaults(colors),
      colorway: [...categorical],
      colorscale: {
        sequential: colorScale(sequential),
        // Map the high end of the catalog ramp to the most negative values.
        sequentialminus: colorScale([...sequential].reverse()),
        diverging: colorScale(diverging),
      },
    },
    data: {
      scatter: [{
        type: 'scatter',
        line: { width: overrides.lineWidth ?? marks.lineWidth },
        marker: { size: overrides.markerSize ?? marks.markerSize },
      }],
    },
  };
}
