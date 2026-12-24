import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

async function openFixture(page,address,seed=false){
 await page.goto(address);
 await page.addStyleTag({url:'/style.css'});
 await page.addStyleTag({url:'/pyplot/wizard.css'});
 const data=await page.evaluate(async seed=>{
  const {WorkspaceSession}=await import('/pyplot/core/session.mjs');
  const {bindWorkspace}=await import('/pyplot/core/workspace-binding.mjs');
  const {createWorkspaceApi}=await import('/pyplot/core/workspace-api.mjs');
  const {createManagedDatasetViews}=await import('/pyplot/core/managed-dataset-views.mjs');
  let binding,onAuth,role='administrator',offline=false,user={id:'workspace-persistence-browser-owner'};
  const calls=[],outcomes=[];
  const views=createManagedDatasetViews({document,request:async(operation,args,options)=>{
   if(operation==='workspacePersistence')calls.push(args.action);
   const result=await binding.request(operation,args,options);
   if(operation==='workspacePersistence')outcomes.push({action:args.action,result});
   return result;
  }});
  let initializing=seed,resolveReady,seeded;
  const authorized=new Promise(resolve=>{resolveReady=resolve;});
  const show=state=>{document.getElementById('pyplot-member').hidden=state!=='ready';views.show(state);};
  const session=new WorkspaceSession({verify:async()=>offline?{error:new Error('Synthetic network failure'),status:503}:{data:role},onState:state=>{
   if(initializing&&state==='ready')resolveReady();
   else show(state);
  }});
  const auth={getUser:()=>user,onChange(fn){onAuth=fn;fn(user);}};
  binding=bindWorkspace({auth,session,document,window,intervalMs:600000});
  if(seed){
   // Seed before the views start loading so each picker sees the final registry.
   await authorized;
   const api=createWorkspaceApi({request:binding.request});
   const columns=[{name:'Temperature',type:'number'},{name:'Inspection note',type:'text'}];
   const first=await api.register({name:'Restored welding fixture',source:{kind:'sample'},columns,rows:[[-0,'before'],[1,'weld']]},
    {registrationKey:'browser_workspace_welding_fixture'});
   const second=await api.register({name:'Secondary material fixture',source:{kind:'sample'},columns,rows:[[5,'second']]},
    {registrationKey:'browser_workspace_secondary_fixture'});
   const original=await api.range({datasetId:first.id,version:1,offset:0,limit:2,columnOffset:0,columnLimit:2});
   await api.explorerEdit({datasetId:first.id,version:1,rowIndex:1,rowId:original.rowIds[1],columnId:first.columns[0].id,value:17});
   await api.manageDatasets({action:'select',pin:{id:first.id,version:1}});
   seeded={first,second,original};
   initializing=false;show(session.state);
  }
  window.workspaceFixture={api:views.api,calls,outcomes,
   suspend(){offline=true;window.dispatchEvent(new Event('focus'));},
   resume(){offline=false;window.dispatchEvent(new Event('focus'));},revoke(){role='premium';window.dispatchEvent(new Event('focus'));},
   switchAccount(){user={id:'workspace-persistence-browser-other'};onAuth(user);},
   signOut(){if(window.dispatchEvent(new Event('upskill:before-signout',{cancelable:true}))){user=null;onAuth(null);}}};
  return seeded;
 },seed);
 await page.locator('#pp-workspace-persistence').waitFor();
 return data;
}
export {openFixture as openWorkspaceFixture};
export async function checkWorkspacePersistence(browser,address,errors){
 const context=await browser.newContext({viewport:{width:390,height:860},acceptDownloads:true});
 const page=await context.newPage();
 page.setDefaultTimeout(20000);
 page.on('pageerror',error=>errors.push(error.message));
 const wp=id=>page.locator('#wp-'+id),vs=id=>page.locator('#vs-'+id);
 const has=(id,value)=>page.waitForFunction(({id,value})=>document.getElementById(id).textContent.includes(value),{id,value});
 const status=value=>page.waitForFunction(message=>
  document.getElementById('wp-status').textContent.includes(message)&&
  document.getElementById('pp-workspace-persistence').getAttribute('aria-busy')==='false',value,{polling:100});
 const focused=id=>page.waitForFunction(target=>document.activeElement.id==='wp-'+target,id);
 const checkSavedTable=async()=>{
  const caption=wp('list-caption');
  await caption.waitFor();
  await wp('list').getByRole('table',{name:'Local workspace copies'}).waitFor();
  for(const width of [1280,320]){
   await page.setViewportSize({width,height:860});
   for(const theme of ['light','dark']){
    await page.evaluate(mode=>document.documentElement.dataset.theme=mode,theme);
    await caption.scrollIntoViewIfNeeded();
    const {visible,contrast}=await caption.evaluate(element=>{
     const rect=element.getBoundingClientRect(),scroller=element.nextElementSibling;
     scroller.scrollLeft=scroller.scrollWidth;
     const after=element.getBoundingClientRect();
     scroller.scrollLeft=0;
     const {color,backgroundColor}=getComputedStyle(element);
     const luminance=value=>value.match(/[\d.]+/g).slice(0,3).map(Number).map(channel=>{
      const linear=channel/255;
      return linear<=0.04045?linear/12.92:((linear+0.055)/1.055)**2.4;
     }).reduce((sum,channel,index)=>sum+channel*[.2126,.7152,.0722][index],0);
     const shade=[luminance(color),luminance(backgroundColor)].sort((a,b)=>b-a);
     return {visible:rect.left>=0&&rect.right<=innerWidth&&rect.top>=0&&rect.bottom<=innerHeight&&
      after.left===rect.left&&after.right===rect.right,contrast:(shade[0]+.05)/(shade[1]+.05)};
    });
    assert.ok(visible,'Saved workspace caption must remain in view when its table scrolls');
    assert.ok(contrast>=4.5,'Saved workspace caption must meet normal-text AA contrast');
   }
  }
  await page.evaluate(()=>document.documentElement.removeAttribute('data-theme'));
  await page.setViewportSize({width:390,height:860});
 };
 const consent=async()=>{
  assert.match(await wp('enable').getAttribute('aria-description'),/Agree to store copies/);
  // Save stays available: before consent it opens the storage notice, and cancelling leaves the session unsaved.
  assert.equal(await wp('save').isEnabled(),true);
  await wp('save').press('Enter');
  assert.equal(await wp('dialog-note').textContent(),await wp('consent-note').textContent());
  await wp('dialog-cancel').press('Enter');
  assert.match(await wp('mode').textContent(),/Session only/);
  await wp('consent-check').press('Space');
  assert.equal(await wp('consent-check').isChecked(),true);
  assert.equal(await wp('enable').getAttribute('aria-description'),null);
  await wp('enable').press('Enter');
  await status('Browser-local saving enabled');
  assert.equal(await wp('save').getAttribute('aria-description'),null);
 };
 const assignment=async(label)=>{
  await vs('search').fill(label);
  await has('vs-count','1–1 of 1');
  await vs('variables').getByRole('option').filter({hasText:label}).waitFor();
  await vs('variables').focus();await page.keyboard.press('Home');await page.keyboard.press('Enter');
  await has('vs-status','variable assigned');
 };
 try{
  const seed=await openFixture(page,address,true);
  assert.match(await wp('mode').textContent(),/Session only/);
  await has('vs-pin','Restored welding fixture');
  await page.waitForFunction(()=>[...document.getElementById('vs-version').options].some(option=>option.value==='2'));
  await vs('dataset').selectOption(seed.first.id);
  await vs('version').selectOption('1');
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
  await page.evaluate(()=>{
   const status=document.getElementById('wp-status');
   const announcements=[];
   const observer=new MutationObserver(()=>announcements.push(status.textContent));
   observer.observe(status,{childList:true,subtree:true,characterData:true});
   window.workspaceFixture.saveAnnouncements=()=>{observer.disconnect();return announcements;};
  });
  await wp('save').press('Enter');await status('Workspace saved locally');
  const announcements=await page.evaluate(()=>window.workspaceFixture.saveAnnouncements());
  assert.deepEqual(announcements.filter(value=>/Preparing workspace|Serializing workspace|Validating workspace|Writing workspace|Committing workspace revision|Workspace saved locally/.test(value)),
   ['Preparing workspace…','Serializing workspace…','Validating workspace…','Writing workspace…','Committing workspace revision…','Workspace saved locally.']);
  await focused('save');
  const saved=await page.evaluate(()=>window.workspaceFixture.outcomes.findLast(item=>item.action==='localSave').result);
  assert.equal(saved.workspace.datasetCount,2);
  await checkSavedTable();
  await wp('refresh').press('Enter');await status('Saved workspaces refreshed.');
  await focused('refresh');
  await wp('save-as').press('Enter');
  await focused('dialog-name');
  await wp('dialog-name').fill('  ');
  await wp('dialog-confirm').press('Enter');
  assert.equal(await wp('dialog-name').evaluate(input=>input.validationMessage),'Enter a workspace name with up to 100 characters.');
  await focused('dialog-name');
  await page.keyboard.press('Escape');
  await focused('save-as');
  await wp('autosave').press('Space');
  assert.equal(await wp('autosave').isChecked(),true);
  await wp('name').fill('Welding workspace revised');
  await status('Autosave committed locally');
  await focused('name');
  const active=await page.evaluate(()=>window.workspaceFixture.outcomes.findLast(item=>item.action==='localSave').result);
  assert.equal(active.revision.parentRevision,saved.revision.id);
  await wp('new').press('Enter');await status('New session-only workspace');
  assert.equal((await page.evaluate(()=>window.workspaceFixture.api.list())).datasets.length,0);
  await openFixture(page,address);
  assert.deepEqual(await page.evaluate(()=>window.workspaceFixture.calls),[]);
  await consent();
  const row=wp('rows').getByRole('row').filter({hasText:'Welding workspace revised'});
  await row.locator('summary').press('Enter');
  await row.getByRole('button',{name:'History'}).press('Enter');
  await status('Choose a saved revision to restore.');
  await focused('history-title');
  assert.equal(await wp('history').getByRole('button',{name:/Open revision/}).count(),2);
  await row.getByRole('button',{name:'Open'}).press('Enter');await status('Workspace restored');
  await focused('title');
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
  await focused('dialog-cancel');
  await wp('name').evaluate(input=>input.focus());
  await focused('dialog-cancel');
  await page.keyboard.press('Escape');
  await focused('export');
  await wp('export').press('Enter');
  const download=page.waitForEvent('download');await wp('dialog-confirm').press('Enter');
  const exported=await download;assert.equal(exported.suggestedFilename(),'pyplot-workspace.ppw');
  await status('Portable workspace export created.');
  await focused('export');
  assert.equal(await wp('import').count(),0);
  assert.equal(await wp('cloud-enable').isVisible(),false);
  const file=Array.from(await readFile(await exported.path()));
  const gate=await page.evaluate(async file=>{
   const {api}=window.workspaceFixture,blob=new Blob([Uint8Array.from(file)]);
   const before=await api.list();
   const rejected=[];
   for(const action of ['inspectPortable','importPortable']){
    rejected.push(await api.workspacePersistence({action,blob,...(action==='importPortable'?{confirmed:true}:{})})
     .then(()=>null,error=>error.code));
   }
   const cloud=await api.workspacePersistence({action:'cloudRestore',blob,confirmed:true})
    .then(()=>null,error=>error.code);
   return {rejected,cloud,unchanged:JSON.stringify(await api.list())===JSON.stringify(before)};
  },file);
  assert.deepEqual(gate,{rejected:['IMPORTS_DISABLED','IMPORTS_DISABLED'],cloud:'CLOUD_PERSISTENCE_DISABLED',unchanged:true});
  const portable=await page.evaluate(async({file,first})=>{
   const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');
   const client=new DatasetWorkerClient({workerFactory:()=>new Worker('/test-fixtures/live-import.worker.mjs',{type:'module'})});
   const options={workspaceOwner:'portable-browser-fixture'};
   const call=(action,args)=>client.request('workspacePersistence',{action,...args},options);
   try{
    const bytes=Uint8Array.from(file),blob=new Blob([bytes]);
    const result=await call('importPortable',{blob,confirmed:true});
    const query={datasetId:first.id,version:1,offset:0,limit:2};
    const pinned=await client.request('range',query);
    bytes[bytes.length-1]^=1;
    const corrupt=await call('importPortable',{blob:new Blob([bytes]),confirmed:true}).then(()=>null,e=>e.code);
    return {count:result.datasets.length,activePin:result.activePin,rowIds:pinned.rowIds,
     negativeZero:Object.is(pinned.columns[0].values[0],-0),provider:result.configuration.provider.rowSelection,corrupt,
     preserved:(await client.request('range',query)).rowIds};
   }finally{client.close();}
  },{file,first:seed.first});
  assert.deepEqual(portable,{count:2,activePin:{datasetId:seed.first.id,version:1},rowIds:seed.original.rowIds,negativeZero:true,
   provider:{mode:'range',offset:1,count:1},corrupt:'CORRUPT_WORKSPACE',preserved:seed.original.rowIds});
  const secondPage=await context.newPage();
  try{
   await openFixture(secondPage,address);
   await secondPage.evaluate(async({id,revision})=>{
    const {api}=window.workspaceFixture;
    await api.workspacePersistence({action:'localEnable',consent:true});
    await api.workspacePersistence({action:'localRename',id,expectedRevision:revision,name:'Renamed in another tab',requestId:crypto.randomUUID()});
   },{id:active.workspace.id,revision:active.workspace.revision});
   await wp('name').fill('Unsaved name in original tab');
   await page.evaluate(()=>window.workspaceFixture.suspend());
   await page.locator('#pp-workspace-persistence').waitFor({state:'hidden'});
   await page.evaluate(()=>window.workspaceFixture.resume());
   await status('Workspace available again after authorization recovery');
   await has('wp-dirty','Unsaved changes');
   assert.equal(await wp('name').inputValue(),'Unsaved name in original tab');
   await wp('new').press('Enter');
   await has('wp-dialog-title','Start a new workspace?');
   await wp('dialog-cancel').press('Enter');
   const dialog=page.waitForEvent('dialog');
   const signOut=page.evaluate(()=>window.dispatchEvent(new Event('upskill:before-signout',{cancelable:true})));
   const confirmation=await dialog;
   assert.match(confirmation.message(),/discard unsaved PyPlot workspace changes/);
   await confirmation.dismiss();
   assert.equal(await signOut,false);
   await wp('save').press('Enter');await status('Save conflict');
   assert.equal(await wp('name').inputValue(),'Unsaved name in original tab');
   await wp('save-as').press('Enter');
   await wp('dialog-name').fill('Separate conflict copy');
   await wp('dialog-confirm').press('Enter');await status('Workspace saved locally');
   const copy=wp('rows').getByRole('row').filter({hasText:'Separate conflict copy'});
   await copy.locator('summary').press('Enter');
   await copy.getByRole('button',{name:'Delete',exact:true}).press('Enter');
   await wp('dialog-confirm').press('Enter');await status('Local workspace deleted');
   await focused('title');
   assert.equal(await wp('rows').getByRole('row').filter({hasText:'Renamed in another tab'}).count(),1);
  }finally{await secondPage.close();}
  await page.evaluate(id=>window.workspaceFixture.api.manageDatasets({action:'delete',pin:{id,version:2},confirmed:true}),seed.first.id);
  await wp('name').fill('Workspace after removing a configured dataset');
  await wp('save').press('Enter');await status('Workspace saved locally');
  const afterDelete=await page.evaluate(()=>window.workspaceFixture.outcomes.findLast(item=>item.action==='localSave').result);
  assert.equal(afterDelete.workspace.datasetCount,1);
  await wp('session-only').press('Enter');
  await focused('dialog-cancel');
  await wp('dialog-confirm').press('Enter');await status('Session only.');
  await focused('title');
  assert.equal(await wp('consent-check').isChecked(),false);
  // After consent is withdrawn, Save asks again and writes nothing.
  const localSaves=()=>page.evaluate(()=>window.workspaceFixture.outcomes.filter(item=>item.action==='localSave').length);
  const savesBefore=await localSaves();
  await wp('save').press('Enter');
  await wp('dialog-cancel').press('Enter');
  assert.equal(await localSaves(),savesBefore);
  await page.evaluate(()=>window.workspaceFixture.switchAccount());
  await has('wp-mode','Session only');
  await consent();
  assert.equal(await wp('rows').locator('tr').count(),0);
  await page.evaluate(()=>window.workspaceFixture.revoke());
  await page.locator('#pp-workspace-persistence').waitFor({state:'hidden'});
  const denied=await page.evaluate(()=>window.workspaceFixture.api.workspacePersistence({action:'localList'}).then(()=>null,error=>error.code));
  assert.equal(denied,'ACCESS_DENIED');
 }catch(error){
  const details=await page.evaluate(()=>({
   focus:document.activeElement?.id||document.activeElement?.tagName,
   ...Object.fromEntries(['vs-status','vs-diagnostics','vs-pin','vs-roles','adp-status','adp-error','wp-status','wp-error'].map(id=>[id,document.getElementById(id)?.textContent?.trim().slice(0,900)]))
  })).catch(()=>({}));
  throw new Error(error.message+' '+JSON.stringify({url:page.url(),...details}),{cause:error});
 }finally{await context.close();}
}
