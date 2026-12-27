'use strict';
/* .github/workflows/apply-global-theme.yml only runs on pushes to main, so a
   mistake in its inline Python is otherwise found after merging. This runs the
   workflow's own script against small fixture pages. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const WORKFLOW = path.join(__dirname, '..', '.github', 'workflows', 'apply-global-theme.yml');
const python = ['python3', 'python'].find(cmd => spawnSync(cmd, ['--version']).status === 0);

function workflowScript() {
  const lines = fs.readFileSync(WORKFLOW, 'utf8').split('\n');
  const start = lines.findIndex(line => line.includes("python - <<'PY'"));
  const end = lines.findIndex((line, index) => index > start && line.trim() === 'PY');
  assert.ok(start >= 0 && end > start, 'the workflow keeps its inline Python heredoc');
  const body = lines.slice(start + 1, end);
  const indent = Math.min(...body.filter(line => line.trim()).map(line => line.match(/^ */)[0].length));
  return body.map(line => line.slice(indent)).join('\n') + '\n';
}

function run(pages) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apply-theme-'));
  try {
    for (const [name, html] of Object.entries(pages)) fs.writeFileSync(path.join(dir, name), html);
    fs.writeFileSync(path.join(dir, 'step.py'), workflowScript());
    const result = spawnSync(python, ['step.py'], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const after = {};
    for (const name of Object.keys(pages)) after[name] = fs.readFileSync(path.join(dir, name), 'utf8');
    return { after, stdout: result.stdout };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const THEME = '<script src="/theme.js"></script>';
const SECTIONS = '<script src="/site-sections.js"></script>';

test('apply-global-theme: pages that already load both shared scripts are left alone, with or without defer', { skip: !python && 'python is not available' }, () => {
  const pages = {
    'plain.html': `<html><head>${THEME}\n${SECTIONS}</head></html>`,
    'deferred.html': `<html><head>${THEME}<script src="/site-sections.js" defer></script></head></html>`,
    'attribute-order.html': '<html><head><script defer src="/theme.js"></script><script async src=\'/site-sections.js\'></script></head></html>'
  };
  const { after, stdout } = run(pages);
  assert.match(stdout, /Updated 0 HTML files/);
  assert.deepEqual(after, pages);
});

test('apply-global-theme: a missing shared script is still added, and look-alike sources do not count', { skip: !python && 'python is not available' }, () => {
  const { after, stdout } = run({
    'empty.html': '<html><head></head></html>',
    'lookalike.html': '<html><head><script data-src="/theme.js"></script><script src="/theme.js.map"></script></head></html>'
  });
  assert.match(stdout, /Updated 2 HTML files/);
  for (const html of Object.values(after)) {
    assert.equal(html.split(THEME).length - 1, 1);
    assert.equal(html.split(SECTIONS).length - 1, 1);
  }
});
