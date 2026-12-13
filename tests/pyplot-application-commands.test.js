const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const markup = readFileSync(join(__dirname, '../pyplot/index.html'), 'utf8');
const modules = Promise.all([
  import('../pyplot/core/application-commands.mjs'),
  import('../pyplot/core/session.mjs'),
  import('../pyplot/core/workspace-binding.mjs'),
]);
const flush = () => new Promise(resolve => setImmediate(resolve));

async function setup(t) {
  const [{ APPLICATION_COMMANDS, bindApplicationCommands }, { WorkspaceSession }, { bindWorkspace }] = await modules;
  const { window } = new JSDOM(markup, { url: 'https://pyplot.invalid/pyplot/' });
  const { document } = window;
  window.HTMLElement.prototype.scrollIntoView = function () {};
  const workspace = document.getElementById('pyplot-member');
  const nav = workspace.querySelector('nav');
  const destination = document.getElementById('pp-dataset-manager');
  const gallery = document.getElementById('pp-theme-gallery');
  const input = document.getElementById('dm-search');
  let user = { id: 'first' };
  let signalAuth;
  let verify = async () => ({ data: 'administrator' });
  let verifications = 0;
  let workerRequests = 0;
  let closed = 0;
  let commands;
  const session = new WorkspaceSession({
    verify: () => { verifications++; return verify(); },
    workerFactory: () => ({
      closed: false,
      request: async () => { workerRequests++; return { datasets: [] }; },
      close() { this.closed = true; closed++; },
    }),
    onState(state) {
      workspace.hidden = state !== 'ready';
      if (state !== 'ready') commands?.clear();
    },
  });
  const binding = bindWorkspace({
    auth: { getUser: () => user, onChange: listener => { signalAuth = listener; listener(user); } },
    session, document, window,
  });
  commands = bindApplicationCommands({ document, authorize: binding.authorize, getState: () => session.state });
  t.after(() => { commands.dispose(); binding.dispose(); window.close(); });
  for (const { target } of APPLICATION_COMMANDS.filter(command => command.target)) document.getElementById(target).hidden = false;
  await flush();
  return {
    window, document, nav, destination, gallery, input, commands, session, binding, APPLICATION_COMMANDS,
    setRole: role => { verify = async () => ({ data: role }); },
    pauseCheck: () => {
      let release;
      const response = new Promise(resolve => { release = resolve; });
      verify = () => response;
      return role => release({ data: role });
    },
    switchAccount: id => { user = id ? { id } : null; signalAuth(user); },
    counts: () => ({ verifications, workerRequests, closed }),
  };
}

test('commands have stable IDs, unique scoped shortcuts and explicit unavailable reasons', async t => {
  const view = await setup(t);
  const { commands, APPLICATION_COMMANDS, nav } = view;
  assert.equal(new Set(APPLICATION_COMMANDS.map(command => command.id)).size, APPLICATION_COMMANDS.length);
  const links = [...nav.querySelectorAll('a')];
  assert.equal(new Set(links.map(link => link.getAttribute('aria-keyshortcuts'))).size, links.length);
  assert.equal(links.length, APPLICATION_COMMANDS.filter(command => command.target).length);
  assert.deepEqual(commands.capability('data.datasets'), { enabled: true, reason: null });
  assert.deepEqual(commands.capability('graph.create'), { enabled: false, reason: 'The plot designer is planned for Phase 3.' });
  assert.deepEqual(commands.capability('__proto__'), { enabled: false, reason: 'Unknown workspace command.' });
  view.destination.hidden = true;
  assert.match(commands.capability('data.datasets').reason, /unavailable/);
  assert.equal((await commands.execute('data.datasets')).enabled, false);
  assert.equal(view.counts().verifications, 1);
  assert.equal(view.window.location.hash, '');
});

test('click, focused key and internal link use verified navigation and preserve fragment history', async t => {
  const view = await setup(t);
  const { window, document, nav, destination, gallery } = view;
  nav.querySelector('a[href="#pp-dataset-manager"]').click();
  await flush();
  assert.equal(window.location.hash, '#pp-dataset-manager');
  assert.equal(document.activeElement, destination);
  assert.equal(window.history.length, 2);
  await view.commands.execute('data.datasets');
  assert.equal(window.history.length, 2);
  const link = nav.querySelector('a[href="#pp-dataset-manager"]');
  const keyEvent = new window.KeyboardEvent('keydown', { key: 'g', bubbles: true, cancelable: true });
  link.focus();
  assert.equal(link.dispatchEvent(keyEvent), false);
  await flush();
  assert.equal(window.location.hash, '#pp-theme-gallery');
  assert.equal(document.activeElement, gallery.querySelector('summary'));
  assert.equal(gallery.open, true);
  document.querySelector('#pp-statistical-profile a[href="#pp-dataset-manager"]').click();
  await flush();
  assert.equal(window.location.hash, '#pp-dataset-manager');
  assert.equal(view.counts().workerRequests, 0);
  assert.equal(view.counts().verifications, 5);
});

test('modified, composed, repeated and out-of-navigation keys retain their native handling', async t => {
  const view = await setup(t);
  const { window, nav, input } = view;
  const link = nav.querySelector('a');
  for (const options of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }, { repeat: true }, { isComposing: true }]) {
    assert.equal(link.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'g', bubbles: true, cancelable: true, ...options })), true);
  }
  assert.equal(input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'g', bubbles: true, cancelable: true })), true);
  await flush();
  assert.equal(window.location.hash, '');
  assert.equal(view.counts().verifications, 1);
});

test('role denial and account changes during verification cannot navigate', async t => {
  const view = await setup(t);
  const release = view.pauseCheck();
  const first = view.commands.execute('data.datasets');
  release('registered');
  assert.equal((await first).enabled, false);
  assert.equal(view.window.location.hash, '');
  assert.equal(view.session.state, 'denied');
  assert.equal(view.counts().closed, 1);

  view.setRole('administrator');
  view.switchAccount('second');
  await flush();
  const late = view.pauseCheck();
  const pending = view.commands.execute('view.theme-gallery');
  view.setRole('administrator');
  view.switchAccount('third');
  late('administrator');
  assert.equal((await pending).enabled, false);
  assert.equal(view.window.location.hash, '');
  assert.equal(view.gallery.open, false);
  await flush();
  assert.equal(view.session.ownerId, 'third');
  assert.equal((await view.commands.execute('view.theme-gallery')).enabled, true);
});

test('last navigation wins, shares its role recheck, and dispose blocks late activation', async t => {
  const view = await setup(t);
  let release = view.pauseCheck();
  const stale = view.commands.execute('view.theme-gallery');
  const latest = view.commands.execute('data.datasets');
  release('administrator');
  assert.equal((await stale).enabled, false);
  assert.equal((await latest).enabled, true);
  assert.equal(view.window.location.hash, '#pp-dataset-manager');
  assert.equal(view.counts().verifications, 2);
  release = view.pauseCheck();
  const pending = view.commands.execute('view.theme-gallery');
  view.commands.dispose();
  release('administrator');
  assert.equal((await pending).enabled, false);
  assert.equal(view.gallery.open, false);
});
