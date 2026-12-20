const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

const origin = 'https://upskillsprint.com';
function simulate(fetch) {
  let handler;
  const self = {
    location: { origin },
    addEventListener(name, callback) {
      if (name === 'fetch') handler = callback;
    }
  };
  vm.runInNewContext(readFileSync(require.resolve('../app-worker.js'), 'utf8'), { self, fetch, Response });
  return (path, options = {}) => {
    let result;
    handler({
      request: { url: origin + path, method: 'GET', mode: 'navigate', ...options },
      respondWith(response) { result = response; }
    });
    return result;
  };
}

test('app worker leaves accounts, lessons, requests with parameters and API calls alone', () => {
  const visit = simulate(() => assert.fail('unexpected fetch'));
  for (const path of ['/account', '/lessons', '/?code=test', '/.netlify/functions/profile']) {
    assert.equal(visit(path), undefined);
  }
  assert.equal(visit('/', { method: 'POST' }), undefined);
  assert.equal(visit('/', { mode: 'cors' }), undefined);
});

test('app launch preserves server responses and only falls back on connection failure', async () => {
  const denied = new Response('Forbidden', { status: 403 });
  assert.equal(await simulate(async () => denied)('/'), denied);
  const offline = await simulate(async () => { throw new Error('offline'); })('/');
  assert.equal(offline.status, 503);
  assert.equal(offline.headers.get('Cache-Control'), 'no-store');
  assert.match(await offline.text(), /Try again/);
});

test('register the launch worker only for top-level browsers with install prompt support', () => {
  const script = readFileSync(require.resolve('../register-app.js'), 'utf8');
  const calls = [];
  const navigator = { serviceWorker: { register: async path => calls.push(path) } };
  const window = { isSecureContext: true };
  window.top = window;
  vm.runInNewContext(script, { navigator, window });
  assert.deepEqual(calls, []);
  window.onbeforeinstallprompt = null;
  vm.runInNewContext(script, { navigator, window });
  assert.deepEqual(calls, ['/app-worker.js']);
  window.top = {};
  vm.runInNewContext(script, { navigator, window });
  assert.equal(calls.length, 1);
});
