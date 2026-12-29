import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkDoeOptimizer(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1000},hasTouch:true});
 page.setDefaultTimeout(24000);
 try{
  const original=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const rows=[-1,1].flatMap(x=>[-1,1].flatMap(y=>[-.2,0,.2].map(error=>[x,y,10+2*x+y+error,20+x-2*y+error])));
  const fixture=original.replace("{name:'Shift',type:'text'},{name:'Diameter (mm)',type:'number'},{name:'Passed',type:'boolean'}",
   "{name:'Pressure',type:'number'},{name:'Speed',type:'number'},{name:'Yield',type:'number'},{name:'Cost',type:'number'}")
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(original,fixture);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body:fixture}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-doe-optimizer-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const axeScript=process.env.PYPLOT_AXE_SCRIPT;
  if(axeScript)await page.addScriptTag({path:axeScript});
  async function scan(scope){
   if(!axeScript)return;
   const findings=await scope.evaluate(async node=>{
    const {violations}=await window.axe.run(node,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});
    return violations.map(({id,nodes})=>({id,targets:nodes.map(node=>node.target)}));
   });
   assert.deepEqual(findings,[]);
  }
  const ui=page.locator('#pyplot-member'),menu=ui.locator('.pp-shell-menubar'),
   toolbar=ui.locator('.pp-shell-toolbar'),result=ui.locator('#pp-result-document');
  const button=(scope,name)=>scope.getByRole('button',{name,exact:true});
  const field=(scope,label)=>scope.getByLabel(label,{exact:true});
  const close=button(ui,'Close all windows');
  const command=async name=>{
   await menu.getByText('Stat',{exact:true}).press('Home');
   await menu.getByText('DOE',{exact:true}).press('ArrowDown');
   await button(menu,name).press('Enter');
  };
  await menu.locator('summary').filter({hasText:/^Data$/}).click();
  await ui.getByRole('link',{name:'Datasets',exact:true}).click();
  await ui.locator('#dm-sample').click();
  await ui.getByText('Worksheets (1)',{exact:true}).waitFor();
  await close.press('Enter');
  for(const name of ['Yield','Cost']){
   await command('Analyze Factorial Design');
   const setup=ui.locator('#pp-doe-factorial');
   await field(setup,'Response').selectOption({label:name});
   await field(setup,'Number of factors').selectOption('2');
   await field(setup,'Factor A column').selectOption({label:'Pressure'});
   await field(setup,'Factor B column').selectOption({label:'Speed'});
   for(const letter of ['A','B']){
    await field(setup,'Factor '+letter+' low level').fill('-1');
    await field(setup,'Factor '+letter+' high level').fill('1');
   }
   await button(setup,'Create Factorial Analysis').click();
   await result.getByText('12 of 12 runs analyzed · '+name,{exact:true}).waitFor({timeout:6000}).catch(async error=>{throw new Error((await setup.locator('[role=status]').allTextContents()).join(' ')+' | '+(await result.textContent()).slice(0,450),{cause:error});});
  }
  await command('Response Optimizer');
  const setup=ui.locator('#pp-doe-optimizer');
  const fits=field(setup,'Saved response fits');
  const ids=await fits.locator('option').evaluateAll(options=>options.map(option=>option.value));
  assert.equal(ids.length,2);
  await fits.selectOption(ids);
  await field(setup,'Search seed').fill('167');
  await field(setup,'Confirmation runs').fill('2');
  await scan(setup);
  await button(setup,'Create Response Optimizer').tap();
  const candidates=result.getByRole('table',{name:'Candidate solutions',exact:true}),
   profile=result.getByRole('table',{name:'Sensitivity profile',exact:true});
  await candidates.waitFor().catch(async error=>{
   throw new Error('Response Optimizer did not open: '+(await setup.locator('[role="status"]').allTextContents()).join(' '),{cause:error});
  });
  await profile.waitFor();
  assert.ok(await candidates.locator('tbody tr').count()>1);
  const slider=field(result,'Sensitivity setting');
  await slider.press('Home');
  await button(result,'Use sensitivity settings').click();
  await button(result,'Create confirmation worksheet').click();
  await ui.getByText('Worksheets (2)',{exact:true}).waitFor();
  await ui.getByRole('tab',{name:/DOE confirmation/}).click();
  const cell=ui.locator('#pe-body [data-pe-position="0"][data-pe-column="3"]');
  await cell.dblclick();
  await ui.locator('.pp-cell-box').fill('10.5');
  await ui.locator('.pp-cell-box').press('Enter');
  // The worksheet paints the edited value before the worker commits its next revision.
  await page.waitForFunction(()=>document.querySelector('#pe-pin')?.textContent.includes('DOE confirmation · v2')&&
   document.querySelector('#pe-body [data-pe-position="0"][data-pe-column="3"]')?.textContent==='10.5');
  await button(result,'Find confirmation worksheets').press('Enter');
  await field(result,'Confirmation worksheet').waitFor().catch(async error=>{
   throw new Error('Confirmation picker did not open: '+(await result.getByRole('status').allTextContents()).join(' '),{cause:error});
  });
  // A worksheet switch refreshes Results and replaces the chart and picker DOM.
  await ui.getByRole('tab',{name:'Sample process measurements',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#pe-pin').textContent.includes('Sample process measurements'));
  const confirmation=field(result,'Confirmation worksheet');
  await confirmation.waitFor();
  const latestConfirmation=confirmation.getByRole('option',{name:/DOE confirmation · v2$/});
  await confirmation.selectOption(await latestConfirmation.getAttribute('value'));
  await button(result,'Compare confirmation').press('Enter');
  const comparison=result.getByRole('table',{name:'Independent confirmation',exact:true});
  await comparison.getByText('10.50',{exact:true}).waitFor();
  const savedCandidates=await candidates.textContent(),savedComparison=await comparison.textContent();
  await result.getByText('Export chart',{exact:true}).click();
  for(const [format,filename,content] of [['csv','doe-optimizer.csv',/Independent confirmation/],
   ['optimizer-report-html','response-optimizer-report.html',/Sensitivity profile/]]){
   await field(result,'Export format').selectOption(format);
   const [download]=await Promise.all([page.waitForEvent('download'),button(result,'Download').click()]);
   assert.equal(download.suggestedFilename(),filename);
   assert.match(await readFile(await download.path(),'utf8'),content);
  }
  const enable=async()=>{await ui.locator('#wp-consent-check').check();await ui.locator('#wp-enable').click();};
  await button(toolbar,'Open').click();
  await ui.locator('#wp-name').fill('Optimizer reference');await enable();
  await button(toolbar,'Save').click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await button(toolbar,'New').click();await enable();
  await ui.getByText('Actions for Optimizer reference',{exact:true}).click();
  await button(ui.locator('#wp-rows'),'Open').click();
  await page.waitForFunction(()=>/Project restored[.]|Project operation failed[.]/.test(document.getElementById('wp-status').textContent));
  assert.match(await ui.locator('#wp-status').textContent(),/Project restored[.]/,await ui.locator('#wp-error').textContent());
  if(await close.isVisible())await close.press('Enter');
  assert.equal(await candidates.textContent(),savedCandidates);
  assert.equal(await comparison.textContent(),savedComparison);
  await button(result,'Edit analysis').click();
  const editor=result.getByRole('complementary',{name:'Edit Response Optimizer',exact:true});
  await scan(editor);
  assert.equal(await field(editor,'Search seed').inputValue(),'167');
  assert.equal(await field(editor,'Confirmation runs').inputValue(),'2');
  assert.deepEqual(await field(editor,'Saved response fits').evaluate(node=>[...node.selectedOptions].map(option=>option.value)),ids);
  await button(editor,'Discard changes').press('Enter');
  await page.setViewportSize({width:390,height:844});
  await button(result,'Edit analysis').tap();
  await editor.waitFor();
  await scan(editor);
  await field(editor,'Search seed').scrollIntoViewIfNeeded();
  assert.equal(await field(editor,'Search seed').inputValue(),'167');
  await button(editor,'Discard changes').tap();
  await editor.waitFor({state:'hidden'});
 }finally{await page.close();}
}
