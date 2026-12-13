const assert = require('node:assert/strict');
const test = require('node:test');

const adapter = import('../pyplot/core/plotly-theme-adapter.mjs');
const catalog = import('../pyplot/core/theme-catalog.mjs');

test('Plotly templates map each preset to layout, axis and scatter defaults', async () => {
  const { createPlotlyThemeTemplate } = await adapter;
  const { DEFAULT_THEME_ID, listThemes } = await catalog;
  assert.deepEqual(createPlotlyThemeTemplate(), createPlotlyThemeTemplate(DEFAULT_THEME_ID));

  for (const { id, colors, typography, marks } of listThemes()) {
    const { layout, data } = createPlotlyThemeTemplate(id);
    assert.equal(layout.paper_bgcolor, colors.paper, id);
    assert.equal(layout.plot_bgcolor, colors.plot, id);
    assert.deepEqual(layout.font, { family: typography.family, size: typography.size, color: colors.text }, id);
    assert.deepEqual(layout.title, { font: { size: typography.titleSize } }, id);
    for (const axis of [layout.xaxis, layout.yaxis]) {
      assert.deepEqual(axis, {
        showline: true,
        linecolor: colors.axis,
        tickcolor: colors.axis,
        tickfont: { color: colors.mutedText },
        gridcolor: colors.grid,
        zerolinecolor: colors.axis,
      }, id);
    }
    assert.deepEqual(data.scatter, [{
      type: 'scatter', line: { width: marks.lineWidth }, marker: { size: marks.markerSize },
    }], id);
  }
});

test('Plotly receives categorical colors and ordered normalized positive, negative and diverging scales', async () => {
  const { createPlotlyThemeTemplate } = await adapter;
  const { getPalette, listThemes } = await catalog;
  for (const { id, paletteIds } of listThemes()) {
    const { colorway, colorscale } = createPlotlyThemeTemplate(id).layout;
    const sequential = getPalette(paletteIds.sequential).colors;
    const diverging = getPalette(paletteIds.diverging).colors;
    assert.deepEqual(colorway, getPalette(paletteIds.categorical).colors, id);
    for (const [kind, colors] of [
      ['sequential', sequential], ['sequentialminus', [...sequential].reverse()], ['diverging', diverging],
    ]) {
      const stops = colorscale[kind];
      assert.deepEqual(stops.map(stop => stop[1]), colors, `${id} ${kind}`);
      assert.deepEqual(stops.map(stop => stop[0]), colors.map((_, i) => i / (colors.length - 1)), `${id} ${kind}`);
    }
    assert.equal(colorscale.diverging[(diverging.length - 1) / 2][0], 0.5, id);
  }
});

test('templates are independent mutable renderer inputs and do not alter the catalog', async () => {
  const { createPlotlyThemeTemplate } = await adapter;
  const before = createPlotlyThemeTemplate('dark-analytics');
  const changed = createPlotlyThemeTemplate('dark-analytics');
  changed.layout.colorway[0] = '#000000';
  changed.layout.colorscale.sequential[0][1] = '#000000';
  changed.layout.xaxis.tickfont.color = '#000000';
  changed.data.scatter[0].marker.size = 15;
  assert.deepEqual(changed.layout.yaxis, before.layout.yaxis);
  assert.deepEqual(createPlotlyThemeTemplate('dark-analytics'), before);
});

test('unknown theme IDs are rejected instead of silently styling a different theme', async () => {
  const { createPlotlyThemeTemplate } = await adapter;
  for (const id of ['missing-theme', 'constructor', null]) {
    assert.throws(() => createPlotlyThemeTemplate(id), RangeError);
  }
});
