import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { deserializeWorkspace } from '../../pyplot/core/workspace-portable.mjs';

export async function checkReferenceHistogram(browser,origin) {
  const page=await browser.newPage({viewport:{width:1440,height:920}});
  page.setDefaultTimeout(15000);
  try {
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.addInitScript(()=>{
      const user={id:'synthetic-reference-histogram-admin'};
      window.UpskillAuth={
        getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
        getClient:()=>({rpc:async()=>({data:'administrator'})}),
      };
    });
    await page.goto(origin+'/pyplot/');
    const ui=page.locator('#pyplot-member');
    await ui.waitFor();
    const route=async (menu,command)=>{
      await ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+menu+'$')}).click();
      await ui.getByRole('link',{name:command,exact:true}).click();
    };
    const closeTools=async ()=>{
      const close=ui.getByRole('button',{name:'Close all windows',exact:true});
      if(await close.isVisible())await close.press('Enter');
    };
    const toolbar=ui.locator('.pp-shell-toolbar');
    const tab=ui.getByRole('tab',{name:/Diameter.*histogram/});
    const panel=ui.getByRole('tabpanel',{name:/Diameter.*histogram/});
    const intervals=panel.getByRole('table',{name:'Histogram intervals'});
    async function runHistogram() {
      await ui.getByRole('button',{name:'Run histogram',exact:true}).click();
      const state=page.locator('#sp-state');
      const open=ui.getByRole('button',{name:'Open result document',exact:true});
      await open.click().catch(async error=>{
        throw new Error('Reference histogram status: '+await state.textContent(),{cause:error});
      });
    }
    async function waitForResult(binCount) {
      await tab.waitFor();
      await panel.getByText('Reference histogram · Method version 1 · Source version 1',{exact:true}).waitFor();
      await intervals.waitFor();
      await page.waitForFunction(count=>document.querySelector('#pp-result-document table caption')&&
        [...document.querySelectorAll('#pp-result-document table')]
          .find(table=>table.caption?.textContent==='Histogram intervals')?.tBodies[0].rows.length===count,binCount);
      await panel.locator('.pp-result-plot .main-svg').first().waitFor();
      assert.equal(await intervals.locator('tbody tr').count(),binCount);
    }

    await route('Data','Datasets');
    await page.locator('#dm-sample').click();
    await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
    await closeTools();
    await route('Stat','Statistical profile');
    await page.locator('#sp-kind').selectOption('reference-histogram');
    await page.locator('#sp-first').selectOption({label:'Diameter (mm) · number'});
    await page.locator('#sp-settings summary').click();
    await page.locator('#sp-bins').fill('2');
    await runHistogram();
    await closeTools();
    await waitForResult(2);
    if(process.env.PYPLOT_AXE_SCRIPT){
      await page.addScriptTag({path:process.env.PYPLOT_AXE_SCRIPT});
      const violations=await panel.evaluate(async element=>{
        const {violations}=await window.axe.run(element,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
        return violations.map(({id,nodes})=>({id,targets:nodes.map(node=>node.target)}));
      });
      assert.deepEqual(violations,[]);
    }
    const resultId=await tab.getAttribute('id');
    const original=await intervals.locator('tbody').innerText();

    const name='Reference histogram workspace';
    const enableLocal=async ()=>{
      await page.locator('#wp-consent-check').check();
      await page.locator('#wp-enable').click();
    };
    const save=async ()=>{
      await toolbar.getByRole('button',{name:'Save',exact:true}).click();
      await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
    };
    await toolbar.getByRole('button',{name:'Open',exact:true}).click();
    await page.locator('#wp-name').fill(name);
    await enableLocal();
    await save();

    await ui.getByLabel('Compatible copy for older PyPlot builds').check();
    await ui.getByRole('button',{name:'Export workspace',exact:true}).click();
    const [download]=await Promise.all([
      page.waitForEvent('download'),ui.getByRole('button',{name:'Export file',exact:true}).press('Enter'),
    ]);
    const legacy=await deserializeWorkspace(new Blob([await readFile(await download.path())]));
    assert.equal(Object.hasOwn(legacy.configuration,'results'),false);

    await toolbar.getByRole('button',{name:'New',exact:true}).click();
    await tab.waitFor({state:'hidden'});
    await enableLocal();
    await ui.getByText('Actions for '+name,{exact:true}).click();
    await page.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
    await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
    await closeTools();
    await waitForResult(2);
    assert.equal(await tab.getAttribute('id'),resultId);
    assert.equal(await intervals.locator('tbody').innerText(),original);

    await panel.getByRole('button',{name:'Edit analysis',exact:true}).click();
    await page.getByText('Run histogram to update this result.',{exact:true}).waitFor();
    assert.equal(await page.locator('#sp-bins').inputValue(),'2');
    await page.locator('#sp-bins').fill('3');
    await runHistogram();
    await closeTools();
    await waitForResult(3);
    assert.equal(await tab.getAttribute('id'),resultId);
    await save();
  } finally {
    await page.close();
  }
}
