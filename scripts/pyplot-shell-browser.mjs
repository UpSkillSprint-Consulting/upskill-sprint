import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium, webkit } from 'playwright';

const repo = new URL('../', import.meta.url);
const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript' };
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  if (process.env.PP_DEBUG) console.log('GET',path);
  if ((!/^\/pyplot\/(?:[a-z0-9-]+\/)*[a-z0-9.-]*$/i.test(path) &&
       !['/style.css','/site-nav.css','/theme.js','/site-nav.js','/site-sections.js'].includes(path)) || path.includes('..')) {
    response.writeHead(404).end();
    return;
  }
  try {
    const file = path === '/pyplot/' ? 'pyplot/index.html' : path.slice(1);
    let body = await readFile(new URL(file, repo), 'utf8');
    if (file.endsWith('.html')) body = body.replace(/<script(?! type="module")[^>]*><\/script>/g, '');
    if (file.endsWith('.css')) body = body.replace(/@import[^;]*;/g, '');
    response.writeHead(200, { 'Content-Type': types[file.split('.').at(-1)] }).end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  const origin = 'http://127.0.0.1:' + server.address().port;
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({viewport:{width:1440,height:920}});
      const errors = [];
      page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
      page.on('requestfailed', request => console.error(request.failure()?.errorText, request.url()));
      await page.addInitScript(() => {
        let user = { id: 'synthetic-admin' };
        let deliver;
        window.switchAccount = () => { user = { id: 'registered' }; deliver(user); };
        window.UpskillAuth = {
          getUser: () => user, isConfigured: () => true,
          onChange: listener => { deliver = listener; listener(user); },
          getClient: () => ({ rpc: async () => ({ data: user.id === 'registered' ? 'registered' : 'administrator' }) }),
        };
      });
      await page.goto(origin + '/pyplot/', {waitUntil:'commit'});
      const ui = page.locator('#pyplot-member');
      const menu = category => ui.locator('.pp-shell-menubar').locator('summary').filter({hasText:new RegExp('^'+category+'$')});
      const route = async (category, name, target) => {
        await menu(category).click();
        await ui.getByRole('link',{name,exact:true}).click();
        await page.locator(target).waitFor();
      };
      await ui.waitFor({timeout:12000}).catch(async error => {
        if(process.env.PP_DEBUG) console.log(await page.evaluate(() => ({ready:document.readyState, access:document.querySelector('#pyplot-access-status')?.textContent, shell:!!document.querySelector('.pp-shell-chrome'), scripts:[...document.scripts].map(script=>script.src), auth:!!window.UpskillAuth})));
        throw error;
      });
      if(process.env.PP_SHELL_SCREENSHOTS && engine === chromium) {
        for(const [width,height] of [[1120,640],[1600,900]]) {
          await page.setViewportSize({width,height});
          await page.screenshot({path:process.env.PP_SHELL_SCREENSHOTS+'/empty-'+width+'.png'});
        }
      }
      const divider = ui.getByRole('separator',{name:'Project navigator width'});
      await divider.focus();
      await divider.press('ArrowRight');
      assert.equal(await divider.getAttribute('aria-valuenow'),'19');
      await divider.press('ArrowLeft');
      const navigator = ui.getByRole('complementary',{name:'Project navigator'});
      await ui.getByRole('button',{name:'Project navigator',exact:true}).click();
      await navigator.waitFor({state:'hidden'});
      await ui.getByRole('button',{name:'Project navigator',exact:true}).click();
      await navigator.waitFor();
      const worksheets = ui.getByRole('tablist',{name:'Worksheets'});
      const save = ui.locator('.pp-shell-toolbar').getByRole('button',{name:'Save',exact:true});
      assert.equal(await save.isDisabled(),true);
      await ui.locator('.pp-shell-toolbar').getByRole('button',{name:'Import',exact:true}).click();
      await page.locator('#pyplot-import-wizard').waitFor();
      await route('Data','Datasets','#pp-dataset-manager');
      await page.locator('#dm-sample').click();
      await worksheets.getByRole('tab').waitFor();
      const firstId = await worksheets.getByRole('tab').getAttribute('id');
      const rows = page.locator('#pe-body [data-pe-row]');
      await rows.first().waitFor();
      if(process.env.PP_SHELL_SCREENSHOTS && engine === chromium) {
        await ui.getByRole('button',{name:'Close tool',exact:true}).click();
        for(const [width,height] of [[1120,640],[1600,900]]) {
          await page.setViewportSize({width,height});
          await page.screenshot({path:process.env.PP_SHELL_SCREENSHOTS+'/worksheet-'+width+'.png'});
        }
      }
      await rows.first().focus();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Shift+ArrowRight');
      await page.keyboard.press('Shift+ArrowDown');
      assert.equal(await page.locator('#pe-body [aria-selected=true]').count(),4);
      await page.keyboard.press('Enter');
      await page.locator('#pe-edit').waitFor();
      const value = page.locator('#pe-value');
      await value.fill('999');
      await page.locator('#pe-edit [type=submit]').click();
      await page.waitForFunction(() => document.querySelector('#pe-pin').textContent.includes('v2'));
      assert.equal(await worksheets.getByRole('tab').getAttribute('id'),firstId);
      await page.locator('#pe-column').selectOption({label:'Diameter (mm)'});
      await page.locator('#pe-column-name').fill('Renamed measurement');
      await page.getByRole('button',{name:'Rename column',exact:true}).click();
      await page.waitForFunction(() => document.querySelector('#pe-pin').textContent.includes('v3'));
      await page.locator('#pe-head').getByText('Renamed measurement').waitFor();
      await page.locator('#pe-body [data-pe-position="0"][data-pe-column="1"]').click();
      await page.locator('#pe-paste summary').click();
      await page.locator('#pe-paste textarea').fill('12\n13');
      await page.locator('#pe-paste').getByRole('button',{name:'Apply paste'}).click();
      await page.waitForFunction(()=>document.querySelector('#pe-pin').textContent.includes('v4'));
      await menu('Edit').click();
      await ui.locator('.pp-shell-menu-items').getByRole('button',{name:'Undo',exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('#pe-pin').textContent.includes('v5'));
      await menu('Edit').click();
      await ui.locator('.pp-shell-menu-items').getByRole('button',{name:'Redo',exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('#pe-pin').textContent.includes('v6'));
      await route('Data','Data validation','#pv-panel');
      await page.locator('#pv-validate').click();
      await page.getByText('Exact validation ready.',{exact:true}).waitFor();
      await route('Stat','Statistical profile','#pp-statistical-profile');
      await page.locator('#sp-overview').click();
      await page.locator('#sp-results').getByRole('table').first().waitFor();
      await route('Calc','Transform data','#pp-transformation');
      const analysis = ui.locator('.pp-shell-toolbar').getByRole('button',{name:'Analysis',exact:true});
      await analysis.click();
      const dialog = ui.getByRole('dialog',{name:'Select variables'});
      await dialog.waitFor();
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      assert.equal(await analysis.evaluate(el => el === document.activeElement),true);
      await analysis.click();
      await dialog.waitFor();
      await dialog.locator('#vs-analysis').selectOption('histogram');
      await dialog.locator('#vs-role').selectOption('measurement');
      await dialog.locator('#vs-variables').getByRole('option',{name:/Renamed measurement/}).waitFor();
      await dialog.locator('#vs-variables').getByRole('option',{name:/Renamed measurement/}).click();
      await dialog.locator('#vs-add').click();
      if(process.env.PP_SHELL_SCREENSHOTS && engine === chromium) await page.screenshot({path:process.env.PP_SHELL_SCREENSHOTS+'/analysis-dialog.png'});
      await dialog.locator('#vs-validate').click();
      await dialog.getByText('Selection reviewed. You can confirm this configuration.',{exact:true}).waitFor();
      await dialog.locator('#vs-confirm').click();
      await dialog.waitFor({state:'hidden'});
      await page.getByText('Analyses (1)',{exact:true}).waitFor();
      await route('Stat','Prepare analysis data','#pp-analysis-data');
      await page.locator('#adp-plan').click();
      await page.locator('#adp-plan-output').waitFor();
      await ui.locator('.pp-shell-toolbar').getByRole('button',{name:'Open',exact:true}).click();
      await page.locator('#wp-name').fill('Qualification project');
      assert.equal(await ui.locator('.pp-shell-titlebar span').textContent(),'Qualification project');
      await page.locator('#wp-consent-check').check();
      await page.locator('#wp-enable').click();
      await save.click();
      await page.waitForFunction(() => document.querySelector('#wp-dirty').textContent === 'Saved locally');
      await ui.locator('.pp-shell-toolbar').getByRole('button',{name:'New',exact:true}).click();
      await page.getByText('Analyses (0)',{exact:true}).waitFor();
      await page.locator('#wp-consent-check').check();
      await page.locator('#wp-enable').click();
      await page.getByText('Actions for Qualification project',{exact:true}).click();
      await page.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
      await page.getByText('Analyses (1)',{exact:true}).waitFor();
      await page.getByText('Workspace restored. Review the saved configuration before preparing new analytical results.',{exact:true}).waitFor();
      await page.setViewportSize({width:390,height:840});
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),390);
      await analysis.click();
      await dialog.waitFor();
      await page.evaluate(() => window.switchAccount());
      await ui.waitFor({state:'hidden'});
      assert.equal(await dialog.count(),0);
      assert.equal(await worksheets.getByRole('tab').count(),0);
      assert.deepEqual(errors, []);
      console.log(engine.name(), browser.version(), 'shell, worksheet, tools, dialog, local save, mobile and account invalidation passed');
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
