const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const source = file => readFileSync(path.join(__dirname, '..', file), 'utf8');

test('application icon IDs use original, distinct, decorative SVG drawings', async () => {
  const { APPLICATION_ICON_IDS, createApplicationIcon } = await import('../pyplot/core/application-icons.mjs');
  const { window } = new JSDOM('');
  try {
    const motifs = {
      graph: ['axes', 'bars'],
      scatterplot: ['axes', 'points'],
      'scatter-3d': ['axes', 'points'],
      'marginal-plot': ['axes', 'points', 'marginals'],
      residual360: ['axes', 'points', 'fit'],
      'scatter-bubble-fusion': ['axes', 'bubbles'],
      'scatter-trio': ['axes', 'points', 'fit'],
      histogram: ['axes', 'bars'],
      pareto: ['axes', 'bars', 'line'],
      'time-series': ['axes', 'trend', 'ticks'],
      'bar-chart': ['axes', 'bars'],
      'tornado': ['axes', 'bars'],
      'one-way-anova': ['axes', 'boxes', 'means'],
      'two-way-anova': ['axes', 'first', 'second'],
      'one-sample-t': ['axes', 'box', 'target'],
      'two-sample-t': ['axes', 'boxes', 'difference'],
      'paired-t': ['axes', 'points', 'pairs'],
      boxviolin: ['axes', 'box', 'violin'],
      'box-histogram': ['box', 'bars'],
      raincloud: ['cloud', 'box', 'points'],
      violin: ['axes', 'violin'],
      'generalized-scatter-matrix': ['matrix','bars','box','points','curve'],
      'scatter-matrix': ['matrix', 'points'],
      'correlation-heatmap': ['matrix', 'diagonal'],
      'correlation-bubble-matrix': ['matrix', 'bubbles'],
      density: ['axes', 'curve'],
      ecdf: ['axes', 'steps'],
      probability: ['axes', 'line', 'points'],
      'probability-distributions': ['axes', 'line', 'steps'],
      'distribution-fit-comparison': ['grid', 'fit', 'points'],
      'ecdf-probability': ['axes', 'steps', 'line', 'points'],
      boxplot: ['axes', 'box'],
      stat: ['sigma'],
      doe: ['cube', 'vertices'],
      control: ['limit', 'limit', 'centerline', 'observations', 'points'],
      capability: ['axis', 'curve', 'limit', 'limit'],
      regression: ['axes', 'fit', 'points'],
      'quantile-regression': ['axes', 'fits'],
      new: ['document', 'plus'],
      open: ['folder'],
      save: ['disk'],
      import: ['spreadsheet', 'arrow'],
      'quick-import': ['document', 'lightning'],
      paste: ['board', 'cells'],
      format: ['tracks', 'handles'],
      print: ['printer'],
      undo: ['arrow'],
      redo: ['arrow'],
      help: ['circle', 'question'],
    };
    assert.deepEqual(APPLICATION_ICON_IDS, Object.keys(motifs));
    assert.ok(Object.isFrozen(APPLICATION_ICON_IDS));
    const drawings = new Set();
    for (const id of APPLICATION_ICON_IDS) {
      const icon = createApplicationIcon(window.document, id);
      assert.equal(icon.namespaceURI, 'http://www.w3.org/2000/svg');
      assert.equal(icon.getAttribute('viewBox'), '0 0 24 24');
      assert.equal(icon.getAttribute('stroke'), 'currentColor');
      assert.equal(icon.getAttribute('aria-hidden'), 'true');
      assert.equal(icon.getAttribute('focusable'), 'false');
      assert.equal(icon.hasAttribute('id'), false);
      const paths = [...icon.children];
      assert.ok(paths.every(item => item.localName === 'path' && item.getAttribute('d').startsWith('M')));
      assert.deepEqual(paths.map(item => item.dataset.part), motifs[id]);
      drawings.add(paths.map(item => item.getAttribute('d')).join('|'));
      for (const line of icon.querySelectorAll('[data-part="limit"]')) {
        assert.notEqual(line.getAttribute('stroke-dasharray'),
          icon.querySelector('[data-part="centerline"]')?.getAttribute('stroke-dasharray'));
      }
    }
    assert.equal(drawings.size, APPLICATION_ICON_IDS.length);
    assert.notEqual(createApplicationIcon(window.document, 'save'), createApplicationIcon(window.document, 'save'));
    assert.throws(() => createApplicationIcon(window.document, '__proto__'), RangeError);
  } finally {
    window.close();
  }
});

function luminance(hex) {
  const channels = [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

test('application token pairs have sufficient contrast on each surface', () => {
  const css = source('pyplot/application.css');
  const palettes = [...css.matchAll(/\.pp-app \{([^}]+)\}/g)].slice(0, 2).map(([,body]) =>
    Object.fromEntries([...body.matchAll(/--pp-app-([a-z-]+): (#[0-9a-f]{6});/g)].map(([,name,value]) => [name, value])));
  assert.equal(palettes.length, 2);
  for (const tokens of palettes) {
    function contrast(first, second, minimum) {
      const values = [luminance(tokens[first]), luminance(tokens[second])].sort((a, b) => a - b);
      assert.ok((values[1] + 0.05) / (values[0] + 0.05) >= minimum, first + ' on ' + second);
    }
    for (const background of ['canvas', 'surface', 'subtle']) {
      for (const foreground of ['text', 'muted', 'accent']) contrast(foreground, background, 4.5);
      for (const foreground of ['focus', 'limit', 'border']) contrast(foreground, background, 3);
    }
    contrast('on-accent', 'accent', 4.5);
  }
});

test('workspace only annotates existing labeled actions and loads scoped application tokens', async () => {
  const { APPLICATION_ICON_IDS } = await import('../pyplot/core/application-icons.mjs');
  const { window } = new JSDOM(source('pyplot/index.html'));
  try {
    const document = window.document;
    const actions = [...document.querySelectorAll('[data-pp-icon]')];
    assert.deepEqual(actions.map(action => action.id), ['wp-new', 'wp-save', 'wp-save-as']);
    for (const action of actions) {
      assert.equal(action.localName, 'button');
      assert.equal(action.type, 'button');
      assert.ok(action.closest('.pp-app'));
      assert.ok(action.textContent.trim() && APPLICATION_ICON_IDS.includes(action.dataset.ppIcon));
    }
    assert.ok(document.querySelector('link[rel=stylesheet][href="/pyplot/application.css"]'));
    assert.doesNotMatch(source('pyplot/core/plotly-theme-adapter.mjs'), /pp-app|application-icons/);
  } finally {
    window.close();
  }
});
