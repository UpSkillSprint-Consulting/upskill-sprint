import assert from 'node:assert/strict';

export async function checkApplicationIcons(browser, origin) {
  const page = await browser.newPage();
  try {
    await page.goto(origin + '/');
    await page.addStyleTag({ url: origin + '/pyplot/application.css' });
    const names = await page.evaluate(async () => {
      const { createApplicationIcon } = await import('/pyplot/core/application-icons.mjs');
      const panel = document.createElement('div');
      panel.className = 'pp-app';
      panel.style.color = 'var(--pp-app-text)';
      panel.style.background = 'var(--pp-app-surface)';
      const names = ['Graph', 'Stat', 'DOE', 'Control', 'Capability', 'Regression'];
      for (const name of names) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.ppIcon = name.toLowerCase();
        button.append(createApplicationIcon(document, button.dataset.ppIcon), name);
        panel.append(button);
      }
      document.body.replaceChildren(panel);
      return names;
    });
    for (const name of names) {
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.textContent), name);
      assert.equal(await page.getByRole('button', { name, exact: true }).count(), 1);
    }

    const rasters = await page.locator('.pp-app-icon').evaluateAll(async icons => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 24;
      const context = canvas.getContext('2d');
      const results = [];
      for (const icon of icons) {
        const clone = icon.cloneNode(true);
        clone.setAttribute('width', '24');
        clone.setAttribute('height', '24');
        clone.setAttribute('stroke', '#000');
        const image = new Image();
        const loaded = new Promise((resolve, reject) => {
          image.onload = resolve;
          image.onerror = reject;
        });
        image.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(clone));
        await loaded;
        context.clearRect(0, 0, 24, 24);
        context.drawImage(image, 0, 0);
        const pixels = context.getImageData(0, 0, 24, 24).data;
        results.push(Array.from(pixels).filter((_, i) => i % 4 === 3).map(alpha => alpha > 128 ? '1' : '0').join(''));
      }
      return results;
    });
    assert.equal(new Set(rasters).size, 6, 'Category glyphs must look distinct at 24 px without color');
    assert.ok(rasters.every(mask => /1/.test(mask)), 'Every glyph must paint pixels');

    const limit = page.locator('[data-icon="control"] [data-part="limit"]').first();
    const stroke = () => limit.evaluate(path => getComputedStyle(path).stroke);
    assert.equal(await stroke(), 'rgb(164, 72, 78)');
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    assert.equal(await stroke(), 'rgb(240, 163, 167)');
    await page.emulateMedia({ forcedColors: 'active' });
    if (await page.evaluate(() => matchMedia('(forced-colors: active)').matches)) {
      const colors = await limit.evaluate(path => {
        const style = getComputedStyle(path);
        return { stroke: style.stroke, color: style.color, dash: style.strokeDasharray };
      });
      assert.equal(colors.stroke, colors.color);
      assert.notEqual(colors.dash, 'none');
    }
  } finally {
    await page.close();
  }
}
