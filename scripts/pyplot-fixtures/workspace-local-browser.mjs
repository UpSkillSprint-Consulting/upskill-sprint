import assert from 'node:assert/strict';

export async function checkWorkspaceLocalStorage(browser,address,errors=[]){
 const context=await browser.newContext();
 const page=await context.newPage(),peer=await context.newPage();
 for(const browserPage of [page,peer])browserPage.on('pageerror',error=>errors.push(error.message));
 try{
  await Promise.all([page.goto(address),peer.goto(address)]);
  const dbName=await page.evaluate(()=> 'pyplot-local-fixture-'+crypto.randomUUID());
  const initialize=(browserPage,owner)=>browserPage.evaluate(async({databaseName,owner})=>{
   const {createWorkspaceLocalStorage}=await import('/pyplot/core/workspace-local-storage.mjs');
   let available=true;
   const anchor={opens:0,store:null,deny:()=>{available=false;}};
   anchor.store=createWorkspaceLocalStorage({ownerId:owner,isAuthorized:()=>available,databaseName,
    indexedDB:{open(...args){anchor.opens++;return indexedDB.open(...args);}},
    limits:{chunkBytes:32,revisionBytes:512,accountBytes:1500,workspaceCount:5,revisionCount:3}
   });
   window.workspaceLocalFixture=anchor;
  },{databaseName:dbName,owner});
  const owner='synthetic-admin-a',other='synthetic-admin-b';
  await Promise.all([initialize(page,owner),initialize(peer,owner)]);
  const opens=browserPage=>browserPage.evaluate(()=>window.workspaceLocalFixture.opens);
  assert.equal(await opens(page),0);
  const call=(browserPage,method,args={})=>browserPage.evaluate(({method,args})=>{
   const adapter=window.workspaceLocalFixture.store;
   return adapter[method](args).then(result=>result,error=>({error:error.code??error.name}));
  },{method,args});
  assert.deepEqual(await call(page,'save',{name:'Session-only',requestId:'request_before_consent',payload:'untouched'}),{error:'LOCAL_WORKSPACE_CONSENT_REQUIRED'});
  assert.equal(await opens(page),0);
  assert.deepEqual(await call(page,'enable',{consent:false}),{error:'LOCAL_WORKSPACE_CONSENT_REQUIRED'});
  assert.equal(await opens(page),0);
  assert.deepEqual(await call(page,'enable',{consent:true}),{status:'enabled'});
  assert.deepEqual(await call(peer,'enable',{consent:true}),{status:'enabled'});

  const original='welding: \u0000 \r\n µ 😀 | '.repeat(8);
  const saved=await call(page,'save',{name:'Welding fixture',requestId:'request_welding_save_1',payload:original,datasetCount:2});
  assert.equal(saved.workspace.name,'Welding fixture');
  assert.equal(saved.workspace.datasetCount,2);
  assert.ok(saved.workspace.byteLength>32);
  assert.equal(saved.workspace.revision,saved.revision.id);
  assert.equal(saved.revision.parentRevision,null);
  const retry=await call(page,'save',{name:'Welding fixture',requestId:'request_welding_save_1',payload:original,datasetCount:2});
  assert.deepEqual(retry,{...saved,replayed:true});
  assert.deepEqual(await call(page,'save',{name:'Welding fixture',requestId:'request_welding_save_1',payload:'different',datasetCount:2}),{error:'WORKSPACE_REQUEST_CONFLICT'});
  const id=saved.workspace.id,base=saved.revision.id;
  const resolvePayload=(browserPage,args)=>browserPage.evaluate(async args=>{
   try{
    const result=await window.workspaceLocalFixture.store.get(args);
    return {workspace:result.workspace,revision:result.revision,text:await result.payload.text()};
   }catch(error){return {error:error.code??error.name};}
  },args);
  assert.equal((await resolvePayload(peer,{id})).text,original);

  const [one,two]=await Promise.all([
   call(page,'save',{id,name:'Welding A',expectedRevision:base,requestId:'request_welding_tab_a',payload:'tab A'}),
   call(peer,'save',{id,name:'Welding B',expectedRevision:base,requestId:'request_welding_tab_b',payload:'tab B'})
  ]);
  const winner=[one,two].find(result=>result.workspace),loser=[one,two].find(result=>result.error);
  assert.ok(winner);
  assert.deepEqual(loser,{error:'WORKSPACE_REVISION_CONFLICT'});
  assert.equal(winner.revision.parentRevision,base);
  assert.equal((await resolvePayload(page,{id,revision:base})).text,original);
  assert.equal((await call(page,'history',{id})).length,2);

  await peer.evaluate(()=>window.workspaceLocalFixture.store.close());
  await initialize(peer,other);
  assert.deepEqual(await call(peer,'list'),[]);
  assert.deepEqual(await resolvePayload(peer,{id}),{error:'UNKNOWN_WORKSPACE'});
  assert.deepEqual(await call(peer,'remove',{id,expectedRevision:winner.revision.id,confirmed:true}),{error:'UNKNOWN_WORKSPACE'});

  const cancelled=await page.evaluate(async({id,expectedRevision})=>{
   const signal=new AbortController();
   try{
    await window.workspaceLocalFixture.store.save({id,expectedRevision,name:'Cancelled weld',
     requestId:'request_welding_cancel',payload:'next'.repeat(30),signal:signal.signal,
     onProgress:({phase})=>{if(phase==='writing')signal.abort();}
    });
    return 'committed';
   }catch(error){return error.code??error.name;}
  },{id,expectedRevision:winner.revision.id});
  assert.equal(cancelled,'ABORTED');
  assert.equal((await resolvePayload(page,{id})).revision.id,winner.revision.id);
  assert.equal((await call(page,'history',{id})).length,2);

  const renamed=await call(page,'rename',{id,name:'Welding review',expectedRevision:winner.revision.id,requestId:'request_welding_rename'});
  assert.equal(renamed.workspace.name,'Welding review');
  const doubled=await call(page,'duplicate',{id,name:'Welding copy',expectedRevision:renamed.revision.id,requestId:'request_welding_duplicate'});
  assert.notEqual(doubled.workspace.id,id);
  assert.equal(doubled.revision.parentRevision,null);
  assert.equal((await resolvePayload(page,{id:doubled.workspace.id})).text,(await resolvePayload(page,{id})).text);
  assert.equal((await call(page,'list',{search:'review',sort:'name'})).map(entry=>entry.id).join(),id);

  const corruption=await page.evaluate(({databaseName,owner,id,revision})=>new Promise((resolve,reject)=>{
   const open=indexedDB.open(databaseName,1);
   open.onerror=()=>reject(open.error);
   open.onsuccess=()=>{
    const db=open.result,tx=db.transaction('chunks','readwrite');
    // The winning write is exactly five bytes. Keep its length while changing its digest.
    tx.objectStore('chunks').put({owner,workspaceId:id,revisionId:revision,index:0,data:new Uint8Array(5).fill(255).buffer});
    tx.oncomplete=()=>{db.close();resolve(true);};
    tx.onerror=()=>{db.close();reject(tx.error);};
   };
  }),{databaseName:dbName,owner,id,revision:renamed.revision.id});
  assert.ok(corruption);
  assert.deepEqual(await resolvePayload(page,{id}),{error:'CORRUPT_WORKSPACE'});
  assert.equal((await resolvePayload(page,{id,revision:base})).text,original);

  await page.evaluate(()=>window.workspaceLocalFixture.store.withdrawConsent());
  assert.deepEqual(await call(page,'save',{id,name:'Welding review',expectedRevision:renamed.revision.id,requestId:'request_welding_withdrawn',payload:original}),{error:'LOCAL_WORKSPACE_CONSENT_REQUIRED'});
  assert.deepEqual(await call(page,'remove',{id,expectedRevision:renamed.revision.id,confirmed:false}),{error:'WORKSPACE_DELETE_CONFIRMATION_REQUIRED'});
  assert.deepEqual(await call(page,'remove',{id,expectedRevision:renamed.revision.id,confirmed:true}),{status:'deleted'});
  assert.deepEqual(await resolvePayload(page,{id}),{error:'UNKNOWN_WORKSPACE'});
  assert.deepEqual(await call(page,'enable',{consent:true}),{status:'enabled'});
  assert.deepEqual(await call(page,'save',{name:'Welding fixture',requestId:'request_welding_save_1',payload:original,datasetCount:2}),{error:'STALE_WORKSPACE_REVISION'});
  assert.deepEqual(await call(page,'save',{id,expectedRevision:null,name:'Welding fixture',requestId:'request_welding_forged',payload:original}),
   {error:'UNKNOWN_WORKSPACE'});

  const duplicateHistoryId=doubled.workspace.id;
  let newest=doubled.revision.id;
  for(let index=0;index<3;index++){
   const next=await call(page,'save',{id:duplicateHistoryId,expectedRevision:newest,name:'Welding copy',
    requestId:'request_welding_rollover_'+index,payload:'new revision '+index});
   assert.equal(next.revision.parentRevision,newest);
   newest=next.revision.id;
  }
  assert.equal((await call(page,'history',{id:duplicateHistoryId})).length,3);
  assert.deepEqual(await resolvePayload(page,{id:duplicateHistoryId,revision:doubled.revision.id}),{error:'UNKNOWN_WORKSPACE_REVISION'});
  assert.equal((await resolvePayload(page,{id:duplicateHistoryId})).text,'new revision 2');

  const quota=await page.evaluate(async databaseName=>{
   const {createWorkspaceLocalStorage}=await import('/pyplot/core/workspace-local-storage.mjs');
   const storage=createWorkspaceLocalStorage({ownerId:'isolated-synthetic-quota',isAuthorized:()=>true,databaseName,
    limits:{chunkBytes:32,revisionBytes:200,accountBytes:110}});
   try{
    await storage.enable({consent:true});
    const a=await storage.save({name:'Initial',requestId:'request_quota_first',payload:'a'.repeat(80)});
    let code;
    try{await storage.save({name:'Quota',requestId:'request_quota_second',payload:'b'.repeat(80)});}
    catch(error){code=error.code;}
    const history=await storage.list();
    return {code,stable:history.length===1&&history[0].id===a.workspace.id};
   }finally{storage.close();}
  },dbName);
  assert.deepEqual(quota,{code:'WORKSPACE_STORAGE_QUOTA',stable:true});

  await page.evaluate(()=>window.workspaceLocalFixture.deny());
  assert.deepEqual(await call(page,'list'),{error:'ACCESS_DENIED'});
 }finally{await context.close();}
}
