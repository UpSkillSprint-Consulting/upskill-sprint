import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkCapability(browser,origin){
  const page=await browser.newPage({viewport:{width:1440,height:1020}});
  page.setDefaultTimeout(20000);
  try{
    const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
    const rows=Array.from({length:29},(_,i)=>[i<12?'Prior':'Current',
      7+i*.53+((i*5)%7)/7,i%3>0,'Batch '+Math.floor((i%12)/4)]);
    const body=source.replace("{name:'Passed',type:'boolean'}","{name:'Passed',type:'boolean'},{name:'Batch',type:'text'}")
      .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
    assert.notEqual(body,source);
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
    await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body}));
    await page.addInitScript(()=>{
      const user={id:'synthetic-capability-admin'};
      window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
        getClient:()=>({rpc:async()=>({data:'administrator'})})};
    });
    await page.goto(origin+'/pyplot/');
    const ui=page.locator('#pyplot-member'), toolbar=ui.locator('.pp-shell-toolbar');
    const menu=name=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+name+'$')});
    const close=ui.getByRole('button',{name:'Close all windows',exact:true});
    await menu('Data').click();
    await ui.getByRole('link',{name:'Datasets',exact:true}).click();
    await ui.locator('#dm-sample').click();
    await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
    await close.press('Enter');
    await menu('Stat').click();
    await ui.getByRole('button',{name:'Capability Analysis',exact:true}).filter({visible:true}).first().click();
    const setup=ui.locator('#pp-capability');
    await setup.getByLabel('Measurement',{exact:true}).selectOption({label:'Diameter (mm)'});
    const approved=setup.getByRole('group',{name:'Approved specifications'});
    await approved.getByLabel('Lower specification limit').fill('8');
    await approved.getByLabel('Upper specification limit').fill('17');
    await approved.getByLabel('Target',{exact:true}).fill('12');
    const scenario=setup.getByRole('group',{name:'What-if specifications'});
    await scenario.getByLabel('Compare a What-if scenario').check();
    await scenario.getByLabel('Lower specification limit').fill('6');
    await scenario.getByLabel('Upper specification limit').fill('21');
    await setup.getByLabel('Period column',{exact:true}).selectOption({label:'Shift'});
    await setup.getByLabel('Prior level',{exact:true}).fill('Prior');
    await setup.getByLabel('Current level',{exact:true}).fill('Current');
    await setup.getByRole('button',{name:'Run Capability Analysis',exact:true}).click();
    await setup.getByText('Capability Analysis opened in Results.',{exact:true}).waitFor();
    await close.press('Enter');
    const result=ui.locator('#pp-result-document'),chart=result.locator('.pp-capability-chart');
    await chart.getByText('Prior vs. Current and What-if',{exact:true}).waitFor();
    const bounds=()=>chart.locator('[data-capability-histogram]').evaluateAll(panels=>panels.map(({dataset})=>
      [dataset.binCount,dataset.xMin,dataset.xMax,dataset.yMin,dataset.yMax]));
    let ranges=await bounds();
    assert.equal(ranges.length,2);
    assert.deepEqual(ranges[0],ranges[1]);
    const bar=chart.locator('[data-capability-drill]').first();
    await bar.press('Enter');
    await result.locator('.pp-capability-result table').getByRole('columnheader',{name:'Source row'}).waitFor();
    const drill=result.getByRole('button',{name:'Prior · Prior · Approved · Below LSL',exact:true});
    await drill.click();
    assert.equal(await result.locator('.pp-capability-result table tbody tr').first().locator('td').first().textContent(),'1');
    await result.getByRole('button',{name:'Go to worksheet row 1',exact:true}).click();
    const worksheetRow=ui.locator('#pe-body button[data-pe-row="0"][aria-pressed="true"]');
    await worksheetRow.waitFor();
    const openGraph=()=>result.getByRole('button',{name:'Graph Options',exact:true}).click();
    const inspector=ui.getByRole('complementary',{name:'Graph Options'});
    await openGraph();
    await inspector.getByText('Capability report and styling',{exact:true}).click();
    await inspector.getByLabel('Report layout',{exact:true}).selectOption('dashboard');
    await inspector.getByLabel('Prior vs. Current axes and bins',{exact:true}).selectOption('independent');
    await inspector.getByLabel('Histogram scale',{exact:true}).selectOption('percent');
    await inspector.getByLabel('Show Histogram bars',{exact:true}).uncheck();
    await inspector.getByLabel('Show Process stability (run chart)',{exact:true}).check();
    await inspector.getByLabel('Show Selected-fit probability plot',{exact:true}).check();
    await inspector.getByLabel('Overall fit color',{exact:true}).fill('#ac3048');
    await inspector.getByLabel('Overall fit width',{exact:true}).fill('3.7');
    await inspector.getByLabel('Overall fit dash',{exact:true}).selectOption('dot');
    await inspector.getByLabel('Show What-if limits and target',{exact:true}).check();
    await inspector.getByLabel('What-if specification color',{exact:true}).fill('#703590');
    await inspector.getByLabel('Show Shade out-of-spec tails',{exact:true}).check();
    await inspector.getByLabel('Tail shading opacity',{exact:true}).fill('0.4');
    await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
    await chart.locator('text').filter({hasText:/^Ppk\s+[\d−-]/}).first().waitFor();
    assert.equal(await chart.locator('[data-capability-drill]').count(),0);
    await chart.locator('path[stroke="#ac3048"][stroke-width="3.7"][stroke-dasharray="1 4"]').first().waitFor();
    await chart.locator('line[stroke="#703590"]').first().waitFor({state:'attached'});
    await chart.locator('polygon[fill-opacity="0.4"]').first().waitFor({state:'attached'});
    await chart.getByText('Process stability · run chart (median guide)',{exact:true}).first().waitFor();
    ranges=await bounds();
    assert.notDeepEqual(ranges[0],ranges[1]);
    await inspector.getByRole('button',{name:'Close Graph Options',exact:true}).click();
    await result.getByText('Chart size',{exact:true}).click();
    await result.getByLabel('Width (px)',{exact:true}).fill('800');
    await result.getByLabel('Height (px)',{exact:true}).fill('670');
    await result.getByRole('button',{name:'Apply size',exact:true}).click();
    assert.deepEqual(await chart.evaluate(n=>[n.offsetWidth,n.offsetHeight]),[800,670]);
    await chart.locator('svg[data-capability-layout="stacked"]').waitFor();

    async function editMethod(mode){
      await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
      const editor=result.getByRole('complementary',{name:'Edit Capability Analysis',exact:true});
      const apply=editor.getByRole('button',{name:'Apply changes',exact:true});
      await apply.waitFor();
      await setup.getByLabel('Analysis method',{exact:true}).selectOption(mode);
      if(mode==='between-within')await setup.getByLabel('Subgroup column',{exact:true}).selectOption({label:'Batch'});
      if(mode==='nonnormal')await setup.getByLabel('Distribution',{exact:true}).selectOption('weibull');
      await apply.click();
      await editor.waitFor({state:'hidden'});
    }
    await editMethod('nonnormal');
    await chart.getByText(/Nonnormal · Z-score method/).waitFor();
    await chart.getByText('Probability plot (Q–Q) · Weibull',{exact:true}).first().waitFor();
    await result.getByText('Distribution fit ranking (AICc)',{exact:true}).click();
    await result.getByText(/^Weibull · AICc/).first().waitFor();
    await editMethod('between-within');
    await chart.getByText(/Normal · Between\/Within/).waitFor();
    ranges=await bounds();
    await result.getByText('Export chart',{exact:true}).click();
    const format=result.getByRole('combobox',{name:'Export format'});
    await format.selectOption('svg');
    const [file]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
    assert.equal(file.suggestedFilename(),'capability-analysis.svg');
    assert.match(await readFile(await file.path(),'utf8'),/Between\/Within/);

    const enable=async()=>{
      await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();
    };
    const name='Capability browser sample';
    await toolbar.getByRole('button',{name:'Open',exact:true}).click();
    await ui.locator('#wp-name').fill(name);await enable();
    await toolbar.getByRole('button',{name:'Save',exact:true}).click();
    await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
    await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
    await ui.getByText('Actions for '+name,{exact:true}).click();
    await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
    await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
    await close.press('Enter');
    await chart.getByText(/Normal · Between\/Within/).waitFor();
    await chart.getByText('Prior vs. Current and What-if',{exact:true}).waitFor();
    assert.equal(await chart.locator('[data-capability-drill]').count(),0);
    await chart.locator('path[stroke="#ac3048"][stroke-width="3.7"][stroke-dasharray="1 4"]').first().waitFor();
    await chart.getByText('Process stability · run chart (median guide)',{exact:true}).first().waitFor();
    assert.deepEqual(await bounds(),ranges);
    assert.deepEqual(await chart.evaluate(n=>[n.offsetWidth,n.offsetHeight]),[800,670]);
  }finally{await page.close();}
}
