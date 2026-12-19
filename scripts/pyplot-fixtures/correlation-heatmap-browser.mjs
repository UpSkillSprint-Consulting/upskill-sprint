import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkCorrelationHeatmap(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:920}});
 page.setDefaultTimeout(20000);
 try{
  const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const rows=Array.from({length:10},(_,i)=>['Day',i,true,i*2,i%2]);
  const body=source.replace("{name:'Passed',type:'boolean'}","{name:'Passed',type:'boolean'},{name:'Second diameter',type:'number'},{name:'Third sensor',type:'number'}")
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(body,source);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-correlation-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar');
  const menu=name=>ui.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+name+'$')});
  const close=ui.getByRole('button',{name:'Close all windows',exact:true});
  await menu('Data').click();
  await ui.getByRole('link',{name:'Datasets',exact:true}).click();
  await ui.locator('#dm-sample').click();
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  await close.press('Enter');
  const graph=menu('Graph');await graph.click();
  const relationship=graph.locator('..').locator('summary').filter({hasText:/^Relationship Analysis$/});
  await relationship.click();
  await relationship.locator('..').getByRole('button',{name:'Correlation Heatmap',exact:true}).click();
  const setup=ui.locator('#pp-correlation-heatmap');
  const create=setup.getByRole('button',{name:'Create Correlation Heatmap',exact:true});
  assert.equal(await create.isDisabled(),true);
  for(const name of ['Diameter (mm)','Second diameter','Third sensor'])
   await setup.getByRole('checkbox',{name,exact:true}).check();
  await setup.getByRole('button',{name:'Move Second diameter up',exact:true}).click();
  await create.click();
  await setup.getByText('Correlation Heatmap opened in Results.',{exact:true}).waitFor();
  await close.press('Enter');
  const panel=ui.locator('#pp-result-document');
  const cells=panel.locator('[data-role="heatmap-cells"]');
  await cells.locator('[data-row="0"][data-column="1"] > text').getByText('1.00',{exact:true}).waitFor();
  await panel.getByRole('button',{name:'Graph Options',exact:true}).click();
  const inspector=ui.getByRole('complementary',{name:'Graph Options'});
  await inspector.getByText('Heatmap display and filters',{exact:true}).click();
  await inspector.getByLabel('Show correlation coefficients',{exact:true}).uncheck();
  await inspector.getByLabel('Show p-values in matrix',{exact:true}).check();
  await inspector.getByLabel('Significance measure',{exact:true}).selectOption('bh');
  await inspector.getByLabel('Maximum p-value or q-value',{exact:true}).fill('0.05');
  await inspector.getByLabel('Minimum absolute correlation |r|',{exact:true}).fill('0.8');
  await inspector.getByLabel('Positive correlation color',{exact:true}).fill('#123456');
  await inspector.getByLabel('Matrix layout',{exact:true}).selectOption('lower');
  await inspector.getByLabel('Show diagonal',{exact:true}).uncheck();
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  const check=async()=>{
   await cells.locator('[data-status="visible"]').getByText(/^q /).waitFor();
   assert.equal(await cells.locator('[data-status="visible"]').count(),1);
   assert.equal(await cells.locator('[data-status="filtered"]').count(),2);
   assert.equal(await cells.locator('[data-status="visible"] rect').getAttribute('fill'),'#123456');
  };
  await check();
  await panel.getByRole('button',{name:'Show data summary',exact:true}).click();
  const table=panel.getByRole('table',{name:'Pearson correlation pairs'});
  await table.waitFor();
  assert.equal(await table.locator('tbody tr').count(),3);
  const format=panel.getByRole('combobox',{name:'Export format'});
  await format.selectOption('csv');
  const download=panel.getByRole('button',{name:'Download',exact:true});
  const [csv]=await Promise.all([page.waitForEvent('download'),download.click()]);
  assert.match(await readFile(await csv.path(),'utf8'),/^variable_1,variable_2,n,pearson_r,p_two_sided,q_bh,display/);
  await format.selectOption('png');
  const [png]=await Promise.all([page.waitForEvent('download'),download.click()]);
  assert.equal((await readFile(await png.path())).subarray(0,8).toString('hex'),'89504e470d0a1a0a');

  const enable=async()=>{
   await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();
  };
  const workspace='Correlation matrix sample';
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill(workspace);
  await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();
  await enable();
  await ui.getByText('Actions for '+workspace,{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
  await close.press('Enter');
  await check();
  await table.waitFor();
 }finally{await page.close();}
}
