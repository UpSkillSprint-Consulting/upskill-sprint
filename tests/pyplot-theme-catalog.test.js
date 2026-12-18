const assert = require('node:assert/strict');
const test = require('node:test');

const catalog = import('../pyplot/core/theme-catalog.mjs');
const hexColor = /^#[0-9A-F]{6}$/;

function relativeLuminance(hex) {
  const channels = hex.slice(1).match(/../g).map(channel => {
    const value = Number.parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(first, second) {
  const a = relativeLuminance(first);
  const b = relativeLuminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

test('the catalog exposes the roadmap themes in a stable order with exact lookups', async () => {
  const { DEFAULT_THEME_ID, getTheme, listThemes } = await catalog;
  const themes = listThemes();

  assert.deepEqual(themes.map(theme => theme.name), [
    'QAT Professional', 'Minitab Classic', 'Seaborn Statistical', 'Scientific Publication',
    'Dark Analytics', 'Minimal Monochrome', 'Tableau Inspired', 'Excel Modern',
    'Engineering Blueprint', 'High Contrast', 'Colour-Blind Accessible', 'Nature Inspired',
    'IEEE Technical', 'Economist Inspired', 'Financial Terminal', 'Corporate Executive',
    'Pastel Statistical', 'Industrial Safety', 'Earth and Mineral', 'Modern Editorial',
    'Ocean Analytics', 'Matplotlib Classic', 'ggplot Inspired', 'Neon Data Science',
    'Arctic Report', 'Ink on Ivory', 'Spectrum Report', 'Rose Quartz',
    'Copper Foundry', 'Midnight Laboratory', 'Evergreen Night', 'Projector Dark',
  ]);
  assert.equal(new Set(themes.map(theme => theme.id)).size, themes.length);
  assert.equal(getTheme(DEFAULT_THEME_ID), themes[0]);
  assert.equal(getTheme('constructor'), null);
  assert.equal(getTheme('QAT Professional'), null);
  for (const theme of themes) {
    assert.match(theme.id, /^[a-z][a-z0-9-]*$/);
    assert.equal(getTheme(theme.id), theme);
    assert.ok(['light', 'dark'].includes(theme.colorScheme));
    assert.ok(theme.typography.size > 0 && theme.typography.titleSize >= theme.typography.size);
    assert.ok(theme.marks.lineWidth > 0 && theme.marks.markerSize > 0);
  }
});

test('palettes contain ordered colors and resolve for their intended use', async () => {
  const { getPalette, listPalettes, listThemes } = await catalog;
  const palettes = listPalettes();

  assert.deepEqual(palettes.map(palette => palette.name), [
    'QAT Standard', 'Tableau Inspired', 'Seaborn Deep', 'Colour-Blind Friendly',
    'Pastel', 'Dark and Bold', 'Earth Tones', 'Ocean', 'Viridis', 'Plasma',
    'Inferno', 'Cividis', 'Cool to Warm', 'Grayscale', 'Neon',
  ]);
  assert.equal(new Set(palettes.map(palette => palette.id)).size, palettes.length);
  assert.equal(getPalette('__proto__'), null);
  assert.deepEqual(listPalettes('unknown'), []);

  const kinds = ['categorical', 'sequential', 'diverging'];
  for (const kind of kinds) {
    const matching = listPalettes(kind);
    assert.ok(matching.length > 0, kind);
    assert.deepEqual(matching, palettes.filter(palette => palette.kind === kind));
  }
  for (const palette of palettes) {
    assert.match(palette.id, /^[a-z][a-z0-9-]*$/);
    assert.ok(kinds.includes(palette.kind));
    assert.equal(getPalette(palette.id), palette);
    assert.ok(palette.colors.length >= 3, palette.id);
    assert.equal(new Set(palette.colors).size, palette.colors.length, palette.id);
    for (const color of palette.colors) assert.match(color, hexColor);
    if (palette.kind === 'diverging') assert.equal(palette.colors.length % 2, 1);
  }
  for (const theme of listThemes()) {
    for (const kind of kinds) {
      assert.equal(getPalette(theme.paletteIds[kind])?.kind, kind, `${theme.id} ${kind}`);
    }
  }
});

test('built-in labels meet 4.5:1 contrast on both chart surfaces', async () => {
  const { listThemes } = await catalog;
  for (const { id, colors } of listThemes()) {
    for (const color of Object.values(colors)) assert.match(color, hexColor);
    for (const surface of ['paper', 'plot']) {
      for (const role of ['text', 'mutedText']) {
        assert.ok(contrast(colors[role], colors[surface]) >= 4.5, `${id} ${role} on ${surface}`);
      }
    }
    assert.ok(contrast(colors.axis, colors.plot) >= 3, `${id} axis on plot`);
  }
});

test('consumers cannot mutate shared preset records or nested values', async () => {
  const { getPalette, getTheme, listPalettes, listThemes } = await catalog;
  const theme = getTheme('dark-analytics');
  const palette = getPalette(theme.paletteIds.categorical);

  for (const shared of [
    listThemes(), listPalettes(), listPalettes('categorical'), theme,
    theme.colors, theme.typography, theme.marks, theme.paletteIds, palette, palette.colors,
  ]) {
    assert.ok(Object.isFrozen(shared));
  }
  assert.throws(() => listThemes().pop(), TypeError);
  assert.equal(Reflect.set(theme.colors, 'text', '#000000'), false);
  assert.equal(Reflect.set(palette.colors, 0, '#000000'), false);
});
