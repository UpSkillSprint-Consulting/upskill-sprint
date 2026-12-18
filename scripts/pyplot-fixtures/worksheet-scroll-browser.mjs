import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function benchmarkWorksheetScroll(browser, origin) {
  const results = [];
  const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const sample="[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]";
  assert.ok(source.includes(sample), 'The baseline sample fixture changed');
  for (const rows of [10_000, 50_000, 100_000, 500_000]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
    try {
      await page.route('**/*', route => new URL(route.request().url()).origin === origin
        ? route.continue() : route.abort());
      const data = `Array.from({length:${rows}}, (_, i) => [i % 2 ? 'Day' : 'Night', 9 + (i % 777) / 100, i % 3 > 0])`;
      await page.route('**/pyplot/core/workspace-navigation.mjs', route =>
        route.fulfill({contentType:'text/javascript',body:source.replace(sample,data)}));
      await page.addInitScript(() => {
        const user = { id: 'synthetic-scroll-administrator' };
        window.UpskillAuth = {
          getUser: () => user, isConfigured: () => true, onChange: listener => listener(user),
          getClient: () => ({ rpc: async () => ({ data: 'administrator' }) }),
        };
      });
      await page.goto(origin + '/pyplot/', { waitUntil: 'commit' });
      await page.locator('.pp-shell-menubar summary').filter({ hasText: /^Data$/ }).click();
      await page.getByRole('link', { name: 'Datasets', exact: true }).click();
      await page.locator('#dm-sample').click();
      await page.locator('#pe-body [data-pe-row="0"]').waitFor();
      assert.equal(await page.locator('#pe-table').getAttribute('aria-rowcount'), String(rows + 1));
      const headerRow = await page.locator('#pe-head tr').elementHandle();

      const observation = await page.locator('#pe-scroll').evaluate(async element => {
        const sampleFrames = async (count, scroll) => {
          const intervals = [];
          let previous;
          for (let frame = 0; frame < count; frame++) {
            const timestamp = await new Promise(resolve => requestAnimationFrame(resolve));
            if (previous !== undefined) intervals.push(timestamp - previous);
            previous = timestamp;
            if (scroll) element.scrollTop += 32;
          }
          return intervals;
        };
        const idle = await sampleFrames(60, false);
        await sampleFrames(30, true);
        const moving = await sampleFrames(180, true);
        return { idle, moving, offset: element.scrollTop };
      });
      assert.ok(observation.offset >= 6400);
      await page.waitForFunction(() => [...document.querySelectorAll('#pe-body [data-pe-row]')]
        .some(row => Number(row.dataset.peRow) >= 160));
      const headerAlignment = await page.locator('#pe-scroll').evaluate(element =>
        Math.abs(element.querySelector('thead').getBoundingClientRect().top - element.getBoundingClientRect().top));
      assert.ok(headerAlignment <= 2, 'The worksheet header should remain pinned after scrolling');
      assert.equal(await headerRow.evaluate(row=>row===document.querySelector('#pe-head tr')),true,
        'Virtual row changes should reuse the mounted sticky header');
      const fps = intervals => 1000 * intervals.length / intervals.reduce((sum, value) => sum + value, 0);
      const frames = observation.moving.toSorted((a, b) => a - b);
      results.push({
        rows, columns: 3, idleFps: fps(observation.idle), scrollFps: fps(observation.moving),
        p95FrameMs: frames[Math.ceil(frames.length * 0.95) - 1], maxFrameMs: frames.at(-1),
      });
    } finally {
      await page.close();
    }
  }
  return results;
}
