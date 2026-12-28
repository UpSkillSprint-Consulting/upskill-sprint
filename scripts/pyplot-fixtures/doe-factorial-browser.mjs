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
   await menu.getByText('Stat',{exact:true}).press('Enter');
   await menu.getByText('DOE',{exact:true}).press('Enter');
   await menu.getByRole('button',{name,exact:true}).press('Enter');
  };
  await command('Create Factorial Design');
  const setup=ui.locator('#pp-doe-design');
  await setup.getByRole('checkbox',{name:'Randomize within blocks'}).uncheck();
  await setup.getByText('Preview run schedule',{exact:true}).click();
  await setup.getByText('20 planned runs · 16 corners · 4 centers',{exact:true}).waitFor();
  assert.equal(await setup.locator('tbody tr').count(),20);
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
    await ui.locator('#pe-kind').selectOption('number');
    await ui.locator('#pe-value').fill(String(value));
    await ui.locator('#pe-edit [type=submit]').click();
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
  await setup.getByRole('button',{name:'Create design worksheet'}).press('Enter');
  await ui.getByText('Worksheets (3)',{exact:true}).waitFor();
  await command('Analyze Factorial Design');
  assert.equal(await analysis.getByLabel('Factorial model',{exact:true}).inputValue(),'screening');
  assert.equal(await analysis.getByLabel('Number of factors',{exact:true}).inputValue(),'11');
 }finally{await page.close();}
}
