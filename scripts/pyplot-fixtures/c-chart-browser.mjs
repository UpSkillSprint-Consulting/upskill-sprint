import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkCChart(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1050}});
 page.setDefaultTimeout(20000);
 try{
  const sample=JSON.parse(await readFile(new URL('../../tests/fixtures/pyplot-wallpaper-defects.json',import.meta.url),'utf8'));
  const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const columns=['Defects','Feet inspected'].map(name=>({name,type:'number'})).concat({name:'Stage',type:'text'});
  const rows=sample.counts.map((count,index)=>[count,100,index<15?'Before':'After']);
  const prepared=source.replace("name:'Sample process measurements'","name:'Wallpaper Defects'")
   .replace("{name:'Shift',type:'text'},{name:'Diameter (mm)',type:'number'},{name:'Passed',type:'boolean'}",JSON.stringify(columns).slice(1,-1))
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(prepared,source);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body:prepared}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-c-chart-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const member=page.locator('#pyplot-member'),toolbar=member.locator('.pp-shell-toolbar');
  const menu=label=>member.locator('.pp-shell-menubar summary').filter({hasText:new RegExp('^'+label+'$')});
  const dismiss=member.getByRole('button',{name:'Close all windows',exact:true});
  assert.equal(await member.locator('.pp-shell-menubar > a').count(),0,'commands live inside the menu bar dropdowns');
  await menu('Data').click();
  await member.getByRole('link',{name:'Datasets',exact:true}).click();
  const loadSample=member.locator('#dm-sample:enabled');
  await loadSample.waitFor();
  await loadSample.press('Enter');
  await member.getByText('Worksheets (1)',{exact:true}).waitFor();
  await dismiss.press('Enter');
  const variableNames=['I-MR Chart','Xbar–R Chart','Xbar–S Chart','Median–R Chart'];
  await menu('Stat').hover();
  const controls=menu('Control Charts');
  await controls.hover();
  const controlItems=controls.locator('..').locator('.pp-chart-family-items').first();
  const variables=menu('Variable Chart');
  await variables.hover();
  const variableItems=variables.locator('..').locator('.pp-chart-family-items');
  await variableItems.getByRole('button',{name:'I-MR Chart',exact:true}).waitFor();
  assert.deepEqual(await variableItems.getByRole('button').allTextContents(),variableNames);
  const attributes=menu('Attributes Charts');
  await attributes.hover();
  const attributesItems=attributes.locator('..').locator('.pp-chart-family-items');
  await attributesItems.getByRole('button',{name:'C Chart',exact:true}).waitFor();
  assert.deepEqual(await attributesItems.getByRole('button').allTextContents(),['C Chart','U Chart','P Chart','NP Chart']);
  const anchor=await controls.boundingBox(), flyout=await controlItems.boundingBox();
  assert.ok(flyout.x>=anchor.x+anchor.width-1,'desktop control charts open beside Stat');
  const attributesFlyout=await attributesItems.boundingBox();
  assert.ok(attributesFlyout.x>=flyout.x+flyout.width-8,'attributes open beside control charts');
  await attributes.press('Escape');
  await controls.press('Escape');
  await menu('Stat').press('Escape');

  const statOptions=toolbar.locator('summary[aria-label="Stat"]');
  const toolbarControls=statOptions.locator('..').locator('summary').filter({hasText:/^Control Charts$/});
  await statOptions.press('Enter');
  await toolbarControls.press('ArrowRight');
  const toolbarItems=toolbarControls.locator('..').locator('.pp-chart-family-items').first();
  const toolbarVariables=toolbarItems.locator('summary').filter({hasText:/^Variable Chart$/});
  assert.equal(await toolbarVariables.evaluate(node=>node===document.activeElement),true);
  await toolbarVariables.press('ArrowRight');
  assert.deepEqual(await toolbarItems.getByRole('button').allTextContents(),variableNames);
  assert.equal(await toolbarItems.locator(':focus').textContent(),'I-MR Chart');
  await toolbarItems.getByRole('button',{name:'I-MR Chart',exact:true}).press('ArrowLeft');
  const toolbarAttributes=toolbarItems.locator('summary').filter({hasText:/^Attributes Charts$/});
  await toolbarAttributes.press('ArrowRight');
  const toolbarCChart=toolbarItems.getByRole('button',{name:'C Chart',exact:true});
  assert.equal(await toolbarCChart.evaluate(node=>node===document.activeElement),true);
  await toolbarCChart.press('ArrowLeft');
  assert.equal(await toolbarAttributes.evaluate(node=>node===document.activeElement),true);
  await toolbarAttributes.press('ArrowLeft');
  await statOptions.press('Escape');

  await menu('Graph').press('Enter');
  await menu('Quality Analysis').press('ArrowRight');
  const qualityItems=menu('Quality Analysis').locator('..').locator('.pp-chart-family-items');
  assert.deepEqual(await qualityItems.getByRole('button').allTextContents(),['Pareto Chart','Run Chart',...variableNames,'C Chart','U Chart','P Chart','NP Chart']);
  await qualityItems.getByRole('button',{name:'C Chart',exact:true}).click();
  const setup=member.locator('#pp-c-chart');
  await setup.getByLabel('Defect counts',{exact:true}).selectOption({label:'Defects'});
  await setup.getByLabel('Inspection exposure column (optional)',{exact:true}).selectOption({label:'Feet inspected'});
  await setup.getByText('C Chart rules',{exact:true}).click();
  await setup.getByLabel(/Test 2 ·/).check();
  await setup.getByRole('button',{name:'Create C Chart',exact:true}).click();
  await setup.getByText('C Chart opened in Results.',{exact:true}).waitFor({state:'attached'});
  await setup.waitFor({state:'hidden'});
  const result=member.locator('#pp-result-document'),chart=result.locator('.pp-imr-result');
  const plot=chart.getByRole('region',{name:'C Chart',exact:true});
  await plot.locator('.modebar').waitFor();
  assert.deepEqual(await plot.evaluate(el=>el.data.find(trace=>trace.name==='Defects').y),sample.counts);
  await chart.getByText('Special-cause signals · 2',{exact:true}).click();
  await chart.getByRole('button',{name:'C · Sample 12 · Tests 1',exact:true}).click();
  const selection=chart.getByRole('region',{name:'Selected observation'});
  await selection.getByRole('button',{name:'Worksheet row 12',exact:true}).click();
  await member.locator('#pp-explorer').getByText('12',{exact:true}).first().waitFor();
  await plot.evaluate(el=>{
   const point=el.data.find(trace=>trace.name==='Defects').customdata[12];
   el.emit('plotly_selected',{points:[{customdata:point}]});
  });
  assert.equal(await chart.getByLabel('Brushed worksheet rows',{exact:true}).inputValue(),'13');

  const options=member.locator('#pp-result-graph-options'),inspector=member.locator('#pp-result-inspector');
  async function split(mode){
   await result.getByRole('button',{name:'Graph Options',exact:true}).click();
   const summary=options.getByText('C Chart panels and guides',{exact:true});
   if(!await summary.evaluate(el=>el.closest('details').open))await summary.click();
   await options.getByLabel('C Chart Split chart',{exact:true}).selectOption(mode);
   if(mode==='count')await options.getByLabel('C Chart Subgroups per page',{exact:true}).fill('5');
   await options.getByLabel('C Chart Defect count reference lines (space-separated)',{exact:true}).fill('40');
   await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
   await inspector.getByRole('button',{name:'Close Graph Options',exact:true}).click();
  }
  await split('count');
  await chart.getByRole('button',{name:'Next chart page',exact:true}).click();
  await chart.getByText('Page 2 of 5 · Subgroup positions 6–10',{exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector('[aria-label="C Chart"]')?.data?.find(trace=>trace.name==='Defects')?.x[0]===6);
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const editor=result.getByRole('complementary',{name:'Edit C Chart',exact:true});
  await setup.getByLabel('Stage column',{exact:true}).selectOption({label:'Stage'});
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await split('stage');
  await chart.getByRole('button',{name:'Next chart page',exact:true}).click();
  const pageText=chart.getByText('Page 2 of 2 · After · Subgroup positions 16–25',{exact:true});
  await pageText.waitFor();
  const sizeSummary=result.getByText('Chart size',{exact:true});
  if(!await sizeSummary.evaluate(el=>el.closest('details').open))await sizeSummary.click();
  const size=sizeSummary.locator('..');
  await size.getByLabel('Width (px)',{exact:true}).fill('720');
  await size.getByLabel('Height (px)',{exact:true}).fill('480');
  await size.getByLabel('Lock aspect ratio',{exact:true}).check();
  await size.getByRole('button',{name:'Apply size',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[aria-label="C Chart"]')?._fullLayout?.width===720);
  await result.getByRole('button',{name:'Resize chart',exact:true}).press('ArrowRight');
  await page.waitForFunction(()=>document.querySelector('[aria-label="C Chart"]')?._fullLayout?.width===730);
  assert.equal(await plot.evaluate(el=>el._fullLayout.height),487);
  const xRange=()=>plot.evaluate(el=>el._fullLayout.xaxis.range.slice());
  await page.waitForFunction(()=>document.querySelector('[aria-label="C Chart"]')?._fullLayout?.xaxis.range[0]===15.5);
  await plot.locator('.modebar-btn[data-attr="zoom"][data-val="in"]').click();
  const zoom=await xRange();
  assert.ok(zoom[0]>15.5);

  const enable=async()=>{
   await member.locator('#wp-consent-check').check();
   await member.locator('#wp-enable').click();
  };
  const name='Wallpaper Defects C Chart';
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await member.locator('#wp-name').fill(name);await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await member.getByText('Actions for '+name,{exact:true}).click();
  await member.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Project restored.'));
  await dismiss.press('Enter');
  await pageText.waitFor();
  await page.waitForFunction(expected=>document.querySelector('[aria-label="C Chart"]')?._fullLayout?.xaxis.range[0]===expected,zoom[0]);
  assert.deepEqual(await xRange(),zoom);
  assert.deepEqual(await plot.evaluate(el=>[el._fullLayout.width,el._fullLayout.height]),[730,487]);
  assert.ok(await plot.evaluate(el=>el.layout.shapes.some(line=>line.y0===40&&line.y1===40)));
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  await setup.getByLabel('Inspection exposure column (optional)',{exact:true}).locator('option:checked')
   .filter({hasText:/^Feet inspected$/}).waitFor({state:'attached'});
  await setup.getByLabel('Stage column',{exact:true}).locator('option:checked')
   .filter({hasText:/^Stage$/}).waitFor({state:'attached'});
 }finally{await page.close();}
}
