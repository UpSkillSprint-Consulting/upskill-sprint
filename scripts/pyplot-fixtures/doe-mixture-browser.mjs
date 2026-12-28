import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkDoeMixture(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.setDefaultTimeout(20000);
 try{
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.addInitScript(()=>{
   const user={id:'synthetic-doe-mixture-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),toolbar=ui.locator('.pp-shell-toolbar'),result=ui.locator('#pp-result-document');
  const setup=ui.locator('#pp-doe-mixture-design'),analysis=ui.locator('#pp-doe-mixture');
  const close=ui.getByRole('button',{name:'Close all windows',exact:true});
  const command=async name=>{
   const menu=ui.locator('.pp-shell-menubar');
   await menu.getByText('Stat',{exact:true}).press('Home');
   await menu.getByText('DOE',{exact:true}).press('ArrowDown');
   await menu.getByRole('button',{name,exact:true}).press('Enter');
  };
  await command('Create Mixture Design');
  const design=setup.getByLabel('Design',{exact:true});
  await design.selectOption('simplex-lattice');
  await setup.getByLabel('Design degree',{exact:true}).fill('3');
  await setup.getByText('10 planned runs · 10 distinct blends',{exact:true}).waitFor();
  await design.selectOption('extreme-vertices');
  await setup.getByLabel('Design degree',{exact:true}).fill('2');
  await setup.getByLabel('Component A upper proportion',{exact:true}).fill('.6');
  await setup.getByLabel('Linear constraints (JSON)',{exact:true}).fill('[{"weights":[0,1,0],"max":0.7}]');
  await setup.getByText('11 planned runs · 11 distinct blends',{exact:true}).waitFor();
  await design.selectOption('simplex-centroid');
  await setup.getByLabel('Total mixture amounts (separate with |)',{exact:true}).fill('1 | 2');
  await setup.getByLabel('Worksheet units',{exact:true}).selectOption('amount');
  await setup.getByRole('checkbox',{name:'Randomize within blocks'}).uncheck();
  await setup.getByText('14 planned runs · 7 distinct blends',{exact:true}).waitFor();
  await setup.getByRole('button',{name:'Create mixture worksheet',exact:true}).press('Enter');
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  const response=[10,12,20,23,30,34,17,20,22,24,27,31,23,27];
  await ui.locator('#pe-body [data-pe-position="0"][data-pe-column="10"]').click();
  const paste=ui.locator('#pe-paste');
  await paste.locator('summary').click();
  await paste.locator('textarea').fill(response.join('\n'));
  await paste.getByRole('button',{name:'Apply paste',exact:true}).click();
  await page.waitForFunction(values=>values.every((value,index)=>
   document.querySelector('#pe-body [data-pe-position="'+index+'"][data-pe-column="10"]')?.textContent===String(value)),response);
  await page.waitForFunction(()=>document.querySelector('#pe-pin').textContent.includes('v2'));
  await command('Analyze Mixture Design');
  assert.equal(await analysis.getByLabel('Worksheet units',{exact:true}).inputValue(),'amount');
  await analysis.getByLabel('Confidence level (%)',{exact:true}).fill('92');
  await analysis.getByRole('button',{name:'Create Mixture Analysis',exact:true}).press('Enter');
  const coefficients=result.getByRole('table',{name:'Scheffé coefficients',exact:true});
  const chart=result.getByRole('region',{name:'Mixture Analysis chart',exact:true});
  await coefficients.waitFor().catch(async error=>{
   throw new Error('Mixture calculation did not open: '+(await analysis.getByRole('status').allTextContents()).join(' '),{cause:error});
  });
  await chart.getByText('Ternary contour',{exact:true}).waitFor();
  const original=await coefficients.textContent();
  const editor=result.getByRole('complementary',{name:'Edit Analyze Mixture Design',exact:true});
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  await editor.getByLabel('View',{exact:true}).selectOption('trace');
  await editor.getByLabel('Trace direction',{exact:true}).selectOption('piepel');
  await editor.getByLabel('Held total amount',{exact:true}).selectOption({label:'2'});
  await editor.getByLabel('Reference proportions (separate with |)',{exact:true}).fill('0.4 | 0.3 | 0.3');
  await editor.getByLabel('Prediction proportions (separate with |)',{exact:true}).fill('0.3 | 0.5 | 0.2');
  await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  await chart.getByText('Mixture response trace',{exact:true}).waitFor();
  const prediction=result.getByRole('table',{name:'Prediction from this fit',exact:true});
  const predictionBefore=await prediction.textContent();
  await result.getByText('Export chart',{exact:true}).click();
  await result.getByLabel('Export format',{exact:true}).selectOption('csv');
  const [download]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  assert.equal(download.suggestedFilename(),'doe-mixture.csv');
  assert.match(await readFile(await download.path(),'utf8'),/Response trace/);
  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill('Mixture reference');await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await ui.getByText('Actions for Mixture reference',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>/Project restored[.]|Project operation failed[.]/.test(document.getElementById('wp-status').textContent));
  assert.match(await ui.locator('#wp-status').textContent(),/Project restored[.]/,await ui.locator('#wp-error').textContent());
  if(await close.isVisible())await close.press('Enter');
  await chart.getByText('Mixture response trace',{exact:true}).waitFor();
  assert.equal(await coefficients.textContent(),original);
  assert.equal(await prediction.textContent(),predictionBefore);
  await result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  assert.equal(await editor.getByLabel('Trace direction',{exact:true}).inputValue(),'piepel');
  assert.equal(await editor.getByLabel('Held total amount',{exact:true}).inputValue(),'1');
  assert.equal(await editor.getByLabel('Confidence level (%)',{exact:true}).inputValue(),'92');
  await editor.getByRole('button',{name:'Discard changes',exact:true}).click();
  await command('Create Mixture Design');
  await setup.getByRole('button',{name:'Load selected mixture design',exact:true}).click();
  assert.equal(await design.inputValue(),'simplex-centroid');
  assert.equal(await setup.getByLabel('Total mixture amounts (separate with |)',{exact:true}).inputValue(),'1 | 2');
  assert.equal(await setup.getByLabel('Worksheet units',{exact:true}).inputValue(),'amount');
  await setup.getByText('14 planned runs · 7 distinct blends',{exact:true}).waitFor();
 }finally{await page.close();}
}
