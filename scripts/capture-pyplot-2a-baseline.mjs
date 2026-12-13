import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { chromium } from 'playwright';

const revision = '3ebb93c301c62efbc8585160ec9e125c59538179';
const output = process.argv[2] ?? 'docs/upskillsprint-plotly/baselines/2a01';
const git = (...args) => execFileSync('git', args, { maxBuffer: 10 * 1024 * 1024 });
const rootAssets = new Set(['style.css', 'site-nav.css', 'site-nav.js', 'site-sections.js', 'theme.js',
  'vendor/plotly-basic-3.3.1.min.js']);
const assets = new Map(git('ls-tree', '-r', '--name-only', revision).toString().trim().split(/\r?\n/)
  .filter(path => path.startsWith('pyplot/') || rootAssets.has(path))
  .map(path => [path, git('show', revision + ':' + path)]));
const contentTypes = { html: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript' };
const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname.slice(1);
  const key = path === 'pyplot/' ? 'pyplot/index.html' : path;
  const body = assets.get(key);
  if (!body) return response.writeHead(404).end();
  response.writeHead(200, { 'Content-Type': contentTypes[key.split('.').at(-1)] ?? 'application/octet-stream' });
  response.end(body);
});
await mkdir(output, { recursive: true });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const captures = [];
try {
  const browser = await chromium.launch();
  try {
    for (const viewport of [{ width: 1120, height: 640 }, { width: 1600, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport, colorScheme: 'light', deviceScaleFactor: 1, reducedMotion: 'reduce' });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        const allowed = url.origin === origin && (url.pathname.startsWith('/pyplot/') || rootAssets.has(url.pathname.slice(1)));
        return allowed ? route.continue() : route.abort();
      });
      await page.addInitScript(() => {
        const user = { id: 'baseline-synthetic-administrator' };
        window.UpskillAuth = {
          getUser: () => user,
          isConfigured: () => true,
          getClient: () => ({ rpc: async () => ({ data: 'administrator' }) }),
          onChange: listener => listener(user),
        };
      });
      await page.goto(origin + '/pyplot/');
      await page.locator('#pyplot-member').waitFor({ state: 'visible' });
      await page.evaluate(() => document.fonts.ready);
      async function capture(state) {
        const filename = state + '-' + viewport.width + '.png';
        const bytes = await page.screenshot({ path: join(output, filename), animations: 'disabled' });
        captures.push({ state, file: filename, viewport, sha256: createHash('sha256').update(bytes).digest('hex') });
      }
      await capture('empty-workspace');
      await page.locator('#dm-sample').click();
      const explorer = page.locator('#pp-explorer');
      await explorer.locator('tbody tr:not(.pe-spacer)').first().waitFor({ state: 'visible' });
      const explorerTitle = page.locator('#pp-explorer-title');
      await explorerTitle.evaluate(element => element.scrollIntoView({ block: 'start', behavior: 'instant' }));
      assert.ok((await explorerTitle.boundingBox()).y < 80);
      await capture('populated-explorer');
      await page.locator('#pp-theme-gallery summary').first().click();
      await page.getByText('QAT Professional preview ready.', { exact: true }).waitFor();
      const previewTitle = page.locator('#pp-theme-preview-title');
      await previewTitle.evaluate(element => element.scrollIntoView({ block: 'start', behavior: 'instant' }));
      assert.ok((await previewTitle.boundingBox()).y < 80);
      await capture('theme-preview');
      assert.deepEqual(errors, []);
      await page.close();
    }
    await writeFile(join(output, 'manifest.json'), JSON.stringify({
      revision, engine: 'Chromium ' + browser.version(), platform: process.platform,
      fixture: 'Exact workspace assets, synthetic administrator, built-in sample dataset, no external network',
      captures,
    }, null, 2) + '\n');
  } finally {
    await browser.close();
  }
} finally {
  server.close();
}
