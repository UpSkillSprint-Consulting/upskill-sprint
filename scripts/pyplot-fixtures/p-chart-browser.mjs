import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkPChart(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1050}});
 page.setDefaultTimeout(20000);
 try{
  const {unansweredCalls:sample}=JSON.parse(await readFile(new URL('../../tests/fixtures/pyplot-p-chart-samples.json',import.meta.url),'utf8'));
  const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const columns=[...sample.names.map(name=>({name,type:'number'})),{name:'Stage',type:'text'}];
  const rows=sample.defectives.map((count,index)=>[count,sample.sizes[index],index<11?'Before':'After']);
  const prepared=source.replace("name:'Sample process measurements'","name:'Unanswered Calls'")
   .replace("{name:'Shift',type:'text'},{name:'Diameter (mm)',type:'number'},{name:'Passed',type:'boolean'}",JSON.stringify(columns).slice(1,-1))
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(prepared,source);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body:prepared}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-p-chart-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const member=page.locator('#pyplot-member'),toolbar=member.locator('.pp-shell-toolbar'),menubar=member.locator('.pp-shell-menubar');
  const menu=label=>menubar.locator('summary').filter({hasText:new RegExp('^'+label+'$')});
  const dismiss=member.getByRole('button',{name:'Close all windows',exact:true});
  await menu('Data').press('Enter');
  await menubar.getByRole('link',{name:'Datasets',exact:true}).press('Enter');
  await member.locator('#dm-sample:enabled').press('Enter');
  await member.getByText('Worksheets (1)',{exact:true}).waitFor();
  await dismiss.press('Enter');
  await menu('Stat').press('Enter');
  await menu('Control Charts').press('ArrowRight');
  await menu('Attributes Charts').press('ArrowRight');
  await menubar.getByRole('button',{name:'P Chart',exact:true}).press('Enter');

  const setup=member.locator('#pp-p-chart');
  await setup.getByLabel('Defective counts',{exact:true}).selectOption({label:sample.names[0]});
  await setup.getByLabel('Subgroup sizes',{exact:true}).selectOption({label:sample.names[1]});
  await setup.getByRole('button',{name:'Create P Chart',exact:true}).click();
  await setup.waitFor({state:'hidden'});
  const result=member.locator('#pp-result-document'),chart=result.locator('.pp-imr-result');
  const plot=chart.getByRole('region',{name:'P Chart',exact:true});
  await plot.locator('.modebar').waitFor();
  assert.deepEqual(await plot.evaluate(el=>el.data.find(trace=>trace.name==='Percent defective').y),
   rows.map(([count,size])=>count/size));
  assert.equal(await plot.evaluate(el=>el.data.some(trace=>trace.name==='Special-cause signal')),false);
  await chart.getByText('P Chart Diagnostic',{exact:true}).press('Enter');
  const diagnostic=chart.getByRole('region',{name:'Binomial probability plot',exact:true});
  await diagnostic.locator('.main-svg').first().waitFor();
  assert.equal(await diagnostic.evaluate(el=>el.data[0].customdata.length),21);
  await chart.getByText('P Chart Diagnostic',{exact:true}).press('Enter');

  const edit=result.getByRole('button',{name:'Edit analysis',exact:true});
  const editor=result.getByRole('complementary',{name:'Edit P Chart',exact:true});
  const historical=setup.getByLabel('Historical defective proportion (0–1)',{exact:true});
  const assumed=setup.getByLabel('Assumed subgroup size for straight limits (optional)',{exact:true});
  const expand=async(root,label)=>{
   const section=root.getByText(label,{exact:true});
   if(!await section.evaluate(el=>el.closest('details').open))await section.press('Enter');
  };
  await edit.click();
  await setup.getByLabel('Stage column',{exact:true}).selectOption({label:'Stage'});
  await expand(setup,'Historical parameters');
  await historical.fill('.04');
  await expand(setup,'Control limits and display bounds');
  await assumed.fill('255');
  const lowerBound=setup.getByLabel('P Chart lower display bound',{exact:true});
  await lowerBound.fill('.05');
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await setup.getByText(/The lower display bound exceeds the center line/).waitFor();
  await lowerBound.fill('');
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await chart.getByText(/^Special-cause signals · /).click();
  await chart.getByRole('button',{name:'P · Sample 1 · Tests 1',exact:true}).click();
  const selection=chart.getByRole('region',{name:'Selected observation'});
  await selection.getByText(/Defectives: 25 · Inspected: 250/).waitFor();
  await selection.getByRole('button',{name:'Worksheet row 1',exact:true}).click();
  await member.locator('#pp-explorer').getByText('1',{exact:true}).first().waitFor();

  await expand(chart,'P Chart Diagnostic');
  const diagnosticStage=chart.getByLabel('Diagnostic stage',{exact:true});
  const method=chart.getByLabel('Diagnostic plot-point method',{exact:true});
  await diagnosticStage.selectOption({label:'After · Row 12'});
  await page.waitForFunction(()=>document.querySelector('[aria-label="Binomial probability plot"]')?.data?.[0]?.customdata?.length===10);
  const scores=await diagnostic.evaluate(el=>el.data[0].y.slice());
  await method.selectOption('kaplan-meier');
  await page.waitForFunction(previous=>document.querySelector('[aria-label="Binomial probability plot"]')?.data?.[0]?.y[0]!==previous,scores[0]);

  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const options=member.locator('#pp-result-graph-options'),inspector=member.locator('#pp-result-inspector');
  await expand(options,'P Chart panels and guides');
  await options.getByLabel('P Chart Defective scale',{exact:true}).selectOption('proportion');
  await options.getByLabel('P Chart Split chart',{exact:true}).selectOption('count');
  await options.getByLabel('P Chart Subgroups per page',{exact:true}).fill('5');
  await options.getByLabel('P Chart Upper limit color (hex, blank for shared style)',{exact:true}).fill('#552299');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await inspector.getByRole('button',{name:'Close Graph Options',exact:true}).click();
  await chart.getByRole('button',{name:'Next chart page',exact:true}).click();
  const pageLabel=chart.getByText('Page 2 of 5 · Subgroup positions 6–10',{exact:true});
  await pageLabel.waitFor();
  await expand(result,'Chart size');
  const size=result.getByText('Chart size',{exact:true}).locator('..');
  await size.getByLabel('Width (px)',{exact:true}).fill('720');
  await size.getByLabel('Height (px)',{exact:true}).fill('480');
  await size.getByLabel('Lock aspect ratio',{exact:true}).check();
  await size.getByRole('button',{name:'Apply size',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[aria-label="P Chart"]')?._fullLayout?.width===720);
  await result.getByRole('button',{name:'Resize chart',exact:true}).press('ArrowRight');
  await page.waitForFunction(()=>document.querySelector('[aria-label="P Chart"]')?._fullLayout?.width===730);
  assert.equal(await plot.evaluate(el=>el._fullLayout.height),487);
  const xRange=()=>plot.evaluate(el=>el._fullLayout.xaxis.range.slice());
  await page.waitForFunction(()=>document.querySelector('[aria-label="P Chart"]')?._fullLayout?.xaxis.range[0]===5.5);
  await plot.locator('.modebar-btn[data-attr="zoom"][data-val="in"]').click();
  const zoom=await xRange();
  assert.ok(zoom[0]>5.5);

  const enable=async()=>{
   await member.locator('#wp-consent-check').check();
   await member.locator('#wp-enable').click();
  };
  const name='Unanswered Calls P Chart';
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
  if(await dismiss.isVisible())await dismiss.press('Enter');
  await pageLabel.waitFor();
  await page.waitForFunction(()=>{
   const traces=document.querySelector('[aria-label="P Chart"]')?.data;
   return traces?.some(trace=>trace.name==='Proportion defective')&&traces.some(trace=>trace.name==='UCL'&&trace.line.color==='#552299');
  });
  await page.waitForFunction(expected=>document.querySelector('[aria-label="P Chart"]')?._fullLayout?.xaxis.range[0]===expected,zoom[0]);
  assert.deepEqual(await xRange(),zoom);
  assert.deepEqual(await plot.evaluate(el=>[el._fullLayout.width,el._fullLayout.height]),[730,487]);
  assert.equal(await chart.getByText('P Chart Diagnostic',{exact:true}).evaluate(el=>el.closest('details').open),true);
  assert.equal(await diagnosticStage.locator('option:checked').textContent(),'After · Row 12');
  assert.equal(await method.inputValue(),'kaplan-meier');
  await diagnostic.locator('.main-svg').first().waitFor();
  assert.equal(await diagnostic.evaluate(el=>el.data[0].customdata.length),10);
  await edit.click();
  await editor.waitFor();
  await expand(setup,'Historical parameters');
  await expand(setup,'Control limits and display bounds');
  assert.equal(Number(await historical.inputValue()),.04);
  assert.equal(Number(await assumed.inputValue()),255);
  await historical.fill('.2');
  await editor.getByRole('button',{name:'Discard changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  assert.equal(await plot.evaluate(el=>el.data.find(trace=>trace.name==='CL').y[0]),.04);
 }finally{await page.close();}
}
