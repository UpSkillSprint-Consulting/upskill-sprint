'use strict';
// Test fixtures escape the at sign so the source contains no bare GitHub mentions.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const script = path.join(root, 'scripts', 'check-stray-mentions.mjs');
const load = () => import(pathToFileURL(script).href);
const tick = '\x60';
const code = text => tick + text + tick;

async function matches(text, options) {
  const { findStrayMentions } = await load();
  return findStrayMentions(text, options).map(item => item.match);
}

test('flags unfilled at-delimited placeholders and plain mentions', async () => {
  assert.deepEqual(await matches('\u0040CR@'), ['\u0040CR']);
  assert.deepEqual(await matches('Hello \u0040cr.'), ['\u0040cr']);
  assert.deepEqual(await matches('\u0040CR@\u0040CN@ (\u0040WR), **\u0040NT** and \u0040some-org/some-team'),
    ['\u0040CR', '\u0040CN', '\u0040WR', '\u0040NT', '\u0040some-org/some-team']);
});

test('reports one-based lines and columns with Windows line endings', async () => {
  const { findStrayMentions } = await load();
  assert.deepEqual(findStrayMentions('First line\r\nSee \u0040cr\n'), [{ match: '\u0040cr', line: 2, column: 5 }]);
});

test('ignores inline code, including multiple backticks and multiline spans', async () => {
  assert.deepEqual(await matches(code('\u0040CR@') + ' and ' + code('\u0040cr')), []);
  assert.deepEqual(await matches(tick.repeat(2) + ' ' + code('\u0040cr') + ' ' + tick.repeat(2)), []);
  assert.deepEqual(await matches([tick + '\u0040cr', '\u0040cn' + tick].join('\n')), []);
  assert.deepEqual(await matches(code('\u0040cr') + ' outside \u0040cn'), ['\u0040cn']);
});

test('ignores backtick and tilde fences but checks text after them', async () => {
  const b = tick.repeat(3);
  assert.deepEqual(await matches([b + 'js', '\u0040cr', b, '\u0040cn'].join('\n')), ['\u0040cn']);
  assert.deepEqual(await matches(['~~~', '\u0040cr', '~~~', '\u0040cn'].join('\n')), ['\u0040cn']);
  const nested = ['~~~~', '~~~', '\u0040cr', b + tick, '\u0040cn', '~~~~', '\u0040wr'].join('\r\n');
  assert.deepEqual(await matches(nested), ['\u0040wr']);
  assert.deepEqual(await matches([b, '\u0040cr', ''].join('\n')), []);
});

test('unmatched or escaped backticks do not hide mentions', async () => {
  assert.deepEqual(await matches(tick + '\u0040cr'), ['\u0040cr']);
  assert.deepEqual(await matches(String.fromCharCode(92) + tick + '\u0040cr' + tick), ['\u0040cr']);
  assert.deepEqual(await matches([tick + 'unclosed', '', '\u0040cr ' + tick].join('\n')), ['\u0040cr']);
});

test('ignores email addresses, including commit trailers', async () => {
  assert.deepEqual(await matches('Contact hello@upskillsprint.com or first.last+tag@example.ca.'), []);
  assert.deepEqual(await matches('Co-authored-by: Someone <someone_name@example.com>'), []);
  assert.deepEqual(await matches('<hello@upskillsprint.com> and mailto:hello@upskillsprint.com'), []);
  assert.deepEqual(await matches('hello@upskillsprint.com, \u0040cr'), ['\u0040cr']);
});

test('allowlist is limited to named bots and is case-insensitive', async () => {
  assert.deepEqual(await matches('\u0040dependabot \u0040netlify \u0040Netlify \u0040dependabot[bot]'), []);
  assert.deepEqual(await matches('\u0040netlify-user \u0040dependabot-other \u0040netlify/some-team'), [
    '\u0040netlify-user', '\u0040dependabot-other', '\u0040netlify/some-team',
  ]);
});

test('ignores safe placeholders, separated at signs, and empty input', async () => {
  assert.deepEqual(await matches('{{NAME}} is ready @ noon. @ - @'), []);
  assert.deepEqual(await matches(null), []);
  assert.deepEqual(await matches(''), []);
});

test('event check scans the title, description, and every commit in the PR', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stray-mentions-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', [
    '-c', 'user.name=BigErnie',
    '-c', 'user.email=BigErnie@users.noreply.github.com',
    '-c', 'commit.gpgsign=false',
    '-c', 'core.hooksPath=/dev/null',
    ...args,
  ], { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q');
  const commit = message => {
    git('commit', '-q', '--allow-empty', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  const base = commit('Base commit \u0040old-user');
  const first = commit(['First change', '', 'First details \u0040cr'].join('\n'));
  const second = commit('Second change \u0040cn');
  const head = commit('Clean final change ' + code('\u0040wr'));
  const eventPath = path.join(dir, 'event.json');
  const marker = path.join(dir, 'injected');
  const injection = '$(touch ' + marker + ')';
  fs.writeFileSync(eventPath, JSON.stringify({
    pull_request: {
      title: 'Update \u0040cs',
      body: ['Description \u0040ws', injection].join('\n'),
      base: { sha: base },
      head: { sha: head },
    },
  }));

  const result = spawnSync(process.execPath, [script, '--event'], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, GITHUB_EVENT_PATH: eventPath },
  });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /PR title:1:\d+: stray mention \u0040cs/);
  assert.match(result.stderr, /PR description:1:\d+: stray mention \u0040ws/);
  assert.ok(result.stderr.includes('Commit ' + first.slice(0, 12) + ':3:'));
  assert.ok(result.stderr.includes('Commit ' + second.slice(0, 12) + ':1:'));
  assert.doesNotMatch(result.stderr, /\u0040old-user|\u0040wr/);
  assert.match(result.stderr, /How to fix/);
  assert.ok(result.stderr.includes('{{NAME}}'));
  assert.equal(fs.existsSync(marker), false);

  fs.writeFileSync(eventPath, JSON.stringify({
    pull_request: { title: 'Clean title', body: null, base: { sha: second }, head: { sha: head } },
  }));
  const clean = spawnSync(process.execPath, [script, '--event', eventPath], { cwd: dir, encoding: 'utf8' });
  assert.equal(clean.status, 0, clean.stderr);

  fs.writeFileSync(eventPath, JSON.stringify({ pull_request: { title: 'Bad event' } }));
  const bad = spawnSync(process.execPath, [script, '--event', eventPath], { cwd: dir, encoding: 'utf8' });
  assert.equal(bad.status, 2);
});

test('local file check returns failure or success exit codes', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stray-mentions-file-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'body.md');
  fs.writeFileSync(file, '\u0040CR@');
  const bad = spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /stray mention \u0040CR/);
  const good = spawnSync(process.execPath, [script, '-'], { encoding: 'utf8', input: code('\u0040CR@') });
  assert.equal(good.status, 0, good.stderr);
  const title = spawnSync(process.execPath, [script, '--title', code('\u0040cr')], { encoding: 'utf8' });
  assert.equal(title.status, 1);
});

test('workflow checks pull requests with read-only access and no interpolated PR text', () => {
  const yaml = fs.readFileSync(path.join(root, '.github', 'workflows', 'no-stray-mentions.yml'), 'utf8');
  assert.ok(yaml.startsWith(['name: No stray GitHub mentions', '', 'on:', '  pull_request:', '    types: [opened, edited, synchronize, reopened]', ''].join(String.fromCharCode(10))));
  assert.match(yaml, /^permissions:\n  contents: read$/m);
  assert.doesNotMatch(yaml, /pull_request_target|: write|secrets\./);
  assert.match(yaml, /fetch-depth: 0/);
  assert.match(yaml, /persist-credentials: false/);
  assert.match(yaml, /^\s+run: node scripts\/check-stray-mentions\.mjs --event$/m);
  for (const line of yaml.split('\n').filter(line => /^\s*run:/.test(line))) {
    assert.equal(line.includes('${{'), false);
  }
});

test('agent instructions contain the standing GitHub mention rule and checklist item', () => {
  for (const file of [
    'AGENTS.md',
    'docs/LESSON_CREATION_GUIDE.md',
    'docs/upskillsprint-plotly/ROADMAP.md',
    'docs/upskillsprint-plotly/PyPlot_ML_Studio_Master_Implementation_Plan.md',
  ]) {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    const top = text.split('\n').slice(0, 30).join('\n');
    assert.match(top, /Standing rule: no accidental GitHub mentions/, file);
    assert.ok(top.includes('{{NAME}}'), file);
  }
  const guide = fs.readFileSync(path.join(root, 'docs', 'LESSON_CREATION_GUIDE.md'), 'utf8');
  const checklist = guide.split('## 18. Pre-submit checklist')[1].split('\n## 19.')[0];
  assert.ok(checklist.includes('- [ ] No accidental GitHub mentions'));
});
