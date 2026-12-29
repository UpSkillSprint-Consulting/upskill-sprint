import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkDoeFactorial(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.setDefaultTimeout(20000);
 try{
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.addInitScript(()=>{
   const user={id:'synthetic-doe-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar'),result=ui.locator('#pp-result-document');
  const close=ui.getByRole('button',{name:'Close all windows',exact:true});
  const command=async name=>{
   const menu=ui.locator('.pp-shell-menubar');
   await menu.getByText('Stat',{exact:true}).press('Home');
   await menu.getByText('DOE',{exact:true}).press('ArrowDown');
   await menu.getByRole('button',{name,exact:true}).press('Enter');
  };
  await command('Create Factorial Design');
  const setup=ui.locator('#pp-doe-design');
  await setup.getByRole('checkbox',{name:'Randomize within blocks'}).uncheck();
  await setup.getByText('Preview run schedule',{exact:true}).click();
  await setup.getByText('20 planned runs · 16 corners · 4 centers',{exact:true}).waitFor();
  const previewRows=setup.locator('tbody tr');
  await previewRows.nth(19).waitFor();
  assert.equal(await previewRows.count(),20);
  const sidebar=page.getByRole('dialog',{name:'Create Factorial Design'}).getByRole('navigation',{name:'Analysis settings'});
  await sidebar.getByRole('button',{name:'Factors and levels',exact:true}).press('Enter');
  await sidebar.getByRole('button',{name:'All settings',exact:true}).press('Enter');
  await setup.getByRole('button',{name:'Create design worksheet'}).press('Enter');
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  const first=ui.locator('#pe-body [data-pe-position="0"][data-pe-column="9"]');
  await first.waitFor();
  const responses=Array.from({length:20},(_,i)=>{
   if(i>=16)return [54,55,55,56][i-16];
   const [a,b,c]=[1,2,4].map(mask=>i&mask?1:-1);
   return 50+3*a-2*b+1.5*c+2*a*b+.75*a*c-.5*b*c+(i<8?-1:1);
  });
  const enterResponses=async(values,column)=>{
   for(const [index,value] of values.entries()){
    const cell=ui.locator('#pe-body [data-pe-position="'+index+'"][data-pe-column="'+column+'"]');
    await cell.dblclick();
    const editor=ui.locator('.pp-cell-box');
    await editor.fill(String(value));
    await editor.press('Enter');
    await page.waitForFunction(({index,value,column})=>document.querySelector('#pe-body [data-pe-position="'+index+'"][data-pe-column="'+column+'"]')?.textContent===String(value),{index,value,column});
   }
  };
  await enterResponses(responses,9);
  await page.waitForFunction(()=>document.querySelector('#pe-body [data-pe-position="19"][data-pe-column="9"]')?.textContent==='56');
  await command('Analyze Factorial Design');
  const analysis=ui.locator('#pp-doe-factorial');
  assert.equal(await analysis.getByLabel('Response',{exact:true}).evaluate(node=>node.selectedOptions[0].textContent),'Seal strength');
  await analysis.getByRole('button',{name:'Create Factorial Analysis',exact:true}).click();
  const verdict=result.getByText('20 of 20 runs analyzed · Seal strength',{exact:true});
  await verdict.waitFor();
  const table=result.getByRole('table',{name:'Adjusted analysis of variance'});
  assert.deepEqual(await table.getByRole('row').filter({hasText:'Curvature'}).getByRole('cell').allTextContents(),['Curvature','1','80.00','80.00','53.33','<0.01']);
  const plot=result.locator('.pp-ttest-figure');
  await plot.locator('.main-svg').first().waitFor();
  await plot.evaluate(node=>node.emit('plotly_click',{points:[{customdata:[4]}]}));
  await result.getByRole('button',{name:'Go to worksheet row 4',exact:true}).waitFor();
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const editor=result.getByRole('complementary',{name:'Edit Analyze Factorial Design',exact:true});
  await editor.getByLabel('Confidence level (%)',{exact:true}).fill('90');
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await verdict.waitFor();
  await result.getByText('Export chart',{exact:true}).click();
  await result.getByLabel('Export format',{exact:true}).selectOption('csv');
  const [download]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  assert.equal(download.suggestedFilename(),'doe-factorial.csv');
  assert.match(await readFile(await download.path(),'utf8'),/"Worksheet row","Run ID","Run order"/);

  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill('DOE reference');await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await ui.getByText('Actions for DOE reference',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>/Project restored[.]|Project operation failed[.]/.test(document.getElementById('wp-status').textContent));
  assert.match(await ui.locator('#wp-status').textContent(),/Project restored[.]/,await ui.locator('#wp-error').textContent());
  if(await close.isVisible())await close.press('Enter');
  await verdict.waitFor();
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  assert.equal(await editor.getByLabel('Confidence level (%)',{exact:true}).inputValue(),'90');
  await editor.getByRole('button',{name:'Discard changes',exact:true}).click();

  await command('Create Factorial Design');
  for(const [label,value] of [['Design','general'],['Number of factors','2'],['Factor A type','categorical']])
   await setup.getByLabel(label,{exact:true}).selectOption(value);
  for(const [label,value] of [['Experiment name','Mixed factors'],['Response name','Joint strength'],['Factor A name','Material'],
   ['Factor A levels (separate with |)','Copper | Bronze | Nickel'],['Factor B name','Temperature'],['Factor B levels (separate with |)','20 | 40']])
   await setup.getByLabel(label,{exact:true}).fill(value);
  await setup.getByRole('checkbox',{name:'Randomize within blocks'}).uncheck();
  await setup.getByText('12 planned runs · 6 treatment combinations',{exact:true}).waitFor();
  await setup.getByRole('button',{name:'Create design worksheet'}).press('Enter');
  await ui.getByText('Worksheets (2)',{exact:true}).waitFor();
  await enterResponses([8,9,14,10,13,14,10,11,16,12,15,16],8);
  await command('Analyze Factorial Design');
  assert.equal(await analysis.getByLabel('Factorial model',{exact:true}).inputValue(),'general');
  await analysis.getByLabel('Highest interaction order',{exact:true}).selectOption('custom');
  await analysis.getByLabel('Model terms',{exact:true}).selectOption(['1','2','3']);
  await analysis.getByLabel('Diagnostic plots',{exact:true}).selectOption(['qq','cooks','factor']);
  await analysis.getByLabel('Residual factor',{exact:true}).selectOption({label:'Material'});
  await analysis.getByRole('checkbox',{name:'Predict a new run',exact:true}).check();
  await analysis.getByLabel('Prediction level for factor A',{exact:true}).selectOption({label:'Bronze'});
  await analysis.getByLabel('Prediction level for factor B',{exact:true}).selectOption({label:'40'});
  await analysis.getByRole('button',{name:'Create Factorial Analysis',exact:true}).click();
  const mixed=result.getByText('12 of 12 runs analyzed · Joint strength',{exact:true});
  await mixed.waitFor();
  const forecast=result.getByRole('table',{name:'Prediction from this fit'});
  const predicted=await forecast.locator('tbody td').allTextContents();
  assert.deepEqual(predicted.slice(0,3),['Bronze','40','14.00']);
  await plot.getByText('Normal Q–Q',{exact:true}).waitFor();
  await plot.locator('.annotation-text').filter({hasText:'Cook’s distance'}).waitFor();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await ui.getByText('Actions for DOE reference',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>/Project restored[.]|Project operation failed[.]/.test(document.getElementById('wp-status').textContent));
  assert.match(await ui.locator('#wp-status').textContent(),/Project restored[.]/,await ui.locator('#wp-error').textContent());
  if(await close.isVisible())await close.press('Enter');
  await mixed.waitFor();
  assert.deepEqual(await forecast.locator('tbody td').allTextContents(),predicted);
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const values=label=>editor.getByLabel(label,{exact:true}).evaluate(select=>[...select.selectedOptions].map(option=>option.value));
  assert.deepEqual(await values('Model terms'),['1','2','3']);
  assert.deepEqual(await values('Diagnostic plots'),['qq','cooks','factor']);
  assert.equal(await editor.getByLabel('Prediction level for factor A',{exact:true}).inputValue(),'1');
  await editor.getByRole('button',{name:'Discard changes',exact:true}).click();
  await command('Create Factorial Design');
  await setup.getByLabel('Design',{exact:true}).selectOption('plackett-burman');
  await setup.getByLabel('Experiment name',{exact:true}).fill('Screening reference');
  await setup.getByLabel('Number of factors',{exact:true}).selectOption('11');
  await setup.getByRole('checkbox',{name:'Include full foldover',exact:true}).check();
  await setup.getByText('48 planned runs · 12 screening runs per replicate plus 12 foldover runs',{exact:true}).waitFor();
  const previewSummary=setup.getByText('Preview run schedule',{exact:true});
  if(!await previewSummary.locator('..').evaluate(node=>node.open))await previewSummary.click();
  await setup.getByText('Largest absolute main effect to interaction correlation · Base 0.33 · Full foldover 0.00',{exact:true}).waitFor();
  await setup.getByRole('checkbox',{name:'Include full foldover',exact:true}).uncheck();
  await setup.getByRole('button',{name:'Create design worksheet'}).press('Enter');
  await ui.getByText('Worksheets (3)',{exact:true}).waitFor();
  await command('Analyze Factorial Design');
  assert.equal(await analysis.getByLabel('Factorial model',{exact:true}).inputValue(),'screening');
  assert.equal(await analysis.getByLabel('Number of factors',{exact:true}).inputValue(),'11');
  await close.press('Enter');
  await enterResponses([34],17);
  await command('Fold Over Worksheet');
  const fold=ui.locator('#pp-doe-foldover');
  await fold.getByRole('button',{name:'Preview foldover',exact:true}).click();
  await fold.getByText('24 original runs retained · 24 new foldover runs',{exact:true}).waitFor();
  await fold.getByText('Largest absolute main effect to interaction correlation · Before 0.33 · After 0.00',{exact:true}).waitFor();
  await fold.getByRole('button',{name:'Create foldover worksheet',exact:true}).click();
  await ui.getByText('Worksheets (4)',{exact:true}).waitFor();
  const recorded=ui.locator('#pe-body [data-pe-position="0"][data-pe-column="17"]');
  assert.equal(await recorded.textContent(),'34');
  assert.equal(await ui.locator('#pe-body [data-pe-position="24"][data-pe-column="17"]').textContent(),'Missing');

  await command('Create Factorial Design');
  await setup.getByLabel('Number of factors',{exact:true}).selectOption('3');
  await setup.getByLabel('Factor A type',{exact:true}).selectOption('continuous');
  await setup.getByLabel('Experiment name',{exact:true}).fill('Definitive plan');
  await setup.getByLabel('Experiment objective',{exact:true}).selectOption('curvature');
  await setup.getByLabel('Detectable low-to-high effect',{exact:true}).fill('2.75');
  await setup.getByLabel('Maximum planned runs',{exact:true}).fill('40');
  await setup.getByRole('button',{name:'Compare screening designs',exact:true}).click();
  const alternatives=setup.getByRole('table',{name:'Screening design comparison'});
  await alternatives.getByRole('button',{name:'Use Definitive screening',exact:true}).click();
  await setup.getByRole('button',{name:'Calculate power',exact:true}).click();
  await setup.getByRole('table',{name:'Power for the current plan'}).waitFor();
  await setup.getByRole('table',{name:'Power by replicate count'}).waitFor();
  await setup.getByRole('button',{name:'Create design worksheet'}).press('Enter');
  await ui.getByText('Worksheets (5)',{exact:true}).waitFor();
  await command('Analyze Factorial Design');
  assert.equal(await analysis.getByLabel('Factorial model',{exact:true}).inputValue(),'definitive');
  assert.equal(await analysis.getByLabel('Pure quadratic terms',{exact:true}).locator('option:checked').count(),3);
  await close.press('Enter');

  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await ui.getByText('Actions for DOE reference',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>/Project restored[.]|Project operation failed[.]/.test(document.getElementById('wp-status').textContent));
  assert.match(await ui.locator('#wp-status').textContent(),/Project restored[.]/,await ui.locator('#wp-error').textContent());
  if(await close.isVisible())await close.press('Enter');
  await ui.getByText('Worksheets (5)',{exact:true}).waitFor();
  await ui.getByRole('tab',{name:'Screening reference · Foldover',exact:true}).click();
  await recorded.waitFor();
  await page.waitForFunction(()=>document.querySelector('#pe-body [data-pe-position="0"][data-pe-column="17"]')?.textContent==='34');
  await page.waitForFunction(()=>document.querySelector('#pe-body [data-pe-position="24"][data-pe-column="3"]')?.textContent==='2');
  await command('Fold Over Worksheet');
  await fold.getByText('Saved foldover · source worksheet version 2',{exact:true}).waitFor();
  assert.equal(await fold.getByLabel('Factors to reverse',{exact:true}).locator('option:checked').count(),11);
  await close.press('Enter');
  const definitiveTab=ui.getByRole('tab',{name:'Definitive plan',exact:true});
  await definitiveTab.press('Enter');
  await page.waitForFunction(()=>document.querySelector('.pp-worksheet-tab-item [aria-selected=true]')?.textContent==='Definitive plan');
  const doeToolbar=toolbar.getByLabel('DOE',{exact:true});
  await doeToolbar.press('Home');
  await doeToolbar.locator('..').getByRole('button',{name:'Create Factorial Design',exact:true}).press('Enter');
  await setup.getByRole('button',{name:'Load selected worksheet design',exact:true}).click();
  assert.equal(await setup.getByLabel('Design',{exact:true}).inputValue(),'definitive');
  assert.equal(await setup.getByLabel('Experiment objective',{exact:true}).inputValue(),'curvature');
  assert.equal(await setup.getByLabel('Detectable low-to-high effect',{exact:true}).inputValue(),'2.75');
  assert.equal(await setup.getByLabel('Maximum planned runs',{exact:true}).inputValue(),'40');
 }finally{await page.close();}
}

export async function checkDoeResponse(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.setDefaultTimeout(20000);
 try{
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.addInitScript(()=>{
   const user={id:'synthetic-doe-response-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar');
  const result=ui.locator('#pp-result-document'),menu=ui.locator('.pp-shell-menubar');
  const setup=ui.locator('#pp-doe-design'),analysis=ui.locator('#pp-doe-factorial');
  const close=ui.getByRole('button',{name:'Close all windows',exact:true});
  const command=async name=>{
   await menu.getByText('Stat',{exact:true}).press('Home');
   await menu.getByText('DOE',{exact:true}).press('ArrowDown');
   await menu.getByRole('button',{name,exact:true}).press('Enter');
  };
  await command('Create Factorial Design');
  await setup.getByLabel('Centers per block',{exact:true}).fill('0');
  await setup.getByLabel('Block assignment',{exact:true}).selectOption('one');
  await setup.getByRole('checkbox',{name:'Randomize within blocks'}).uncheck();
  await setup.getByRole('button',{name:'Create design worksheet',exact:true}).press('Enter');
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  for(let index=0;index<16;index++){
   const value=index<8?'0':'1',cell=ui.locator('#pe-body [data-pe-position="'+index+'"][data-pe-column="9"]');
   await cell.dblclick();
   await ui.locator('.pp-cell-box').fill(value);
   await ui.locator('.pp-cell-box').press('Enter');
   await page.waitForFunction(({index,value})=>document.querySelector('#pe-body [data-pe-position="'+index+'"][data-pe-column="9"]')?.textContent===value,{index,value});
  }
  async function analyze(mode,confidence){
   await command('Analyze Factorial Design');
   await analysis.getByLabel('Response format',{exact:true}).selectOption(mode);
   await analysis.getByLabel('Highest interaction order',{exact:true}).selectOption('1');
   await analysis.getByLabel('Confidence level (%)',{exact:true}).fill(confidence);
   await analysis.getByRole('button',{name:'Create Factorial Analysis',exact:true}).press('Enter');
  }
  const rows=name=>result.getByRole('table',{name,exact:true}).locator('tbody tr');
  await analyze('binary','90');
  const binary=result.getByText('Factorial Binary Response · Seal strength · 16 fitted rows or groups',{exact:true});
  await binary.waitFor();
  assert.deepEqual(await rows('Response totals').first().getByRole('cell').allTextContents(),['8','16','1']);
  const binaryCoefficients=await rows('Model coefficients').allTextContents();
  await analyze('replicates','92');
  const variability=result.getByText('Factorial Variability Analysis · Seal strength · 8 fitted rows or groups',{exact:true});
  await variability.waitFor().catch(async error=>{
   throw new Error((await result.innerText()).slice(0,1500)+' | '+(await analysis.textContent()).slice(-850)+' ',{cause:error});
  });
  assert.equal(await rows('Measurement groups').count(),8);
  const groups=await rows('Measurement groups').allTextContents();
  const dispersionCoefficients=await rows('Model coefficients').allTextContents();
  await result.getByText('Export chart',{exact:true}).click();
  await result.getByLabel('Export format',{exact:true}).selectOption('csv');
  const [download]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  assert.match(await readFile(await download.path(),'utf8'),/"Measurement groups"/);
  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill('DOE response reference');await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await ui.getByText('Actions for DOE response reference',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>/Project restored[.]|Project operation failed[.]/.test(document.getElementById('wp-status').textContent));
  assert.match(await ui.locator('#wp-status').textContent(),/Project restored[.]/,await ui.locator('#wp-error').textContent());
  if(await close.isVisible())await close.press('Enter');
  async function verifySettings(mode,confidence){
   await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
   const editor=result.getByRole('complementary',{name:'Edit Analyze Factorial Design',exact:true});
   assert.equal(await editor.getByLabel('Response format',{exact:true}).inputValue(),mode);
   assert.equal(await editor.getByLabel('Confidence level (%)',{exact:true}).inputValue(),confidence);
   if(mode==='binary')assert.equal(await editor.getByLabel('Event value',{exact:true}).inputValue(),'1');
   await editor.getByRole('button',{name:'Discard changes',exact:true}).click();
  }
  await variability.waitFor();
  assert.deepEqual(await rows('Measurement groups').allTextContents(),groups);
  assert.deepEqual(await rows('Model coefficients').allTextContents(),dispersionCoefficients);
  await verifySettings('replicates','92');
  await ui.getByRole('tab',{name:/Binary response \(0\/1 or categories\).*Seal strength/}).click();
  await binary.waitFor();
  assert.deepEqual(await rows('Model coefficients').allTextContents(),binaryCoefficients);
  await verifySettings('binary','90');
 }finally{await page.close();}
}

export async function checkDoeScreeningCentersAndSeed(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.setDefaultTimeout(25000);
 try{
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.addInitScript(()=>{
   const user={id:'synthetic-doe-centers-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar'),doe=toolbar.getByLabel('DOE',{exact:true});
  const button=(scope,name)=>scope.getByRole('button',{name,exact:true});
  const field=(scope,name)=>scope.getByLabel(name,{exact:true});
  const close=button(ui,'Close all windows');
  async function command(name){
   await doe.press('Home');
   await button(doe.locator('..'),name).press('Enter');
  }
  const setup=ui.locator('#pp-doe-design');
  await command('Create Factorial Design');
  await field(setup,'Design').selectOption('plackett-burman');
  await field(setup,'Experiment name').fill('PB center runs');
  await field(setup,'Screening center runs per replicate').fill('2');
  await field(setup,'Screening center runs per replicate').press('Tab');
  await setup.getByText(/28 planned runs.*4 center runs/).waitFor();
  await button(setup,'Create design worksheet').press('Enter');
  await ui.getByRole('tab',{name:'PB center runs',exact:true}).waitFor();

  await command('Create Factorial Design');
  await field(setup,'Design').selectOption('full');
  await field(setup,'Experiment name').fill('Seed replay');
  await field(setup,'Randomize within blocks').uncheck();
  await button(setup,'Create design worksheet').press('Enter');
  await ui.getByRole('tab',{name:'Seed replay',exact:true}).waitFor();
  await command('Manage Factorial Experiment');
  const experiment=ui.locator('#pp-doe-experiment'),seed=field(experiment,'New random seed');
  const saved=()=>experiment.getByText('Experiment schedule saved to the worksheet.',{exact:true}).waitFor();
  await button(experiment,'Start experiment').click();
  await saved();
  const rerandomize=button(experiment,'Rerandomize unrun runs');
  await seed.fill('4294967296');
  await rerandomize.click();
  await experiment.getByText('Enter a whole-number seed from 0 to 4294967295.',{exact:true}).waitFor().catch(async error=>{
   throw new Error(JSON.stringify({status:await experiment.locator('[role=status]').allTextContents(),seed:await seed.inputValue()}),{cause:error});
  });
  await seed.fill('99');
  await rerandomize.click();
  await saved();
  assert.equal(await seed.inputValue(),'99');
  await close.press('Enter');
  const order=()=>ui.locator('#pe-body [data-pe-column="2"]').allTextContents();
  const randomized=await order();
  assert.ok(randomized.length>2&&randomized.some((entry,i)=>Number(entry)!==i+1));

  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await button(toolbar,'Open').click();
  await ui.locator('#wp-name').fill('Screening centers and seed');
  await enable();
  await button(toolbar,'Save').click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await button(toolbar,'New').click();
  await enable();
  await ui.getByText('Actions for Screening centers and seed',{exact:true}).click();
  await button(ui.locator('#wp-rows'),'Open').click();
  await page.waitForFunction(()=>/Project restored[.]|Project operation failed[.]/.test(document.getElementById('wp-status').textContent));
  assert.match(await ui.locator('#wp-status').textContent(),/Project restored[.]/,await ui.locator('#wp-error').textContent());
  if(await close.isVisible())await close.press('Enter');
  await page.waitForFunction(()=>document.querySelector('.pp-worksheet-tab-item [aria-selected=true]')?.textContent==='Seed replay');
  await ui.locator('#pe-body [data-pe-column="2"]').first().waitFor();
  assert.deepEqual(await order(),randomized);
  await command('Manage Factorial Experiment');
  await experiment.getByText(/In progress/).waitFor();
  assert.equal(await seed.inputValue(),'99');
  await close.press('Enter');
  await ui.getByRole('tab',{name:'PB center runs',exact:true}).press('Enter');
  await page.waitForFunction(()=>document.querySelector('.pp-worksheet-tab-item [aria-selected=true]')?.textContent==='PB center runs');
  await command('Create Factorial Design');
  await button(setup,'Load selected worksheet design').click();
  assert.equal(await field(setup,'Screening center runs per replicate').inputValue(),'2');
  await setup.getByText(/28 planned runs.*4 center runs/).waitFor();
 }finally{await page.close();}
}
