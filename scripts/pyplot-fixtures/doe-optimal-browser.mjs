import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkDoeOptimal(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.setDefaultTimeout(24000);
 try{
  const original=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const rows=[[0,0,'completed',10],[2,0,'selected',null],[0,2,'mandatory',11],[1,1,'candidate',null],
   [2,1,'candidate',null],[1,2,'candidate',null],[2,2,'excluded',null]];
  const fixture=original.replace("{name:'Shift',type:'text'},{name:'Diameter (mm)',type:'number'},{name:'Passed',type:'boolean'}",
   "{name:'Pressure',type:'number'},{name:'Speed',type:'number'},{name:'Status',type:'text'},{name:'Yield',type:'number'}")
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(original,fixture);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body:fixture}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-doe-optimal-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const ui=page.locator('#pyplot-member'),menu=ui.locator('.pp-shell-menubar'),toolbar=ui.locator('.pp-shell-toolbar'),
   result=ui.locator('#pp-result-document'),setup=ui.locator('#pp-doe-optimal');
  const close=ui.getByRole('button',{name:'Close all windows',exact:true});
  await menu.locator('summary').filter({hasText:/^Data$/}).click();
  await ui.getByRole('link',{name:'Datasets',exact:true}).click();
  await ui.locator('#dm-sample').click();
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  await close.press('Enter');
  await menu.getByText('Stat',{exact:true}).press('Home');
  await menu.getByText('DOE',{exact:true}).press('ArrowDown');
  await menu.getByRole('button',{name:'Optimal Design',exact:true}).press('Enter');
  const field=(scope,label)=>scope.getByLabel(label,{exact:true});
  await field(setup,'Factor 1 column').selectOption({label:'Pressure'});
  await field(setup,'Factor 2 column').selectOption({label:'Speed'});
  await field(setup,'Worksheet run status column').selectOption({label:'Status'});
  await field(setup,'Measurement columns that mark completed runs').selectOption({label:'Yield'});
  await field(setup,'Final number of runs').fill('4');
  await setup.getByRole('button',{name:'Create Optimal Design',exact:true}).click();
  const audit=result.getByRole('table',{name:'Design audit',exact:true}),schedule=result.getByRole('table',{name:'Selected run schedule',exact:true}),
   chart=result.getByRole('region',{name:'Optimal Design chart',exact:true});
  await audit.waitFor().catch(async error=>{
   throw new Error('Optimal Design did not open: '+(await setup.locator('[role="status"]').allTextContents()).join(' '),{cause:error});
  });
  assert.equal(await schedule.locator('tbody tr').count(),4);
  await chart.getByText('Candidate coverage',{exact:true}).waitFor();
  await result.getByRole('table',{name:'Search evidence'}).getByText('Log determinant of XᵀX',{exact:true}).waitFor();
  const editor=result.getByRole('complementary',{name:'Edit Optimal Design',exact:true});
  const edit=()=>result.getByRole('button',{name:'Edit analysis',exact:true}).click();
  const apply=async()=>{
   await editor.getByRole('button',{name:'Apply changes',exact:true}).click();
   await editor.waitFor({state:'hidden'});
  };
  await edit();await field(editor,'Design task').selectOption('exchange');
  await field(editor,'Final number of runs').fill('3');await apply();
  assert.equal(await schedule.locator('tbody tr').count(),3);
  await edit();await field(editor,'Design task').selectOption('evaluate');
  await field(editor,'Selection criterion').selectOption('distance');
  await field(editor,'Model terms').selectOption('none');
  await apply();
  await result.getByText('Audit of existing runs · 3 runs',{exact:true}).waitFor();
  assert.equal(await result.getByRole('button',{name:'Create run worksheet',exact:true}).count(),0);
  await edit();await field(editor,'Design task').selectOption('augment');
  await field(editor,'Candidate pool').selectOption('grid');
  await field(editor,'Final number of runs').fill('5');
  await field(editor,'Factor 1 grid levels (separate with |)').fill('0 | 1 | 2');
  await field(editor,'Factor 2 grid levels (separate with |)').fill('0 | 1 | 2');
  await field(editor,'Linear constraints (JSON)').fill('[{"weights":[1,1],"max":3}]');
  await field(editor,'Search and run-order seed').fill('167');
  await apply();
  assert.equal(await schedule.locator('tbody tr').count(),5);
  assert.equal(await schedule.getByText('Protected',{exact:true}).count(),3);
  await result.getByRole('table',{name:'Search evidence'}).getByText('Minimum squared distance',{exact:true}).waitFor();
  const originalAudit=await audit.textContent(),originalSchedule=await schedule.textContent();
  await result.getByRole('button',{name:'Create run worksheet',exact:true}).click();
  await ui.getByText('Worksheets (2)',{exact:true}).waitFor();
  await result.getByText('Export chart',{exact:true}).click();
  await result.getByLabel('Export format',{exact:true}).selectOption('csv');
  const [download]=await Promise.all([page.waitForEvent('download'),result.getByRole('button',{name:'Download',exact:true}).click()]);
  assert.equal(download.suggestedFilename(),'doe-optimal.csv');
  assert.match(await readFile(await download.path(),'utf8'),/Candidate decisions/);
  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await toolbar.getByRole('button',{name:'Open',exact:true}).click();
  await ui.locator('#wp-name').fill('Optimal design reference');await enable();
  await toolbar.getByRole('button',{name:'Save',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await toolbar.getByRole('button',{name:'New',exact:true}).click();await enable();
  await ui.getByText('Actions for Optimal design reference',{exact:true}).click();
  await ui.locator('#wp-rows').getByRole('button',{name:'Open',exact:true}).click();
  await page.waitForFunction(()=>/Project restored[.]|Project operation failed[.]/.test(document.getElementById('wp-status').textContent));
  assert.match(await ui.locator('#wp-status').textContent(),/Project restored[.]/,await ui.locator('#wp-error').textContent());
  if(await close.isVisible())await close.press('Enter');
  assert.equal(await audit.textContent(),originalAudit);
  assert.equal(await schedule.textContent(),originalSchedule);
  await edit();
  assert.equal(await field(editor,'Design task').inputValue(),'augment');
  assert.equal(await field(editor,'Candidate pool').inputValue(),'grid');
  assert.equal(await field(editor,'Selection criterion').inputValue(),'distance');
  assert.equal(await field(editor,'Linear constraints (JSON)').inputValue(),'[{"weights":[1,1],"max":3}]');
  assert.equal(await field(editor,'Search and run-order seed').inputValue(),'167');
  await editor.getByRole('button',{name:'Discard changes',exact:true}).click();
  await ui.getByRole('tab',{name:/Augmented design/}).click();
  await page.waitForFunction(()=>document.querySelector('#pe-pin').textContent.includes('Augmented design'));
  await page.waitForFunction(()=>[...document.querySelectorAll('#pe-body [data-pe-column="8"]')]
   .map(cell=>cell.classList.contains('pe-empty-value')?'':cell.textContent.trim()).join('|')==='10||11||');
 }finally{await page.close();}
}
