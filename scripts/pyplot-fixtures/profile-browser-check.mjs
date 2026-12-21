import assert from 'node:assert/strict';

export async function checkStatisticalProfile(browser,address,errors){
 const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
 page.setDefaultTimeout(12000);
 page.setDefaultTimeout(12000);
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(address);
  await page.addStyleTag({url:'/style.css'});
  await page.addStyleTag({url:'/pyplot/wizard.css'});
  await page.evaluate(async()=>{
   const {WorkspaceSession}=await import('/pyplot/core/session.mjs');
   const {bindWorkspace}=await import('/pyplot/core/workspace-binding.mjs');
   const {createManagedDatasetViews}=await import('/pyplot/core/managed-dataset-views.mjs');
   let binding,role='administrator',nextProgressAction=null,profiles=0,failNext=false,holdNext=false,release=null;
   const user={id:'statistical-profile-admin'};
   const revoke=()=>{role='premium';window.dispatchEvent(new Event('focus'));};
   const views=createManagedDatasetViews({document,request:async(operation,args,options)=>{
    if(operation!=='statisticalProfile')return binding.request(operation,args,options);
    profiles++;
    if(failNext){failNext=false;throw new Error('Simulated worker error.');}
    const result=await binding.request(operation,args,{...options,onProgress(completed,total){
     options.onProgress(completed,total);
     const action=nextProgressAction;
     nextProgressAction=null;
     if(action==='cancel')document.getElementById('sp-cancel').click();
     if(action==='revoke')revoke();
    }});
    if(holdNext){holdNext=false;await new Promise(resolve=>{release=resolve;});release=null;}
    return result;
   }});
   const session=new WorkspaceSession({verify:async()=>({data:role}),onState:state=>{
    document.getElementById('pyplot-member').hidden=state!=='ready';views.show(state);
   }});
   binding=bindWorkspace({auth:{getUser:()=>user,onChange:fn=>fn(user)},session,document,window,intervalMs:600000});
   window.profileTest={api:views.api,profiles:()=>profiles,onProgress:action=>{nextProgressAction=action;},
    fail:()=>{failNext=true;},hold:()=>{holdNext=true;},waiting:()=>Boolean(release),release:()=>release()};
  });
  const profile=page.locator('#pp-statistical-profile');
  const control=id=>profile.locator('#sp-'+id);
  const manager=page.locator('#pp-dataset-manager');
  const results=control('results');
  const contains=(id,expected)=>page.waitForFunction(({id,expected})=>
   document.getElementById(id).textContent.includes(expected),{id,expected},{timeout:10000}).catch(async error=>{
    const actual=await page.locator('#'+id).textContent();
    throw new Error('Expected '+id+' to contain '+JSON.stringify(expected)+'; found '+JSON.stringify(actual),{cause:error});
   });
  const status=expected=>contains('sp-state',expected);
  await contains('sp-context','Choose a dataset');
  assert.equal(await control('controls').isHidden(),true);

  const other=await page.evaluate(()=>window.profileTest.api.register({
   name:'Other profiling dataset',source:{kind:'sample'},columns:[{name:'Other',type:'number'}],rows:[[11]]
  },{registrationKey:'profile_browser_other_fixture'}));
  const {id,columns}=await page.evaluate(()=>window.profileTest.api.register({
   name:'Statistical profile browser fixture',source:{kind:'sample'},
   columns:[{name:'Assay',type:'number',unit:'mg/L'},
    {name:'Control',type:'number',unit:'mg/L'},{name:'Category',type:'text'}],
   rows:[[0,1,'Repeated'],[2,3,'Repeated'],[4,5,'<img onerror=x>'],['<0.1',6,'Other'],[null,7,null]]
  },{registrationKey:'profile_browser_smoke_fixture'}));
  const [assay,comparison,categorical]=columns.map(column=>column.id);
  await manager.locator('[data-dataset-id="'+id+'"]').click();
  await contains('sp-context','v1');
  assert.equal(await page.evaluate(()=>window.profileTest.profiles()),0);
  await control('overview').focus();
  await page.keyboard.press('Enter');
  await status('Exact profile complete.');
  assert.match(await results.getByRole('table',{name:'Dataset overview',exact:true}).textContent(),/Cells15/);
  assert.equal(await page.evaluate(()=>document.activeElement.id),'sp-overview');
  await control('overview').click();
  await status('Cached exact profile loaded.');

  await control('search').fill('control');
  assert.equal(await control('first').locator('option').count(),2);
  await control('search').fill('');
  await control('first').selectOption(assay);
  await control('second').selectOption(comparison);
  await control('settings').getByText('Profile settings',{exact:true}).click();
  await control('bins').fill('3');
  await control('run').focus();
  await page.keyboard.press('Enter');
  await status('Exact profile complete.');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'sp-run');
  assert.equal(await results.getByRole('table',{name:'Variable comparison',exact:true}).getByRole('columnheader',{name:'Assay (mg/L)'}).count(),1);
  assert.equal(await results.locator('.pp-sp-histogram[aria-hidden="true"]').count(),2);
  assert.equal(await results.locator('.pp-sp-histogram').first().locator('div').count(),3);
  await results.getByText('View histogram intervals and counts',{exact:true}).first().click();
  assert.equal(await results.getByRole('table',{name:'Histogram intervals',exact:true}).first().isVisible(),true);
  await results.getByText('View box plot statistics',{exact:true}).first().click();
  assert.match(await results.getByRole('table',{name:'Box plot statistics',exact:true}).first().textContent(),/Lower Tukey fence/);
  assert.match(await results.textContent(),/Censored observations were excluded/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth),true);

  await control('bins').fill('81');
  assert.equal(await control('bins').evaluate(input=>input.validity.rangeOverflow),true);
  await control('first').selectOption(categorical);
  await control('second').selectOption('');
  assert.equal(await control('bins').isDisabled(),true);
  await control('run').click();
  await status('Exact profile complete.');
  assert.match(await results.getByRole('table',{name:'Category frequency',exact:true}).textContent(),/Repeated/);
  assert.equal(await results.locator('img').count(),0);
  assert.match(await results.textContent(),/<img onerror=x>/);

  await control('kind').selectOption('pair');
  assert.equal(await control('bins').isDisabled(),true);
  assert.equal(await control('first').inputValue(),'');
  await control('first').selectOption(assay);
  await control('second').selectOption(comparison);
  await control('run').click();
  await status('Exact profile complete.');
  assert.match(await results.getByRole('table',{name:'Relationship statistics',exact:true}).textContent(),/Pearson correlation1/);

  await control('kind').selectOption('duplicates');
  await control('first').selectOption(categorical);
  await control('second').selectOption('');
  await control('run').click();
  await status('Exact profile complete.');
  assert.match(await results.getByRole('table',{name:'Duplicate keys',exact:true}).textContent(),/Repeated key groups1/);

  await page.evaluate(()=>window.profileTest.fail());
  await control('overview').click();
  await status('Profile could not finish. Simulated worker error.');
  assert.equal(await results.textContent(),'');
  await control('overview').click();
  await status('Cached exact profile loaded.');

  await page.evaluate(()=>window.profileTest.hold());
  await control('overview').click();
  await page.waitForFunction(()=>window.profileTest.waiting());
  await manager.locator('[data-dataset-id="'+other.id+'"]').click();
  await status('Profile cancelled while changing datasets.');
  await page.evaluate(()=>window.profileTest.release());
  await contains('sp-context','Other profiling dataset');
  assert.equal(await results.textContent(),'');
  await manager.locator('[data-dataset-id="'+id+'"]').click();
  await contains('sp-context','Statistical profile browser fixture · v1');

  await manager.getByText('Dataset actions',{exact:true}).click();
  await manager.getByRole('button',{name:'Rename dataset',exact:true}).click();
  const rename=page.getByRole('dialog',{name:'Rename dataset',exact:true});
  await rename.getByLabel('Dataset name').fill('Revised profile fixture');
  await rename.getByRole('button',{name:'Save name',exact:true}).click();
  await contains('sp-context','Revised profile fixture · v2');
  assert.equal(await results.textContent(),'');
  await manager.getByText('Version history',{exact:true}).click();
  await manager.getByRole('button',{name:'Version 1',exact:true}).focus();
  await page.keyboard.press('Enter');
  await contains('sp-context','Statistical profile browser fixture · v1 · Historical version');
  await control('overview').click();
  await status('Exact profile complete.');
  assert.match(await results.textContent(),/Cells15/);

  await control('kind').selectOption('column');
  await control('first').selectOption(assay);
  await control('bins').fill('');
  await page.evaluate(()=>window.profileTest.onProgress('cancel'));
  await control('run').focus();
  await page.keyboard.press('Enter');
  await status('Profile cancelled.');
  assert.equal(await results.textContent(),'');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'sp-run');

  await control('bins').fill('4');
  await page.evaluate(()=>window.profileTest.onProgress('revoke'));
  await control('run').click();
  await profile.waitFor({state:'hidden'});
  assert.equal(await results.textContent(),'');
  assert.equal(await control('context').textContent(),'');
  assert.equal(await control('first').locator('option').count(),1);
 }finally{await page.close();}
}
