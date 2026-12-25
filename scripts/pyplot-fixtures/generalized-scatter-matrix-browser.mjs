import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export async function checkGeneralizedScatterMatrix(browser,origin){
 const page=await browser.newPage({viewport:{width:1440,height:1050}});
 page.setDefaultTimeout(16000);
 const pageErrors=[];
 page.on('pageerror',error=>{pageErrors.push(error.message);console.error(error);});
 try{
  const title='Enhanced Generalized Scatterplot Matrix (GPM)';
  const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
  const columns=['Sex','Weight','Height','Age','Cohort'].map((name,i)=>({name,type:i===0||i===4?'text':'number'}));
  const rows=Array.from({length:24},(_,i)=>[i%2?'B':'A',10+i+(i%4)*.25,45+2*i+(i%5)*.4,16+i%9,i<12?'Day':'Night']);
  const fixture=source.replace("name:'Sample process measurements'","name:'Measurements by sex and cohort'")
   .replace("{name:'Shift',type:'text'},{name:'Diameter (mm)',type:'number'},{name:'Passed',type:'boolean'}",JSON.stringify(columns).slice(1,-1))
   .replace("[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]",JSON.stringify(rows));
  assert.notEqual(fixture,source);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body:fixture}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-gpm-admin'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),
    getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/');
  const member=page.locator('#pyplot-member'),toolbar=member.locator('.pp-shell-toolbar'),menubar=member.locator('.pp-shell-menubar');
  const menu=name=>menubar.locator('summary').filter({hasText:new RegExp('^'+name+'$')});
  const dismiss=member.getByRole('button',{name:'Close all windows',exact:true});
  await menu('Data').press('Enter');
  await menubar.getByRole('link',{name:'Datasets',exact:true}).press('Enter');
  await member.locator('#dm-sample:enabled').press('Enter');
  await member.getByText('Worksheets (1)',{exact:true}).waitFor();
  await dismiss.press('Enter');
  await menu('Graph').press('Enter');
  await menu('Relationship Analysis').press('ArrowRight');
  await menubar.getByRole('button',{name:title,exact:true}).press('Enter');
  const setup=member.locator('#pp-generalized-scatter-matrix'),result=member.locator('#pp-result-document');
  const field=(root,name)=>root.getByLabel(name,{exact:true});
  const button=(root,name)=>root.getByRole('button',{name,exact:true});
  const plot=result.locator('.pp-gpm .js-plotly-plot');
  const editor=result.getByRole('complementary',{name:'Edit '+title,exact:true});
  async function expand(root,name){
   const heading=root.getByText(name,{exact:true});
   if(!await heading.evaluate(el=>el.closest('details').open))await heading.press('Enter');
  }
  const available=setup.getByRole('group',{name:'Available numeric and categorical variables',exact:true});
  for(const column of columns.slice(0,4))await field(available,column.name).check();
  await field(setup,'Group by (optional)').selectOption({label:'Cohort'});
  await expand(setup,'Correlation and regression');
  await field(setup,'Regression grouping').selectOption('group');
  await field(setup,'Regression intervals').selectOption('confidence');
  await field(setup,'Numeric lower triangle').selectOption('fit');
  await expand(setup,'Customize individual cells');
  await button(setup,'Add cell override').click();
  await field(setup,'Cell row variable').selectOption({label:'Height'});
  await field(setup,'Cell column variable').selectOption({label:'Weight'});
  await field(setup,'Cell plot').selectOption('fit');
  await field(setup,'Cell regression intervals').selectOption('both');
  await expand(setup,'Two marginal layers on each side');
  for(const [title,type] of [['Top layer 1','normal'],['Top layer 2','rug'],['Right layer 1','box'],['Right layer 2','ecdf']]){
   await expand(setup,title);await field(setup,title+' plot').selectOption(type);
  }
  await field(setup,'Top layer 1 bin start').fill('8');
  await field(setup,'Top layer 1 bin end').fill('40');
  await field(setup,'Top layer 1 bin width').fill('4');
  await field(setup,'Show regression equation').check();
  await button(setup,'Create '+title).press('Enter');
  try{await plot.locator('.modebar').waitFor();}
  catch(error){
   const setupStatus=await setup.locator('[role=status]').allTextContents();
   const resultText=(await result.innerText()).trim().slice(0,2200);
   throw new Error('GPM did not render. '+JSON.stringify({setupStatus,resultText,pageErrors}),{cause:error});
  }
  assert.deepEqual(await plot.locator('.modebar-btn').evaluateAll(buttons=>buttons.map(button=>button.getAttribute('data-title'))),
   ['Zoom','Pan','Box Select','Lasso Select','Zoom in','Zoom out','Autoscale','Reset axes']);
  assert.ok(await plot.evaluate(el=>el.data.some(trace=>trace.name==='prediction interval')&&el.data.some(trace=>trace.name==='confidence interval')));
  assert.ok(await plot.evaluate(el=>el.data.some(trace=>trace.name.includes('empirical CDF'))&&el.data.some(trace=>trace.name.includes('normal fit'))));
  await plot.evaluate(el=>{
   const trace=el.data.find(trace=>trace.customdata?.some(item=>Array.isArray(item)&&Number.isInteger(item[0])));
   el.emit('plotly_click',{points:[{customdata:trace.customdata[0]}]});
  });
  await result.getByText('Selected worksheet row 1.',{exact:true}).waitFor();
  await button(result,'Go to worksheet row').waitFor();
  await expand(result,'Chart size');
  const sizing=result.locator('.pp-chart-size-options');
  await field(sizing,'Width (px)').fill('770');await field(sizing,'Height (px)').fill('620');
  await field(sizing,'Lock aspect ratio').check();
  await button(sizing,'Apply size').click();
  await page.waitForFunction(()=>document.querySelector('.pp-gpm .js-plotly-plot')?._fullLayout?.width===770);
  const handle=button(result,'Resize chart');
  await handle.press('ArrowRight');
  await page.waitForFunction(()=>document.querySelector('.pp-gpm .js-plotly-plot')?._fullLayout?.width===780);
  await button(result,'Edit analysis').click();await editor.waitFor();
  await expand(setup,'Customize individual cells');
  await field(setup,'Cell regression intervals').selectOption('prediction');
  await button(editor,'Discard changes').click();
  await editor.waitFor({state:'hidden'});
  await button(result,'Edit analysis').click();await editor.waitFor();
  await expand(setup,'Customize individual cells');
  assert.equal(await field(setup,'Cell regression intervals').inputValue(),'both');
  await expand(setup,'Two marginal layers on each side');
  await expand(setup,'Top layer 1');
  assert.equal(await field(setup,'Top layer 1 bin width').inputValue(),'4');
  await field(setup,'Cell color').fill('#aa204a');
  await button(editor,'Apply changes').click();
  await editor.waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.querySelector('.pp-gpm .js-plotly-plot')?.data?.some(trace=>trace.line?.color==='#aa204a'));
  const enable=async()=>{await member.locator('#wp-consent-check').check();await member.locator('#wp-enable').click();};
  await button(toolbar,'Open').click();
  const name='Generalized matrix sample';
  await member.locator('#wp-name').fill(name);await enable();
  await button(toolbar,'Save').click();
  await page.waitForFunction(()=>document.getElementById('wp-dirty').textContent==='Saved locally');
  await button(toolbar,'New').click();await enable();
  await member.getByText('Actions for '+name,{exact:true}).click();
  await button(member.locator('#wp-rows'),'Open').click();
  await page.waitForFunction(()=>document.getElementById('wp-status').textContent.includes('Workspace restored.'));
  if(await dismiss.isVisible())await dismiss.press('Enter');
  await page.waitForFunction(()=>document.querySelector('.pp-gpm .js-plotly-plot')?._fullLayout?.width===780);
  assert.ok(await plot.evaluate(el=>el.data.some(trace=>trace.line?.color==='#aa204a')&&el.data.some(trace=>trace.name==='prediction interval')));
  if(process.env.PYPLOT_GPM_SCREENSHOT)await page.screenshot({path:process.env.PYPLOT_GPM_SCREENSHOT});
 }finally{await page.close();}
}
