import assert from 'node:assert/strict';

async function openFixture(page,address){
 await page.goto(address);
 await page.addStyleTag({url:'/style.css'});
 await page.addStyleTag({url:'/pyplot/wizard.css'});
 await page.evaluate(async()=>{
  const {WorkspaceSession}=await import('/pyplot/core/session.mjs');
  const {bindWorkspace}=await import('/pyplot/core/workspace-binding.mjs');
  const {createManagedDatasetViews}=await import('/pyplot/core/managed-dataset-views.mjs');
  let binding,onAuth,role='administrator',user={id:'workspace-persistence-browser-owner'};
  const calls=[],outcomes=[];
  const views=createManagedDatasetViews({document,request:async(operation,args,options)=>{
   if(operation==='workspacePersistence')calls.push(args.action);
   const result=await binding.request(operation,args,options);
   if(operation==='workspacePersistence')outcomes.push({action:args.action,result});
   return result;
  }});
  const session=new WorkspaceSession({verify:async()=>({data:role}),onState:state=>{
   document.getElementById('pyplot-member').hidden=state!=='ready';views.show(state);
  }});
  const auth={getUser:()=>user,onChange(fn){onAuth=fn;fn(user);}};
  binding=bindWorkspace({auth,session,document,window,intervalMs:600000});
  window.workspaceFixture={api:views.api,calls,outcomes,revoke(){role='premium';window.dispatchEvent(new Event('focus'));},
   switchAccount(){user={id:'workspace-persistence-browser-other'};onAuth(user);}};
 });
 await page.locator('#pp-workspace-persistence').waitFor();
}
export async function checkWorkspacePersistence(browser,address,errors){
 const context=await browser.newContext({viewport:{width:390,height:860},acceptDownloads:true});
 const page=await context.newPage();
 page.setDefaultTimeout(20000);
 page.on('pageerror',error=>errors.push(error.message));
 const wp=id=>page.locator('#wp-'+id),vs=id=>page.locator('#vs-'+id);
 const has=(id,value)=>page.waitForFunction(({id,value})=>document.getElementById(id).textContent.includes(value),{id,value});
 const status=value=>has('wp-status',value);
 const consent=async()=>{
  await wp('consent-check').check();
  await wp('enable').press('Enter');
  await status('Browser-local saving enabled');
 };
 const assignment=async(label)=>{
  await vs('search').fill(label);
  await has('vs-count','1–1 of 1');
  await vs('variables').getByRole('option').filter({hasText:label}).waitFor();
  await vs('variables').focus();await page.keyboard.press('Home');await page.keyboard.press('Enter');
  await has('vs-status','variable assigned');
 };
 try{
  await openFixture(page,address);
  assert.match(await wp('mode').textContent(),/Session only/);
  assert.deepEqual(await page.evaluate(()=>window.workspaceFixture.calls),[]);
  const seed=await page.evaluate(async()=>{
   const api=window.workspaceFixture.api;
   const columns=[{name:'Temperature',type:'number'},{name:'Inspection note',type:'text'}];
   const first=await api.register({name:'Restored welding fixture',source:{kind:'sample'},columns,rows:[[-0,'before'],[1,'weld']]},
    {registrationKey:'browser_workspace_welding_fixture'});
   const second=await api.register({name:'Secondary material fixture',source:{kind:'sample'},columns,rows:[[5,'second']]},
    {registrationKey:'browser_workspace_secondary_fixture'});
   const original=await api.range({datasetId:first.id,version:1,offset:0,limit:2,columnOffset:0,columnLimit:2});
   await api.explorerEdit({datasetId:first.id,version:1,rowIndex:1,rowId:original.rowIds[1],columnId:first.columns[0].id,value:17});
   await api.manageDatasets({action:'select',pin:{id:first.id,version:1}});
   return {first,second,original};
  });
  await has('vs-pin','Restored welding fixture · v1');
  assert.deepEqual(await page.evaluate(()=>window.workspaceFixture.calls),[]);
  await vs('analysis').selectOption('histogram');
  await has('vs-status','Variables loaded');
  await has('vs-roles','Measurement');
  await assignment('Temperature');
  await vs('validate').press('Enter');await has('vs-status','Selection reviewed');
  await vs('confirm').press('Enter');await has('vs-status','Selection confirmed');
  const adp=id=>page.locator('#adp-'+id);
  await adp('scope').selectOption('range');
  await adp('first').fill('2');await adp('count').fill('1');
  await adp('plan').press('Enter');await has('adp-status','Preparation plan ready');
  await adp('prepare').press('Enter');await has('adp-status','Exact preparation complete');
  await page.locator('#pe-column').selectOption(seed.first.columns[0].id);
  await page.locator('#pe-search').fill('weld');
  await page.locator('#pe-sort').selectOption('desc');
  await page.locator('#pe-query button[type=submit]').press('Enter');
  await has('pe-status','of 1 matching');
  await wp('name').fill('Welding workspace');
  await consent();
  await wp('save').press('Enter');await status('Workspace saved locally');
  const saved=await page.evaluate(()=>window.workspaceFixture.outcomes.findLast(item=>item.action==='localSave').result);
  assert.equal(saved.workspace.datasetCount,2);
  await wp('autosave').check();
  await wp('name').fill('Welding workspace revised');
  await status('Autosave committed locally');
  const active=await page.evaluate(()=>window.workspaceFixture.outcomes.findLast(item=>item.action==='localSave').result);
  assert.equal(active.revision.parentRevision,saved.revision.id);
  await wp('new').press('Enter');await status('New session-only workspace');
  assert.equal((await page.evaluate(()=>window.workspaceFixture.api.list())).datasets.length,0);
  await openFixture(page,address);
  assert.deepEqual(await page.evaluate(()=>window.workspaceFixture.calls),[]);
  await consent();
  const row=wp('rows').getByRole('row').filter({hasText:'Welding workspace revised'});
  await row.locator('summary').press('Enter');
  await row.getByRole('button',{name:'Open'}).press('Enter');await status('Workspace restored');
  const loaded=await page.evaluate(async({first,original})=>{
   const api=window.workspaceFixture.api,ds=await api.manageDatasets({action:'list'});
   const pinned=await api.range({datasetId:first.id,version:1,offset:0,limit:2,columnOffset:0,columnLimit:2});
   const edited=await api.range({datasetId:first.id,version:2,offset:0,limit:2,columnOffset:0,columnLimit:2});
   return {count:ds.datasets.length,active:ds.active,pinnedIds:pinned.rowIds,firstValueIsNegativeZero:Object.is(pinned.columns[0].values[0],-0),
    originalValue:pinned.columns[0].values[1],editedValue:edited.columns[0].values[1]};
  },seed);
  assert.equal(loaded.count,2);assert.deepEqual(loaded.pinnedIds,seed.original.rowIds);
  assert.equal(loaded.firstValueIsNegativeZero,true);assert.equal(loaded.originalValue,1);assert.equal(loaded.editedValue,17);
  assert.equal(loaded.active.version,1);
  await has('pe-status','of 1 matching');
  assert.equal(await page.locator('#pe-search').inputValue(),'weld');
  assert.equal(await page.locator('#pe-sort').inputValue(),'desc');
  assert.equal(await adp('scope').inputValue(),'range');
  assert.equal(await adp('first').inputValue(),'2');
  assert.equal(await adp('count').inputValue(),'1');
  await adp('plan').press('Enter');await has('adp-status','Preparation plan ready');
  await adp('prepare').press('Enter');await has('adp-status','Exact preparation complete');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth),true);
  await wp('export').press('Enter');
  const download=page.waitForEvent('download');await wp('dialog-confirm').press('Enter');
  const exported=await download;assert.equal(exported.suggestedFilename(),'pyplot-workspace.ppw');
  const gate=await page.evaluate(()=>window.workspaceFixture.api.workspacePersistence({action:'inspectPortable',blob:new Blob(['wrong'])})
   .then(()=>null,error=>error.code));
  assert.equal(gate,'IMPORTS_DISABLED');
  const secondPage=await context.newPage();
  try{
   await openFixture(secondPage,address);
   await secondPage.evaluate(async({id,revision})=>{
    const {api}=window.workspaceFixture;
    await api.workspacePersistence({action:'localEnable',consent:true});
    await api.workspacePersistence({action:'localRename',id,expectedRevision:revision,name:'Renamed in another tab',requestId:crypto.randomUUID()});
   },{id:active.workspace.id,revision:active.workspace.revision});
   await wp('name').fill('Unsaved name in original tab');
   await wp('save').press('Enter');await status('Save conflict');
   assert.equal(await wp('name').inputValue(),'Unsaved name in original tab');
   await wp('save-as').press('Enter');
   await wp('dialog-name').fill('Separate conflict copy');
   await wp('dialog-confirm').press('Enter');await status('Workspace saved locally');
   const copy=wp('rows').getByRole('row').filter({hasText:'Separate conflict copy'});
   await copy.locator('summary').press('Enter');
   await copy.getByRole('button',{name:'Delete',exact:true}).press('Enter');
   await wp('dialog-confirm').press('Enter');await status('Local workspace deleted');
   assert.equal(await wp('rows').getByRole('row').filter({hasText:'Renamed in another tab'}).count(),1);
  }finally{await secondPage.close();}
  await page.evaluate(()=>window.workspaceFixture.switchAccount());
  await has('wp-mode','Session only');
  await consent();
  assert.equal(await wp('rows').locator('tr').count(),0);
  await page.evaluate(()=>window.workspaceFixture.revoke());
  await page.locator('#pp-workspace-persistence').waitFor({state:'hidden'});
  const denied=await page.evaluate(()=>window.workspaceFixture.api.workspacePersistence({action:'localList'}).then(()=>null,error=>error.code));
  assert.equal(denied,'ACCESS_DENIED');
 }catch(error){
  const details=await page.evaluate(()=>Object.fromEntries(['vs-status','vs-diagnostics','vs-pin','vs-roles','adp-status','adp-error','wp-status','wp-error'].map(id=>[id,document.getElementById(id)?.textContent?.trim().slice(0,900)])));
  throw new Error(error.message+' '+JSON.stringify(details),{cause:error});
 }finally{await context.close();}
}
