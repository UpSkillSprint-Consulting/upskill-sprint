const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const index = readFileSync(join(__dirname, '../pyplot/index.html'), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

async function toggle(root, open) {
  const toggled = new Promise(resolve => root.addEventListener('toggle', resolve, { once: true }));
  root.open = open;
  await toggled;
  await settle();
}

async function setup(t, load, savedThemes) {
  const { createThemeGallery } = await import('../pyplot/core/theme-gallery.mjs');
  const dom = new JSDOM(index);
  t.after(() => dom.window.close());
  const root = dom.window.document.getElementById('pp-theme-gallery');
  const plots = [];
  const purged = [];
  const renderer = {
    react(host, traces, layout) { plots.push({ host, traces, layout }); },
    purge(host) { purged.push(host); },
  };
  let loads = 0;
  const gallery = createThemeGallery(root, {
    savedThemes,
    loadRenderer: () => {
      loads++;
      return load ? load(renderer) : renderer;
    },
  });
  const radios = Array.from(root.querySelectorAll('input[type=radio]'));
  const status = root.querySelector('[role=status]');
  return { gallery, root, radios, status, plots, purged, loads: () => loads };
}

// Keep the baseline test name stable for the regression comparison. The assertions cover the full catalog.
test('gallery lazily renders all 24 catalog presets with a single chart and sample input', async t => {
  const { listThemes, DEFAULT_THEME_ID } = await import('../pyplot/core/theme-catalog.mjs');
  const view = await setup(t);
  assert.equal(view.root.hidden, true);
  assert.deepEqual(view.radios.map(input => input.value), listThemes().map(theme => theme.id));
  assert.equal(view.radios.find(input => input.checked).value, DEFAULT_THEME_ID);
  view.gallery.show('ready');
  assert.equal(view.root.hidden, false);
  assert.equal(view.loads(), 0);
  await toggle(view.root, true);
  for (const [index, theme] of listThemes().entries()) {
    view.radios[index].click();
    await settle();
    assert.equal(view.plots.at(-1).layout.title.text, theme.name);
    assert.equal(view.plots.at(-1).layout.template.layout.plot_bgcolor, theme.colors.plot);
    assert.equal(view.status.textContent, theme.name + ' preview ready.');
  }
  assert.equal(view.plots.length, listThemes().length);
  assert.equal(new Set(view.plots.map(plot => plot.host)).size, 1);
  assert.deepEqual(view.plots.at(-1).traces, view.plots[0].traces);
  await toggle(view.root, false);
  assert.deepEqual(view.purged, [view.plots[0].host]);
  assert.equal(view.root.querySelectorAll('.pp-theme-plot').length, 0);
});

test('role loss stops a pending preview and resets the selected theme', async t => {
  const { DEFAULT_THEME_ID } = await import('../pyplot/core/theme-catalog.mjs');
  let finishLoad;
  const view = await setup(t, renderer => new Promise(resolve => { finishLoad = () => resolve(renderer); }));
  view.gallery.show('ready');
  await toggle(view.root, true);
  view.radios[3].click();
  view.gallery.show('denied');
  finishLoad();
  await settle();
  assert.equal(view.root.hidden, true);
  assert.equal(view.root.open, false);
  assert.equal(view.radios.find(input => input.checked).value, DEFAULT_THEME_ID);
  assert.equal(view.plots.length, 0);
  assert.equal(view.root.querySelectorAll('.pp-theme-plot').length, 0);
  assert.equal(view.status.textContent, '');
});

test('gallery retries a failed renderer load and uses the latest selection', async t => {
  let attempt = 0;
  let finishLoad;
  const view = await setup(t, renderer => {
    if (++attempt === 1) return Promise.reject(new Error('offline'));
    return new Promise(resolve => { finishLoad = () => resolve(renderer); });
  });
  view.gallery.show('ready');
  await toggle(view.root, true);
  const retry = view.root.querySelector('#pp-theme-preview-retry');
  assert.equal(retry.hidden, false);
  retry.click();
  view.radios[4].click();
  view.radios[5].click();
  finishLoad();
  await settle();
  assert.equal(view.loads(), 2);
  assert.equal(view.plots.length, 1);
  assert.equal(view.plots[0].layout.title.text, 'Minimal Monochrome');
  assert.equal(retry.hidden, true);
  view.gallery.show('suspended');
  assert.equal(view.root.hidden, true);
  assert.deepEqual(view.purged, [view.plots[0].host]);
});

function enter(root, name, value) {
  const field = root.querySelector('[name="' + name + '"]');
  field.value = value;
  field.dispatchEvent(new root.ownerDocument.defaultView.Event('input', { bubbles: true }));
  return field;
}

test('chart overrides apply across preset changes and reset only the selected chart', async t => {
  const { getPalette, getTheme, DEFAULT_THEME_ID } = await import('../pyplot/core/theme-catalog.mjs');
  const view = await setup(t);
  view.gallery.show('ready');
  await toggle(view.root, true);
  enter(view.root, 'plotColor', '#CCDDEE');
  enter(view.root, 'textColor', '#112233');
  enter(view.root, 'fontSize', '22');
  enter(view.root, 'lineWidth', '5.5');
  enter(view.root, 'markerSize', '12');
  enter(view.root, 'paletteId', 'neon');
  await settle();
  const first = view.plots[0].layout.template;
  const latest = () => view.plots.at(-1).layout.template;
  assert.equal(first.layout.plot_bgcolor, getTheme(DEFAULT_THEME_ID).colors.plot);
  assert.equal(latest().layout.plot_bgcolor, '#CCDDEE');
  assert.equal(latest().layout.font.color, '#112233');
  assert.equal(latest().layout.font.size, 22);
  assert.equal(latest().data.scatter[0].line.width, 5.5);
  assert.equal(latest().data.scatter[0].marker.size, 12);
  assert.deepEqual(latest().layout.colorway, getPalette('neon').colors);
  const anotherPreset = view.radios.find(input => input.value === 'dark-analytics');
  anotherPreset.click();
  await settle();
  assert.equal(latest().layout.plot_bgcolor, '#CCDDEE');
  assert.equal(latest().layout.paper_bgcolor, getTheme('dark-analytics').colors.paper);
  enter(view.root, 'plotColor', '');
  await settle();
  assert.equal(latest().layout.plot_bgcolor, getTheme('dark-analytics').colors.plot);
  assert.equal(latest().layout.font.size, 22);
  view.root.querySelector('[type=reset]').click();
  await settle();
  const { createPlotlyThemeTemplate } = await import('../pyplot/core/plotly-theme-adapter.mjs');
  assert.deepEqual(latest(), createPlotlyThemeTemplate('dark-analytics'));
  assert.equal(anotherPreset.checked, true);
  assert.equal(new Set(view.plots.map(plot => plot.host)).size, 1);
});

test('invalid values leave the last valid preview and access loss clears all edits', async t => {
  const view = await setup(t);
  view.gallery.show('ready');
  await toggle(view.root, true);
  enter(view.root, 'fontSize', '18');
  await settle();
  const rendered = view.plots.length;
  const invalid = enter(view.root, 'fontSize', '100');
  enter(view.root, 'textColor', '<b>');
  await settle();
  assert.equal(invalid.getAttribute('aria-invalid'), 'true');
  assert.equal(view.root.querySelector('#pp-theme-override-error').hidden, false);
  assert.equal(view.plots.length, rendered);
  assert.equal(view.plots.at(-1).layout.template.layout.font.size, 18);
  view.gallery.show('denied');
  assert.equal(invalid.value, '');
  assert.equal(invalid.hasAttribute('aria-invalid'), false);
  assert.equal(view.root.querySelector('#pp-theme-override-error').hidden, true);
});

test('named custom themes restore their base preset and saved formatting for the same administrator', async t => {
  const byAccount = new Map();
  const store = {
    async list(owner) { return [...(byAccount.get(owner) ?? [])]; },
    async save(owner, name, presetId, overrides, isCurrent) {
      assert.equal(isCurrent(), true);
      const theme = { key: name.toLowerCase(), name, presetId, overrides };
      byAccount.set(owner, [...(byAccount.get(owner) ?? []), theme]);
      return theme;
    },
  };
  const view = await setup(t, undefined, store);
  view.gallery.show('ready', 'one');
  await toggle(view.root, true);
  view.radios.find(input => input.value === 'dark-analytics').click();
  enter(view.root, 'lineWidth', '6');
  enter(view.root, 'themeName', 'Night shift');
  const form = view.root.querySelector('#pp-custom-themes');
  form.querySelector('[type=submit]').click();
  await settle();
  assert.deepEqual(byAccount.get('one'), [{
    key: 'night shift', name: 'Night shift', presetId: 'dark-analytics', overrides: { lineWidth: 6 },
  }]);
  view.gallery.show('denied');
  await settle();
  assert.equal(form.hidden, true);
  assert.equal(form.elements.savedTheme.options.length, 1);

  const reopened = await setup(t, undefined, store);
  reopened.gallery.show('ready', 'two');
  await toggle(reopened.root, true);
  const saved = reopened.root.querySelector('[name=savedTheme]');
  assert.equal(saved.options.length, 1);
  reopened.gallery.show('ready', 'one');
  await settle();
  await toggle(reopened.root, true);
  saved.value = 'night shift';
  saved.dispatchEvent(new reopened.root.ownerDocument.defaultView.Event('change'));
  reopened.root.querySelector('#pp-load-custom-theme').click();
  await settle();
  assert.equal(reopened.radios.find(input => input.checked).value, 'dark-analytics');
  assert.equal(reopened.root.querySelector('[name=lineWidth]').value, '6');
  assert.equal(reopened.plots.at(-1).layout.template.data.scatter[0].line.width, 6);
});

test('a late read after access loss cannot reveal a previous account’s themes', async t => {
  let release;
  const view = await setup(t, undefined, {
    list: () => new Promise(resolve => { release = resolve; }),
  });
  view.gallery.show('ready', 'one');
  await toggle(view.root, true);
  view.gallery.show('signed-out');
  release([{ key: 'private', name: 'Private name' }]);
  await settle();
  assert.equal(view.root.querySelector('#pp-custom-themes').hidden, true);
  assert.equal(view.root.querySelector('[name=savedTheme]').options.length, 1);
});

test('the preview is drawn at the size of its frame and again when the window changes', async t => {
  const view = await setup(t);
  const { window } = view.root.ownerDocument.defaultView;
  let resized;
  window.ResizeObserver = class { constructor(callback) { resized = callback; } observe() {} disconnect() { resized = null; } };
  let width = 380;
  Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => width });
  Object.defineProperty(window.HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 420 });
  view.gallery.show('ready');
  await toggle(view.root, true);
  assert.deepEqual([view.plots.at(-1).layout.width, view.plots.at(-1).layout.height], [380, 420]);
  resized();
  width = 700;
  resized();
  await settle();
  assert.equal(view.plots.at(-1).layout.width, 700);
  await toggle(view.root, false);
  assert.equal(resized, null);
});

test('the preview has the toolbar and the resize handle of a result chart', async t => {
  const { createThemeGallery } = await import('../pyplot/core/theme-gallery.mjs');
  const dom = new JSDOM(index);
  t.after(() => dom.window.close());
  const root = dom.window.document.getElementById('pp-theme-gallery');
  let config;
  createThemeGallery(root, { loadRenderer: () => ({ react(...args) { config = args[3]; }, purge() {} }) }).show('ready');
  const handle = root.querySelector('.pp-chart-resize');
  assert.equal(handle.hidden, true);
  await toggle(root, true);
  assert.equal(config.displayModeBar, true);
  assert.deepEqual(config.modeBarButtons.flat(), ['zoom2d', 'pan2d', 'select2d', 'lasso2d', 'zoomIn2d', 'zoomOut2d', 'autoScale2d', 'resetScale2d']);
  assert.equal(handle.hidden, false);
  handle.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  assert.match(root.querySelector('#pp-theme-preview-plot').style.getPropertyValue('--pp-chart-height'), /^\d+px$/);
  await toggle(root, false);
  assert.equal(handle.hidden, true);
});
