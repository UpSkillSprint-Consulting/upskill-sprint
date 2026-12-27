// Tool windows (owner request 2026-12-14): every menu tool opens as a
// floating, movable, resizable, closable window. The plot area (output only)
// and the worksheet stay docked in the background.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');
const markup = readFileSync(join(__dirname, '../pyplot/index.html'), 'utf8');
const modules = Promise.all([import('../pyplot/core/application-shell.mjs'), import('../pyplot/core/application-commands.mjs'), import('../pyplot/core/tool-windows.mjs')]);

async function setup(t) {
  const [{ createApplicationShell }, { bindApplicationCommands }] = await modules;
  const { window } = new JSDOM(markup, { url: 'https://pyplot.invalid/pyplot/', pretendToBeVisual: true });
  t.after(() => window.close());
  const { document } = window;
  window.HTMLElement.prototype.scrollIntoView = () => {};
  // jsdom has no layout: give the window layer a size.
  window.HTMLElement.prototype.getBoundingClientRect = function () {
    return this.classList?.contains('pp-tool-window-layer') ? { left: 0, top: 0, width: 1200, height: 700, right: 1200, bottom: 700 } : { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 };
  };
  const shell = createApplicationShell(document);
  const commands = bindApplicationCommands({ document, getState: () => 'ready', authorize: async () => () => true, reveal: shell.reveal, canReveal: shell.canReveal });
  t.after(() => commands.dispose());
  shell.attach(commands, () => {}, () => {});
  document.getElementById('pyplot-member').hidden = false;
  for (const id of ['pp-dataset-manager', 'pp-explorer', 'pe-work', 'pp-statistical-profile', 'pp-theme-gallery']) { const e = document.getElementById(id); if (e) e.hidden = false; }
  shell.show('ready');
  await new Promise(r => setImmediate(r));
  return { window, document, shell, commands, win: id => document.getElementById(id).closest('.pp-tool-window') };
}

test('plot area and worksheet stay docked; tools open as windows in front of them', async t => {
  const { document, commands, win } = await setup(t);
  const work = document.querySelector('.pp-shell-work');
  const docked = [...work.children];
  assert.ok(docked[0].classList.contains('pp-shell-results'), 'plot area is docked first');
  assert.equal(docked.at(-1).id, 'pp-worksheet-pane');
  assert.equal(document.querySelector('.pp-shell-results').closest('.pp-tool-window'), null, 'plot area is not a window');
  assert.equal(document.querySelector('.pp-result-workspace').closest('.pp-tool-window'), null, 'output stays in the plot area');
  for (const tool of document.querySelectorAll('.pp-shell-results > .pp-shell-tool:not(.pp-result-workspace)')) assert.fail('a tool is still in the plot area: ' + tool.textContent.slice(0, 40));
  const layer = document.querySelector('.pp-tool-window-layer');
  for (const w of layer.children) assert.equal(w.hidden, true, 'no window is open at start');
  await commands.execute('data.datasets');
  const manager = win('pp-dataset-manager');
  assert.equal(manager.hidden, false);
  assert.equal(manager.getAttribute('role'), 'dialog');
  assert.equal(manager.getAttribute('aria-modal'), 'false');
  assert.equal(document.getElementById(manager.getAttribute('aria-labelledby')).textContent, 'Dataset manager');
  assert.match(manager.style.width, /px$/);
  await commands.execute('stat.profile');
  const profile = win('pp-statistical-profile');
  assert.equal(profile.hidden, false);
  assert.equal(manager.hidden, false, 'several windows stay open');
  assert.ok(Number(profile.style.zIndex) > Number(manager.style.zIndex), 'the newest window is in front');
  assert.notEqual(profile.style.left, manager.style.left, 'new windows cascade');
  manager.dispatchEvent(new document.defaultView.PointerEvent('pointerdown', { bubbles: true }));
  assert.ok(Number(manager.style.zIndex) > Number(profile.style.zIndex), 'clicking a window brings it to the front');
  assert.ok(manager.classList.contains('pp-tool-window-active'));
});

test('windows move, resize, maximize and close from the keyboard and controls', async t => {
  const { window, document, commands, win } = await setup(t);
  await commands.execute('stat.profile');
  const w = win('pp-statistical-profile'), bar = w.querySelector('.pp-tool-window-titlebar');
  const key = (k, shiftKey = false) => bar.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true }));
  const x = parseInt(w.style.left), width = parseInt(w.style.width);
  key('ArrowRight'); key('ArrowRight');
  assert.equal(parseInt(w.style.left), x + 32);
  key('ArrowRight', true);
  assert.equal(parseInt(w.style.width), width + 16);
  for (let i = 0; i < 200; i++) key('ArrowLeft');
  assert.ok(parseInt(w.style.left) + parseInt(w.style.width) >= 64, 'part of the window stays reachable');
  for (let i = 0; i < 100; i++) key('ArrowUp', true);
  assert.ok(parseInt(w.style.width) >= 320 && parseInt(w.style.height) >= 200, 'minimum size kept');
  const max = w.querySelector('.pp-tool-window-actions button[aria-pressed]');
  assert.equal(max.getAttribute('aria-label'), 'Maximize Statistical profile window');
  max.click();
  assert.ok(w.classList.contains('pp-tool-window-maximized'));
  assert.equal(max.getAttribute('aria-pressed'), 'true');
  key('Enter');
  assert.ok(!w.classList.contains('pp-tool-window-maximized'));
  bar.focus();
  key('Escape');
  assert.equal(w.hidden, true);
  await commands.execute('stat.profile');
  assert.equal(w.hidden, false, 'a closed window opens again');
  w.querySelector('button[aria-label="Close Statistical profile window"]').click();
  assert.equal(w.hidden, true);
});

test('cascade and close all act on open windows; output shows in the docked plot area', async t => {
  const { document, shell, commands, win } = await setup(t);
  const controls = document.querySelector('.pp-tool-window-controls');
  assert.equal(controls.hidden, true);
  await commands.execute('data.datasets');
  await commands.execute('stat.profile');
  assert.equal(controls.hidden, false);
  [...controls.querySelectorAll('button')].find(b => b.textContent === 'Cascade windows').click();
  const a = win('pp-dataset-manager'), b = win('pp-statistical-profile');
  assert.equal(parseInt(b.style.left) - parseInt(a.style.left), 28);
  shell.resultSurface.reveal(true);
  const output = document.querySelector('.pp-result-workspace');
  assert.equal(output.hidden, false);
  assert.equal(output.closest('.pp-tool-window'), null);
  assert.equal(a.hidden, false, 'showing output does not close tool windows');
  shell.resultSurface.reveal(false);
  assert.equal(output.hidden, true);
  const closeAll = [...controls.querySelectorAll('button')].find(b => b.textContent === 'Close all windows');
  closeAll.focus();
  closeAll.click();
  assert.equal(a.hidden, true); assert.equal(b.hidden, true); assert.equal(controls.hidden, true);
  const worksheetToggle = document.querySelector('button[aria-controls="pp-worksheet-pane"]');
  assert.equal(document.activeElement, worksheetToggle);
  await commands.execute('stat.profile');
  shell.show('denied');
  assert.equal(b.hidden, true, 'leaving the ready state closes every window');
});

test('a window opened before layout keeps its preferred size once the workspace has one', async () => {
  const [, , { createToolWindowManager }] = await modules;
  const { window } = new JSDOM('<div id="layer"></div><div id="tool"><h2>Workspaces</h2></div>', { pretendToBeVisual: true });
  const { document } = window;
  const layer = document.getElementById('layer');
  let size = { width: 0, height: 0 };
  layer.getBoundingClientRect = () => ({ left: 0, top: 0, right: size.width, bottom: size.height, ...size });
  const manager = createToolWindowManager({ document, layer, onFocusFallback: () => {}, onChange: () => {} });
  const host = document.getElementById('tool');
  manager.register(host);
  manager.open(host);
  assert.equal(host.style.height, '200px', 'no layout yet: minimum size');
  manager.close(host);
  size = { width: 1200, height: 700 };
  manager.open(host);
  assert.equal(host.style.height, '560px', 'preferred size once the workspace is laid out');
  const bar = host.querySelector('.pp-tool-window-titlebar');
  bar.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowUp', shiftKey: true, bubbles: true }));
  manager.close(host); manager.open(host);
  assert.equal(host.style.height, '544px', 'a size the user chose is kept');
  window.close();
});

test('opening a tool scrolls inside its window and never lifts its title bar off the page', async t => {
  const { window, document, commands, win } = await setup(t);
  const scrolled = [];
  window.HTMLElement.prototype.scrollIntoView = function (options) { scrolled.push([this.className || this.id, options.block]); };
  await commands.execute('data.datasets');
  await commands.execute('stat.profile');
  assert.deepEqual(scrolled, [['pp-tool-window-titlebar', 'nearest'], ['pp-tool-window-titlebar', 'nearest']]);

  // A target further down an already scrolled window is reached by scrolling the window body.
  const target = document.getElementById('pp-dataset-manager');
  const body = target.closest('.pp-tool-window-body');
  body.style.paddingTop = '12px';
  body.scrollTop = 30;
  body.getBoundingClientRect = () => ({ top: 100 });
  target.getBoundingClientRect = () => ({ top: 352 });
  await commands.execute('data.datasets');
  assert.equal(body.scrollTop, 270);
  assert.equal(win('pp-dataset-manager').hidden, false);

  // Docked views still align with the top of the page.
  scrolled.length = 0;
  await commands.execute('view.explorer');
  assert.deepEqual(scrolled.map(([, block]) => block), ['start']);
});

test('every analysis setup keeps its run button in a footer', async t => {
  const { document, shell } = await setup(t);
  for (const id of ['pp-one-sample-t', 'pp-two-sample-t', 'pp-paired-t', 'pp-one-way-anova', 'pp-two-way-anova', 'pp-capability', 'pp-run-chart']) {
    const target = document.getElementById(id);
    assert.ok(target, id);
    if (!target.querySelector('form')) target.insertAdjacentHTML('beforeend', '<form><button type="submit">Create</button><button type="button">Cancel calculation</button></form>');
    shell.reveal(target);
    shell.reveal(target);
    assert.equal(target.querySelectorAll('.pp-plot-setup-footer').length, 1, id);
    assert.ok(target.querySelector('.pp-plot-setup-footer button[type=submit]'), id);
  }
});

test('each setup window and its button carry the name of the tool that opened it', async t => {
  const { document, commands } = await setup(t);
  const { PLOT_COMMANDS } = await import('../pyplot/core/application-commands.mjs');
  for (const { id, label, target } of PLOT_COMMANDS) {
    const section = document.getElementById(target);
    section.hidden = false;
    await commands.execute(id);
    const shown = section.closest('.pp-tool-window');
    assert.equal(shown.hidden, false, id);
    assert.equal(document.getElementById(shown.getAttribute('aria-labelledby')).textContent, label);
  }
  // One name for importing and one for projects, wherever they appear.
  const words = [...document.querySelectorAll('.pp-shell-menubar button, .pp-shell-menubar a, .pp-shell-navigator button, .pp-shell-welcome button, #pp-workspace-persistence')].map(item => item.textContent).join('\n');
  assert.doesNotMatch(words, /(New|Save|Saved|this|Export|Untitled) workspace|Workspaces|Workspace settings|Open file/);
  assert.match(words, /Import data/);
  assert.match(words, /Open project/);
});

test('Escape closes a window from any field in it, and clears a filled search box first', async t => {
  const { window, document, commands, win } = await setup(t);
  await commands.execute('data.datasets');
  const manager = win('pp-dataset-manager'), search = manager.querySelector('input[type="search"]');
  const escape = target => {
    const event = new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  let searched = 0;
  search.addEventListener('input', () => { searched++; });
  search.value = 'pipe';
  escape(search);
  assert.equal(manager.hidden, false);
  assert.deepEqual([search.value, searched], ['', 1]);
  const inner = manager.querySelector('select');
  inner.addEventListener('keydown', event => event.preventDefault(), { once: true });
  escape(inner);
  assert.equal(manager.hidden, false, 'a control that used Escape keeps the window open');
  assert.equal(escape(inner), true);
  assert.equal(manager.hidden, true);
});

test('a reopened window, and the one behind a closed window, show the active edge', async t => {
  const { document, commands, win } = await setup(t);
  const active = () => [...document.querySelectorAll('.pp-tool-window-active')];
  await commands.execute('data.datasets');
  const manager = win('pp-dataset-manager');
  manager.querySelector('[title^="Close"]').click();
  assert.deepEqual(active(), []);
  await commands.execute('data.datasets');
  assert.deepEqual(active(), [manager]);
  await commands.execute('graph.histogram');
  const histogram = win('pp-statistical-profile');
  assert.deepEqual(active(), [histogram]);
  histogram.querySelector('[title^="Close"]').click();
  assert.deepEqual(active(), [manager]);
});

test('windows share one accent, one font and one input style', () => {
  const css = name => readFileSync(join(__dirname, '../pyplot', name), 'utf8');
  const [wizard, app] = [css('wizard.css'), css('application.css')];
  const accents = [...app.matchAll(/--pp-app-accent: (#\w+)/g)].map(match => match[1]);
  assert.deepEqual([...wizard.matchAll(/--pp-accent:(#\w+)/g)].map(match => match[1]), accents.slice(0, 2));
  assert.match(wizard, /button\.pp-primary\{background:var\(--pp-accent\);color:var\(--pp-on-accent\)/);
  assert.match(app, /\.pp-app :is\(h1, h2, h3, h4, h5, h6\) \{ font-family: inherit; \}/);
  assert.match(wizard, /:where\(\.pp-wizard\) :where\(input:not\(/);
});
