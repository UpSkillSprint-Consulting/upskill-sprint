import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkUChart(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1050}});
 page.setDefaultTimeout(20000);
 try{
  const sample=JSON.parse(await readFile(new URL('../../tests/fixtures/pyplot-transcription-errors.json',import.meta.url),'utf8'));
  const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const columns=[{name:'Errors',type:'number'},{name:'Number of Pages',type:'number'},{name:'Stage',type:'text'},
   {name:'Rates A',type:'number'},{name:'Rates B',type:'number'}];
  const rows=sample.errors.map((count,index)=>[count,sample.pages[index],index<15?'Before':'After',
   index===0?.16:null,index===0?.19:index===1?.27:null]);
  const prepared=source.replace("name:'Sample process measurements'","name:'Transcription Errors'")
   .replace("{name:'Shift',type:'text'},{name:'Diameter (mm)',type:'number'},{name:'Passed',type:'boolean'}",JSON.stringify(columns).slice(1,-1))
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(prepared,source);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body:prepared}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-u-chart-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const member=page.locator('#pyplot-member'),toolbar=member.locator('.pp-shell-toolbar'),menubar=member.locator('.pp-shell-menubar');
  const menu=label=>menubar.locator('summary').filter({hasText:new RegExp('^'+label+'$')});
  const dismiss=member.getByRole('button',{name:'Close all windows',exact:true});
  await menu('Data').press('Enter');
  await menubar.getByRole('link',{name:'Datasets',exact:true}).press('Enter');
  const load=member.locator('#dm-sample:enabled');
  await load.waitFor();
  await load.press('Enter');
  await member.getByText('Worksheets (1)',{exact:true}).waitFor();
  await dismiss.press('Enter');
  await menu('Stat').press('Enter');
  await menu('Control Charts').press('ArrowRight');
  await menu('Attributes Charts').press('ArrowRight');
  await menubar.getByRole('button',{name:'U Chart',exact:true}).press('Enter');
  const setup=member.locator('#pp-u-chart');
  await setup.getByLabel('Defect counts',{exact:true}).selectOption({label:'Errors'});
  await setup.getByLabel('Subgroup sizes',{exact:true}).selectOption({label:'Number of Pages'});
  await setup.getByText('U Chart rules',{exact:true}).press('Enter');
  await setup.getByLabel(/Test 2 ·/).check();
  await setup.getByRole('button',{name:'Create U Chart',exact:true}).click();
  await setup.waitFor({state:'hidden'});

  const result=member.locator('#pp-result-document'),chart=result.locator('.pp-imr-result');
  const plot=chart.getByRole('region',{name:'U Chart',exact:true});
  await plot.locator('.modebar').waitFor();
  const plotted=await plot.evaluate(el=>el.data.find(trace=>trace.name==='Defects per unit').y);
  assert.deepEqual(plotted,sample.errors.map((count,i)=>count/sample.pages[i]));
  await chart.getByText('Special-cause signals · 2',{exact:true}).click();
  await chart.getByRole('button',{name:'U · Sample 6 · Tests 1',exact:true}).click();
  const selection=chart.getByRole('region',{name:'Selected observation'});
  await selection.getByText(/Defects: 18 · Exposure: 30/).waitFor();
  await selection.getByRole('button',{name:'Worksheet row 6',exact:true}).click();
  await member.locator('#pp-explorer').getByText('6',{exact:true}).first().waitFor();
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  let editor=result.getByRole('complementary',{name:'Edit U Chart',exact:true});
  const mode=setup.getByLabel('Subgroup size source',{exact:true});
  await mode.selectOption('constant');
  await setup.getByLabel('Constant subgroup size',{exact:true}).fill('30');
  await editor.getByRole('button',{name:'Discard changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  assert.deepEqual(await plot.evaluate(el=>el.data.find(trace=>trace.name==='Defects per unit').y),plotted);
  const openSection=async label=>{
   const section=setup.getByText(label,{exact:true});
   if(!await section.evaluate(el=>el.closest('details').open))await section.press('Enter');
  };
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  await setup.getByLabel('Stage column',{exact:true}).selectOption({label:'Stage'});
  await openSection('Historical parameters');
  const stageTable=setup.getByRole('table',{name:'U Chart stage settings'});
  const historicalColumn=setup.getByLabel('Historical means from a worksheet column (optional)',{exact:true});
  const loadStages=setup.getByRole('button',{name:'Load stages from worksheet',exact:true});
  await historicalColumn.selectOption({label:'Rates A'});
  await loadStages.click();
  await stageTable.locator('tbody span').filter({hasText:/^0\.16$/}).waitFor();
  await stageTable.locator('tbody span').filter({hasText:/^Estimate from stage$/}).waitFor();
  await historicalColumn.selectOption({label:'Rates B'});
  await setup.getByText('Load stages to see the rates from the selected worksheet column.',{exact:true}).waitFor();
  assert.equal(await stageTable.getByText('0.16',{exact:true}).count(),0);
  await loadStages.click();
  await stageTable.locator('tbody span').filter({hasText:/^0\.27$/}).waitFor();
  await historicalColumn.selectOption({label:'Rates A'});
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  const estimated=rows.slice(15);
  const expectedCenters=[.16,estimated.reduce((sum,row)=>sum+row[0],0)/estimated.reduce((sum,row)=>sum+row[1],0)];
  const centerLines=()=>plot.evaluate(el=>el.data.filter(trace=>trace.name==='CL').map(trace=>trace.y[0]));
  await page.waitForFunction(()=>document.querySelector('[aria-label="U Chart"]')?.data?.filter(trace=>trace.name==='CL').length===2);
  assert.deepEqual(await centerLines(),expectedCenters);
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  await openSection('Historical parameters');
  await stageTable.locator('tbody span').filter({hasText:/^0\.16$/}).waitFor();
  await historicalColumn.selectOption('');
  await loadStages.click();
  await stageTable.getByLabel('Stage label 2',{exact:true}).waitFor();
  assert.equal(await stageTable.getByLabel('Stage label 1',{exact:true}).inputValue(),'Before');
  assert.equal(await stageTable.getByLabel('Stage start row 2',{exact:true}).inputValue(),'16');
  await setup.getByLabel('Historical defect rate',{exact:true}).fill('.21');
  await stageTable.getByLabel('Stage rate source 1',{exact:true}).selectOption('historical');
  await stageTable.getByLabel('Stage historical rate 1',{exact:true}).fill('.16');
  await stageTable.getByLabel('Stage rate source 2',{exact:true}).selectOption('estimate');
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.querySelector('[aria-label="U Chart"]')?.data?.filter(trace=>trace.name==='CL').length===2);
  assert.deepEqual(await centerLines(),expectedCenters);
  await chart.getByText('U Chart Diagnostic',{exact:true}).press('Enter');
  const diagnostic=chart.getByRole('region',{name:'Poisson probability plot',exact:true});
  await diagnostic.locator('.main-svg').first().waitFor();
  const stageSelect=chart.getByLabel('Diagnostic stage',{exact:true});
  const diagnosticRows=()=>diagnostic.evaluate(el=>el.data[0].customdata.slice().sort((a,b)=>a-b));
  assert.deepEqual(await diagnosticRows(),Array.from({length:15},(_,index)=>index+1));
  await stageSelect.selectOption('1');
  await page.waitForFunction(()=>document.querySelector('[aria-label="Poisson probability plot"]')?.data?.[0]?.customdata?.length===10);
  assert.deepEqual(await diagnosticRows(),Array.from({length:10},(_,index)=>index+16));
  await chart.getByText('U Chart Diagnostic',{exact:true}).press('Enter');

  await result.getByRole('button',{name:'Graph Options',exact:true}).click();
  const options=member.locator('#pp-result-graph-options'),inspector=member.locator('#pp-result-inspector');
  const guides=options.getByText('U Chart panels and guides',{exact:true});
  if(!await guides.evaluate(el=>el.closest('details').open))await guides.press('Enter');
  await options.getByLabel('U Chart Split chart',{exact:true}).selectOption('count');
  await options.getByLabel('U Chart Subgroups per page',{exact:true}).fill('5');
  await options.getByLabel('U Chart Upper limit color (hex, blank for shared style)',{exact:true}).fill('#552299');
  await inspector.getByRole('button',{name:'Apply graph options',exact:true}).click();
  await inspector.getByRole('button',{name:'Close Graph Options',exact:true}).click();
  await chart.getByRole('button',{name:'Next chart page',exact:true}).click();
  const pageLabel=chart.getByText('Page 2 of 5 · Subgroup positions 6–10',{exact:true});
  await pageLabel.waitFor();
  await page.waitForFunction(()=>document.querySelector('[aria-label="U Chart"]')?.data?.find(trace=>trace.name==='Defects per unit')?.x[0]===6);

  const enable=async()=>{
   await member.locator('#wp-consent-check').check();
   await member.locator('#wp-enable').click();
  };
  const name='Transcription Errors U Chart';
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
  await page.waitForFunction(()=>document.querySelector('[aria-label="U Chart"]')?.data?.find(trace=>trace.name==='UCL')?.line.color==='#552299');
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  editor=result.getByRole('complementary',{name:'Edit U Chart',exact:true});
  await editor.waitFor();
  assert.equal(await mode.inputValue(),'column');
  assert.equal(await setup.getByLabel('Subgroup sizes',{exact:true}).locator('option:checked').textContent(),'Number of Pages');
  await openSection('Historical parameters');
  const firstRate=stageTable.getByLabel('Stage historical rate 1',{exact:true});
  await firstRate.waitFor();
  assert.equal(Number(await firstRate.inputValue()),.16);
  assert.equal(await stageTable.getByLabel('Stage rate source 2',{exact:true}).inputValue(),'estimate');
  await editor.getByRole('button',{name:'Discard changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await chart.getByText('U Chart Diagnostic',{exact:true}).press('Enter');
  await diagnostic.locator('.main-svg').first().waitFor();
  assert.deepEqual(await diagnosticRows(),Array.from({length:15},(_,index)=>index+1));
 }finally{await page.close();}
}
