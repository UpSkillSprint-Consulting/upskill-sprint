import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkNpChart(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1050}});
 page.setDefaultTimeout(20000);
 try{
  const sample=JSON.parse(await readFile(new URL('../../tests/fixtures/pyplot-np-chart-sample.json',import.meta.url),'utf8'));
  const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const columns=[...sample.names.map(name=>({name,type:'number'})),{name:'Stage',type:'text'}];
  const rows=sample.defectives.map((count,index)=>[count,sample.size,index<11?'Before':'After']);
  const prepared=source.replace("name:'Sample process measurements'","name:'Defective Light Bulbs'")
   .replace("{name:'Shift',type:'text'},{name:'Diameter (mm)',type:'number'},{name:'Passed',type:'boolean'}",JSON.stringify(columns).slice(1,-1))
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(prepared,source);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body:prepared}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-np-chart-admin'};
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
  await menubar.getByRole('button',{name:'NP Chart',exact:true}).press('Enter');

  const setup=member.locator('#pp-np-chart');
  await setup.getByLabel('Defective counts',{exact:true}).selectOption({label:sample.names[0]});
  await setup.getByLabel('Subgroup sizes',{exact:true}).selectOption({label:sample.names[1]});
  await setup.getByRole('button',{name:'Create NP Chart',exact:true}).click();
  await setup.waitFor({state:'hidden'});
  const result=member.locator('#pp-result-document'),chart=result.locator('.pp-imr-result');
  const plot=chart.getByRole('region',{name:'NP Chart',exact:true});
  await plot.locator('.modebar').waitFor();
  assert.deepEqual(await plot.evaluate(el=>el.data.find(trace=>trace.name==='Defective count').y),
   sample.defectives);
  assert.deepEqual(await plot.evaluate(el=>el.data.find(trace=>trace.name==='Special-cause signal').x),[16]);
  await chart.getByText('NP Chart Diagnostic',{exact:true}).press('Enter');
  const diagnostic=chart.getByRole('region',{name:'Binomial probability plot',exact:true});
  await diagnostic.locator('.main-svg').first().waitFor();
  assert.equal(await diagnostic.evaluate(el=>el.data[0].customdata.length),24);
  await chart.getByText('NP Chart Diagnostic',{exact:true}).press('Enter');
  await chart.getByText(/^Special-cause signals · /).click();
  await chart.getByRole('button',{name:'NP · Sample 16 · Tests 1',exact:true}).click();
  const selection=chart.getByRole('region',{name:'Selected observation'});
  await selection.getByText(/Defectives: 17 · Inspected: 500/).waitFor();
  await selection.getByRole('button',{name:'Worksheet row 16',exact:true}).click();
  await member.locator('#pp-explorer').getByText('16',{exact:true}).first().waitFor();

  const edit=result.getByRole('button',{name:'Edit analysis',exact:true});
  const editor=result.getByRole('complementary',{name:'Edit NP Chart',exact:true});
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
  await expand(setup,'Row inclusion and estimation');
  await setup.getByLabel('Rows to estimate limits',{exact:true}).selectOption('omit');
  await setup.getByLabel('Baseline worksheet rows',{exact:true}).fill('13 14');
  await expand(setup,'Control limits and display bounds');
  await assumed.fill('255');
  const lowerBound=setup.getByLabel('NP Chart lower display bound',{exact:true});
  await lowerBound.fill('15');
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await setup.getByText(/The lower display bound exceeds the center line/).waitFor();
  await lowerBound.fill('');
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await plot.scrollIntoViewIfNeeded();
  const guidePoint=await plot.evaluate(el=>{
   const {xaxis,yaxis}=el._fullLayout;
   const rect=el.getBoundingClientRect();
   return {x:rect.left+xaxis._offset+xaxis.l2p(5),y:rect.top+yaxis._offset+yaxis.l2p(10.2)};
  });
  await page.mouse.move(guidePoint.x,guidePoint.y);
  await plot.locator('.hoverlayer').getByText('Before · CL: 10.2',{exact:false}).waitFor();

  await expand(chart,'NP Chart Diagnostic');
  const diagnosticStage=chart.getByLabel('Diagnostic stage',{exact:true});
  const method=chart.getByLabel('Diagnostic plot-point method',{exact:true});
  await diagnosticStage.selectOption({label:'After · Row 12'});
  await page.waitForFunction(()=>document.querySelector('[aria-label="Binomial probability plot"]')?.data?.[0]?.customdata?.length===11);
  assert.equal(await diagnostic.evaluate(el=>el.data[0].customdata.includes(13)),false);
  const chartPoints=await plot.evaluate(el=>el.data.filter(trace=>trace.name==='Defective count').flatMap(trace=>trace.y));
  const baseline=chart.getByLabel('Diagnostic baseline source',{exact:true});
  const baselineRows=chart.getByLabel('Diagnostic worksheet rows',{exact:true});
  const applyBaseline=chart.getByRole('button',{name:'Apply diagnostic baseline',exact:true});
  await baseline.selectOption('all');
  await applyBaseline.click();
  await page.waitForFunction(()=>document.querySelector('[aria-label="Binomial probability plot"]')?.data?.[0]?.customdata?.length===13);
  await baseline.selectOption('omit');
  await baselineRows.fill('12:14');
  await applyBaseline.click();
  await page.waitForFunction(()=>document.querySelector('[aria-label="Binomial probability plot"]')?.data?.[0]?.customdata?.length===10);
  assert.ok((await diagnostic.evaluate(el=>el.data[0].customdata)).every(row=>row>=15));
  await baseline.selectOption('include');
  await baselineRows.fill('invalid');
  await applyBaseline.click();
  await chart.getByText(/Enter worksheet row numbers or ranges/).waitFor();
  await baselineRows.fill('12:22');
  await applyBaseline.click();
  await page.waitForFunction(()=>document.querySelector('[aria-label="Binomial probability plot"]')?.data?.[0]?.customdata?.includes(13));
  assert.deepEqual((await diagnostic.evaluate(el=>el.data[0].customdata)).sort((a,b)=>a-b),Array.from({length:11},(_,i)=>12+i));
  assert.deepEqual(await plot.evaluate(el=>el.data.filter(trace=>trace.name==='Defective count').flatMap(trace=>trace.y)),chartPoints);
  const scores=await diagnostic.evaluate(el=>el.data[0].y.slice());
  await method.selectOption('kaplan-meier');
  await page.waitForFunction(previous=>document.querySelector('[aria-label="Binomial probability plot"]')?.data?.[0]?.y[0]!==previous,scores[0]);

  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const options=member.locator('#pp-result-graph-options'),inspector=member.locator('#pp-result-inspector');
  await expand(options,'NP Chart panels and guides');
  await options.getByLabel('NP Chart Split chart',{exact:true}).selectOption('count');
  await options.getByLabel('NP Chart Subgroups per page',{exact:true}).fill('5');
  await options.getByLabel('NP Chart Upper limit color (hex, blank for shared style)',{exact:true}).fill('#552299');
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
  await page.waitForFunction(()=>document.querySelector('[aria-label="NP Chart"]')?._fullLayout?.width===720);
  await result.getByRole('button',{name:'Resize chart',exact:true}).press('ArrowRight');
  await page.waitForFunction(()=>document.querySelector('[aria-label="NP Chart"]')?._fullLayout?.width===730);
  assert.equal(await plot.evaluate(el=>el._fullLayout.height),487);
  const xRange=()=>plot.evaluate(el=>el._fullLayout.xaxis.range.slice());
  await page.waitForFunction(()=>document.querySelector('[aria-label="NP Chart"]')?._fullLayout?.xaxis.range[0]===5.5);
  await plot.locator('.modebar-btn[data-attr="zoom"][data-val="in"]').click();
  const zoom=await xRange();
  assert.ok(zoom[0]>5.5);

  const enable=async()=>{
   await member.locator('#wp-consent-check').check();
   await member.locator('#wp-enable').click();
  };
  const name='Defective Light Bulbs NP Chart';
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
   const traces=document.querySelector('[aria-label="NP Chart"]')?.data;
   return traces?.some(trace=>trace.name==='Defective count')&&traces.some(trace=>trace.name==='UCL'&&trace.line.color==='#552299');
  });
  await page.waitForFunction(expected=>document.querySelector('[aria-label="NP Chart"]')?._fullLayout?.xaxis.range[0]===expected,zoom[0]);
  assert.deepEqual(await xRange(),zoom);
  assert.deepEqual(await plot.evaluate(el=>[el._fullLayout.width,el._fullLayout.height]),[730,487]);
  assert.equal(await chart.getByText('NP Chart Diagnostic',{exact:true}).evaluate(el=>el.closest('details').open),true);
  assert.equal(await diagnosticStage.locator('option:checked').textContent(),'After · Row 12');
  assert.equal(await method.inputValue(),'kaplan-meier');
  assert.equal(await baseline.inputValue(),'include');
  assert.equal(await baselineRows.inputValue(),'12:22');
  await diagnostic.locator('.main-svg').first().waitFor();
  assert.deepEqual((await diagnostic.evaluate(el=>el.data[0].customdata)).sort((a,b)=>a-b),Array.from({length:11},(_,i)=>12+i));
  await edit.click();
  await editor.waitFor();
  await expand(setup,'Historical parameters');
  await expand(setup,'Control limits and display bounds');
  assert.equal(Number(await historical.inputValue()),.04);
  assert.equal(Number(await assumed.inputValue()),255);
  await historical.fill('.2');
  await editor.getByRole('button',{name:'Discard changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  assert.ok(Math.abs(await plot.evaluate(el=>el.data.find(trace=>trace.name==='CL').y[0])-10.2)<1e-10);
 }finally{await page.close();}
}
