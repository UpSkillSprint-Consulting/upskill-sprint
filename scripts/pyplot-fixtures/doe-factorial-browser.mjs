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
  for(const [index,value] of responses.entries()){
   const cell=ui.locator('#pe-body [data-pe-position="'+index+'"][data-pe-column="9"]');
   await cell.dblclick();
   await ui.locator('#pe-kind').selectOption('number');
   await ui.locator('#pe-value').fill(String(value));
   await ui.locator('#pe-edit [type=submit]').click();
   await page.waitForFunction(({index,value})=>document.querySelector('#pe-body [data-pe-position="'+index+'"][data-pe-column="9"]')?.textContent===String(value),{index,value});
  }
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
 }finally{await page.close();}
}
