const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const modules = Promise.all([
  import('../pyplot/core/workspace-operation-manager.mjs'),
  import('../pyplot/core/workspace-operation-view.mjs'),
  import('../pyplot/core/data-error.mjs'),
]);
const tick = () => new Promise(resolve => setImmediate(resolve));

async function fixture(onChange) {
  const [{ createWorkspaceOperationManager }, , { DataError }] = await modules;
  const flights = [];
  const events = [];
  const operations = createWorkspaceOperationManager((operation, args, options) =>
    new Promise((resolve, reject) => flights.push({ operation, args, options, resolve, reject })), {
    onChange(state) { events.push(state); onChange?.(state); },
  });
  return { operations, flights, events, DataError };
}

test('the shared lane serializes workspace requests, owns progress and advances after failure', async () => {
  const { operations, flights, events, DataError } = await fixture();
  const progress = [];
  const first = operations.request('analysisData', { action: 'prepare' }, { onProgress: (...args) => progress.push(args) });
  const second = operations.request('list');
  await tick();
  assert.equal(flights.length, 1);
  assert.equal(operations.getState().queued, 1);
  assert.equal(operations.getState().active.operation, 'analysisData');
  assert.equal(operations.getState().active.canCancel, false);
  flights[0].options.onProgress(2, 10);
  flights[0].options.onProgress(1, 10);
  flights[0].options.onProgress(6, 11);
  flights[0].options.onProgress(5, 10);
  assert.deepEqual(progress, [[2,10], [5,10]]);
  assert.deepEqual(operations.getState().active.progress, { completed: 5, total: 10 });
  assert.ok(Object.isFrozen(operations.getState().active.progress));
  flights[0].reject(new DataError('TEST_FAILURE', 'private payload'));
  await assert.rejects(first, { code: 'TEST_FAILURE' });
  await tick();
  assert.equal(flights.length, 2);
  assert.equal(flights[1].options.signal, undefined);
  assert.ok(events.some(state => state.last?.status === 'failed'));
  assert.equal(JSON.stringify(events).includes('private payload'), false);
  flights[1].resolve({ datasets: [] });
  assert.deepEqual(await second, { datasets: [] });
  flights[0].options.onProgress(8, 10);
  assert.deepEqual(progress, [[2,10], [5,10]]);
});

test('queued cancellation settles immediately and stale Cancel cannot cancel the next owner', async () => {
  const { operations, flights, DataError } = await fixture();
  const one = new AbortController();
  const two = new AbortController();
  const first = operations.request('discoverSource', {}, { signal: one.signal });
  const second = operations.request('statisticalProfile', {}, { signal: two.signal });
  await tick();
  two.abort();
  await assert.rejects(second, { code: 'ABORTED' });
  assert.equal(flights.length, 1);
  const id = operations.getState().active.id;
  assert.equal(operations.cancelActive(id + 1), false);
  assert.equal(operations.cancelActive(id), true);
  assert.equal(operations.cancelActive(id), false);
  assert.equal(flights[0].options.signal.aborted, true);
  assert.equal(one.signal.aborted, false);
  assert.equal(operations.getState().active.status, 'cancelling');
  assert.equal(operations.getState().last, null);
  flights[0].reject(new DataError('ABORTED', 'worker cancelled'));
  await assert.rejects(first, { code: 'ABORTED' });
  assert.equal(operations.getState().last.status, 'cancelled');
  const next = operations.request('validateSource', {}, { signal: one.signal });
  await tick();
  assert.equal(operations.cancelActive(id), false);
  flights[1].resolve('validation');
  assert.equal(await next, 'validation');
});

test('invalidation aborts cooperative work and drains before starting a new workspace request', async () => {
  const { operations, flights } = await fixture();
  const received = [];
  const active = operations.request('transform', {}, { onProgress: (...value) => received.push(value) });
  const queued = operations.request('list');
  await tick();
  const draining = operations.invalidate();
  assert.equal(flights[0].options.signal.aborted, true);
  assert.equal(operations.getState().active, null);
  await assert.rejects(queued, { code: 'ABORTED' });
  const next = operations.request('list');
  await tick();
  assert.equal(flights.length, 1);
  flights[0].options.onProgress(1, 2);
  flights[0].resolve('stale data');
  await assert.rejects(active, { code: 'ABORTED' });
  await draining;
  await tick();
  assert.equal(flights.length, 2);
  assert.deepEqual(received, []);
  flights[1].resolve('current data');
  assert.equal(await next, 'current data');
});

test('a confirmed commit survives late cancellation and worker loss is marked for recovery', async () => {
  const { operations, flights, DataError } = await fixture();
  const caller = new AbortController();
  const save = operations.request('workspacePersistence', { action: 'localSave' }, { signal: caller.signal });
  await tick();
  caller.abort();
  assert.equal(flights[0].options.signal.aborted, true);
  flights[0].resolve({ revision: 3 });
  assert.deepEqual(await save, { revision: 3 });
  assert.deepEqual(operations.getState().last, { id: 1, status: 'succeeded', cancelRequested: true });
  const lost = operations.request('list');
  await tick();
  assert.equal(operations.cancelActive(2), false);
  flights[1].reject(new DataError('WORKER_TIMEOUT', 'Timed out'));
  await assert.rejects(lost, { code: 'WORKER_TIMEOUT' });
  assert.deepEqual(operations.getState().last, { id: 2, status: 'failed', recoveryRequired: true });
});

test('the shared workspace status exposes progress and waits for confirmed cancellation', async t => {
  const [, { createWorkspaceOperationView }] = await modules;
  const markup = readFileSync(join(__dirname, '../pyplot/index.html'), 'utf8');
  const { window } = new JSDOM(markup);
  t.after(() => window.close());
  const { document } = window;
  document.getElementById('pyplot-member').hidden = false;
  const { operations, flights, DataError } = await fixture(state => render(state));
  const render = createWorkspaceOperationView({ document, cancelActive: operations.cancelActive });
  const cancel = document.getElementById('pp-operation-cancel');
  const progress = document.getElementById('pp-operation-progress');
  const status = document.getElementById('pp-operation-status');
  const pending = operations.request('statisticalProfile', {}, { signal: new AbortController().signal });
  await tick();
  flights[0].options.onProgress(4, 5);
  assert.equal(cancel.hidden, false);
  assert.equal(progress.hidden, false);
  assert.equal(progress.value, 4);
  assert.equal(progress.max, 5);
  cancel.focus();
  cancel.click();
  assert.match(status.textContent, /^Cancelling/);
  assert.equal(cancel.getAttribute('aria-disabled'), 'true');
  assert.equal(progress.hidden, true);
  flights[0].reject(new DataError('ABORTED', 'worker cancelled'));
  await assert.rejects(pending, { code: 'ABORTED' });
  assert.equal(status.textContent, 'Workspace operation cancelled.');
  assert.equal(cancel.hidden, true);
  assert.equal(document.activeElement, status);
  await operations.invalidate();
  assert.equal(document.getElementById('pp-operation-panel').hidden, true);
});
