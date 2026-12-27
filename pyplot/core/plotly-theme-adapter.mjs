import { DARK_STANDARD_THEME, DEFAULT_THEME_ID, getPalette, getTheme } from './theme-catalog.mjs';
import { LIGHT_STANDARD_ID, followsPage, pageIsDark } from './page-colors.mjs';

const channels = color => [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16));
const luminance = color => channels(color).reduce((sum, value, index) => {
  const c = value / 255;
  return sum + [.2126, .7152, .0722][index] * (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
}, 0);

/** Lightens a color until it stands out from a dark background (WCAG asks 3:1 for graphics and 4.5:1 for small text). */
export function brighten(color, background, ratio = 3) {
  const target = ratio * (luminance(background) + .05) - .05;
  let result = color;
  for (let step = 1; luminance(result) < target && step <= 20; step += 1) {
    result = '#' + channels(color).map(value => Math.round(value + (255 - value) * step / 20).toString(16).padStart(2, '0')).join('');
  }
  return result;
}

/** A built-in line or label color for this plot area: unchanged on a light one, brighter on a dark one. */
export const markColor = (color, background) =>
  /^#[0-9a-f]{6}$/i.test(background) && luminance(background) < .18 ? brighten(color, background, 4.5) : color;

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
  const onDarkPage = pageIsDark() && followsPage(themeId, overrides);
  const theme = onDarkPage ? DARK_STANDARD_THEME : getTheme(themeId === LIGHT_STANDARD_ID ? DEFAULT_THEME_ID : themeId);
  if (!theme) throw new RangeError('Unknown PyPlot theme ID');

  const { colors, typography, marks, paletteIds } = theme;
  const replacementPalette = getPalette(overrides.paletteId);
  const categorical = replacementPalette?.kind === 'categorical'
    ? (onDarkPage ? replacementPalette.colors.map(color => brighten(color, colors.plot)) : replacementPalette.colors)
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
