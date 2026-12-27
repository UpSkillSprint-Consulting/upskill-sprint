
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkRunChart(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1050}});
 page.setDefaultTimeout(20000);
 try{
  const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const sample=JSON.parse(await readFile(new URL('../../tests/fixtures/pyplot-radon-time.json',import.meta.url),'utf8'));
  const columns=[...sample.columns,'Reading 1','Reading 2','Batch'].map(name=>({name,type:'number'}));
  const readings=[...Map.groupBy(sample.rows,row=>row[1]).values()].map(group=>group.map(row=>row[0]));
  const rows=sample.rows.map((row,index)=>[...row,...(readings[index]??[null,null]),index<10?1:2]);
  const body=source.replace(/\{name:'Sample process measurements',[\s\S]*?\]\}/,
   ()=>JSON.stringify({name:'Radon Time',source:{kind:'sample'},columns,rows}));
  assert.notEqual(body,source);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-run-chart-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const member=page.locator('#pyplot-member'),toolbar=member.locator('.pp-shell-toolbar');
  const menu=label=>member.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+label+'$')});
  const close=member.getByRole('button',{name:'Close all windows',exact:true});
  await menu('Data').click();
  await member.getByRole('link',{name:'Datasets',exact:true}).click();
  await member.locator('#dm-sample').click();
  await member.getByText('Worksheets (1)',{exact:true}).waitFor();
  await close.press('Enter');
  await menu('Stat').click();
  await menu('Quality Tools').press('ArrowRight');
  await member.getByRole('button',{name:'Run Chart',exact:true}).filter({visible:true}).first().click();
  const setup=member.locator('#pp-run-chart');
  const setupNavigation=setup.locator('..').getByRole('navigation',{name:'Analysis settings'});
  await setupNavigation.getByRole('button',{name:'Measurements and order',exact:true}).waitFor();
  await setup.getByLabel('Measurements',{exact:true}).selectOption({label:'Radon Level'});
  await setup.getByLabel('Subgroup ID',{exact:true}).selectOption({label:'Day'});
  await setup.getByRole('button',{name:'Create Run Chart',exact:true}).click();
  await setup.waitFor({state:'hidden'});
  const result=member.locator('#pp-result-document');
  const chart=result.locator('.pp-imr-canvas[aria-label="Run Chart"]');
  const tests=result.getByRole('region',{name:'Randomness tests'});
  const medianTrace='Subgroup mean';
  const values=()=>chart.evaluate((el,name)=>el.data.find(trace=>trace.name===name).y.filter(Number.isFinite),medianTrace);
  await chart.locator('.modebar').waitFor();
  const expected=await values();
  assert.equal(expected.length,20);
  await tests.getByRole('cell',{name:'0.033',exact:true}).waitFor();
  for(const test of ['Clustering','Mixtures','Trends','Oscillation'])
   await tests.getByRole('cell',{name:test,exact:true}).waitFor();

  await tests.getByLabel(/Runs about the median/).selectOption('1');
  const selected=result.getByRole('region',{name:'Selected observation'});
  await selected.getByRole('button',{name:'Worksheet row 3',exact:true}).click();
  await member.locator('#pp-explorer').getByText('3',{exact:true}).first().waitFor();
  const selectedTrace=await chart.evaluate(el=>el.data.find(trace=>trace.marker?.symbol==='circle-open')?.x);
  assert.deepEqual(selectedTrace,[2,3,4,5,6]);

  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const editor=result.getByRole('complementary',{name:'Edit Run Chart',exact:true});
  await setup.getByLabel('Data layout',{exact:true}).selectOption('wide');
  await setup.getByLabel('Measurements',{exact:true}).selectOption([{label:'Reading 1'},{label:'Reading 2'}]);
  await setup.getByText('Row inclusion',{exact:true}).click();
  await setup.getByLabel('Rows to chart',{exact:true}).selectOption('include');
  await setup.getByLabel('Matching worksheet rows',{exact:true}).fill('1:20');
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await chart.locator('.modebar').waitFor();
  assert.deepEqual(await values(),expected);
  await tests.getByRole('cell',{name:'0.033',exact:true}).waitFor();

  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  await setup.getByLabel('Stage column',{exact:true}).selectOption({label:'Batch'});
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await chart.locator('.modebar').waitFor();
  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const options=member.locator('#pp-result-graph-options');
  await options.getByText('Run Chart panels and guides',{exact:true}).click();
  await options.getByLabel('Run Chart Split chart',{exact:true}).selectOption('stage');
  const inspector=member.locator('#pp-result-inspector');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await inspector.getByRole('button',{name:'Close Graph Options',exact:true}).click();
  await result.getByRole('button',{name:'Next chart page',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[aria-label="Run Chart"]')?.data
   ?.find(trace=>trace.name==='Subgroup mean')?.x[0]===11).catch(async()=>{
   const visible=await chart.evaluate(el=>el.data.find(trace=>trace.name==='Subgroup mean')?.x[0]);
   throw new Error('Unexpected second stage start: '+visible);
  });

  const enable=async()=>{
   await member.locator('#wp-consent-check').check();
   await member.locator('#wp-enable').click();
  };
  const name='Radon Run Chart browser sample';
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await member.locator('#wp-name').fill(name);
  await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();
  await enable();
  await member.getByText('Actions for '+name,{exact:true}).click();
  await member.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
  await close.press('Enter');
  await chart.locator('.modebar').waitFor();
  assert.deepEqual(await values(),expected.slice(10));
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const dockedSetup=editor.locator('#pp-run-chart');
  await dockedSetup.waitFor();
  assert.equal(await dockedSetup.getByLabel('Data layout',{exact:true}).inputValue(),'wide');
  assert.equal(await dockedSetup.getByLabel('Stage column',{exact:true}).locator('option:checked').textContent(),'Batch');
 }finally{await page.close();}
}
