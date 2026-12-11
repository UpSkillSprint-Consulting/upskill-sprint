import assert from 'node:assert/strict';

export async function checkWorkspaceWorkerRecovery(browser,address){
 const context=await browser.newContext();
 try{
  const page=await context.newPage();
  await page.goto(address);
  const recovered=await page.evaluate(async()=>{
   const {WorkspaceSession}=await import('/pyplot/core/session.mjs');
   const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');
   const {workspaceSaveProgressPhase,WORKSPACE_SAVE_TOTAL}=await import('/pyplot/core/workspace-save-progress.mjs');
   const verify=async()=>({data:'administrator'});
   const workspace=(session,action,input={},options)=>session.request('workspacePersistence',{action,...input},options);
   const result={};
   for(const [scenario,action] of [['crashSave','localSave'],['crashRestore','localRestore'],['cancelSave','localSave'],['cancelRestore','localRestore']]){
    const verified={id:'workspace-browser-worker-recovery-'+scenario};
    let worker;
    const original=new WorkspaceSession({verify,workerFactory:options=>new DatasetWorkerClient({
     ...options,workerFactory:()=>worker=new Worker('/test-fixtures/workspace-crash.worker.mjs',{type:'module'})
    })});
    const restarted=new WorkspaceSession({verify});
    const register=(name,rows)=>original.request('register',{input:{name,source:{kind:'sample'},columns:[{name:'Reading',type:'number'}],rows}});
    try{
     await original.update(verified);
     const committed=await register('Saved dataset',Array.from({length:100000},(_,index)=>[17+index]));
     await workspace(original,'localEnable',{consent:true});
     const progress=[];
     const saved=await workspace(original,'localSave',{name:'Before interruption',expectedRevision:null,requestId:crypto.randomUUID()},
      {onProgress:(completed,total)=>{if(total===WORKSPACE_SAVE_TOTAL)progress.push(completed);}});
     const phases=[...new Set(progress.map(workspaceSaveProgressPhase))];
     await register('Unsaved dataset',[[23]]);
     const signal=new AbortController();
     let timeout;
     const reading=new Promise((resolve,reject)=>{
      const onMessage=event=>{
       if(event.data!=='workspace-recovery-held')return;
       worker.removeEventListener('message',onMessage);
       resolve();
      };
      worker.addEventListener('message',onMessage);
      timeout=setTimeout(()=>reject(new Error('Workspace payload read did not start')),8000);
     });
     worker.postMessage('workspace-recovery-hold');
     const input=action==='localSave'?{id:saved.workspace.id,name:'Interrupted revision',expectedRevision:saved.revision.id,requestId:crypto.randomUUID()}
      :{id:saved.workspace.id,confirmed:true};
     const operation=workspace(original,action,input,{signal:signal.signal}).then(()=>null,error=>error.code);
     try{await reading;}finally{clearTimeout(timeout);}
     const isCancel=scenario.startsWith('cancel');
     if(isCancel){signal.abort();worker.postMessage('workspace-recovery-release');}
     else worker.postMessage('workspace-recovery-crash');
     const interrupted=await operation;
     await original.update(verified);
     const current=await original.request('list').then(value=>value.datasets.length,error=>error.code);
     await restarted.update(verified);
     await workspace(restarted,'localEnable',{consent:true});
     const history=await workspace(restarted,'localHistory',{id:saved.workspace.id});
     const restored=await workspace(restarted,'localRestore',{id:saved.workspace.id,confirmed:true});
     const range=await restarted.request('range',{datasetId:committed.id,version:1,offset:0,limit:1});
     result[scenario]={interrupted,state:original.state,current,headPreserved:history.length===1&&history[0].id===saved.revision.id,
      count:restored.datasets.length,value:range.columns[0].values[0],phases,complete:progress.at(-1)===WORKSPACE_SAVE_TOTAL};
    }finally{original.dispose();restarted.dispose();}
   }
   return result;
  });
  const completed={headPreserved:true,count:1,value:17,phases:['serializing','validating','writing','committing'],complete:true};
  const crash={...completed,interrupted:'WORKER_LOST',state:'worker-lost',current:'WORKER_LOST'};
  const cancelled={...completed,interrupted:'ABORTED',state:'ready',current:2};
  assert.deepEqual(recovered,{crashSave:crash,crashRestore:crash,cancelSave:cancelled,cancelRestore:cancelled});
 }finally{await context.close();}
}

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
   const open=indexedDB.open(databaseName);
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

  const checkpoint=await page.evaluate(async databaseName=>{
   const {createWorkspaceLocalStorage}=await import('/pyplot/core/workspace-local-storage.mjs');
   const options={ownerId:'isolated-checkpoint',isAuthorized:()=>true,databaseName,limits:{accountBytes:150}};
   const code=work=>work().then(()=>null,error=>error.code);
   const save=(store,entry,replaceTransactionId)=>store.writePendingUpload({entry,replaceTransactionId});
   const base={workspaceId:crypto.randomUUID(),transactionId:crypto.randomUUID(),expectedRevision:null,
    name:'Interrupted workspace publish',blob:new Blob(['a'.repeat(80)])};
   const replacement={...base,transactionId:crypto.randomUUID(),blob:new Blob(['b'.repeat(70)])};
   const legacyId=crypto.randomUUID(),stamp=new Date().toISOString();
   await new Promise((resolve,reject)=>{
    const open=indexedDB.open(databaseName,1);
    open.onerror=()=>reject(open.error);
    open.onupgradeneeded=()=>{
     const db=open.result,workspaces=db.createObjectStore('workspaces',{keyPath:['owner','id']});
     workspaces.createIndex('owner','owner');
     db.createObjectStore('revisions',{keyPath:['owner','workspaceId','id']}).createIndex('workspace',['owner','workspaceId']);
     db.createObjectStore('chunks',{keyPath:['owner','workspaceId','revisionId','index']}).createIndex('revision',['owner','workspaceId','revisionId']);
     const receipts=db.createObjectStore('receipts',{keyPath:['owner','requestId']});
     receipts.createIndex('owner','owner');
     receipts.createIndex('workspace',['owner','workspaceId']);
     workspaces.put({owner:options.ownerId,id:legacyId,name:'Saved in storage version one',createdAt:stamp,updatedAt:stamp,
      revision:crypto.randomUUID(),datasetCount:1,byteLength:10,revisionCount:1,retainedBytes:10});
    };
    open.onsuccess=()=>{open.result.close();resolve();};
   });
   const first=createWorkspaceLocalStorage(options),second=createWorkspaceLocalStorage(options);
   const outsider=createWorkspaceLocalStorage({...options,ownerId:'isolated-checkpoint-other'});
   try{
    await first.enable({consent:true});
    const legacy=(await first.list())[0]?.id===legacyId;
    const invalidId=await code(()=>save(first,{...base,expectedRevision:'broken'}));
    const extraField=await code(()=>save(first,{...base,token:'not allowed'}));
    const smallBlob=await code(()=>save(first,{...base,blob:new Blob(['short'])}));
    const initial=await save(first,base);
    const blockedByBudget=await code(()=>first.save({name:'Separate workspace',requestId:crypto.randomUUID(),payload:'c'.repeat(80)}));
    first.close();
    const beforeConsent=await code(()=>second.readPendingUpload());
    await second.enable({consent:true});
    await outsider.enable({consent:true});
    const recovered=await second.readPendingUpload(),otherAccount=await outsider.readPendingUpload();
    const retained=await save(second,base);
    const differentBytes=await code(()=>save(second,{...base,blob:new Blob(['d'.repeat(80)])}));
    const conflict=await code(()=>save(second,replacement));
    const replaced=await save(second,replacement,base.transactionId);
    const staleClear=await second.clearPendingUpload({transactionId:base.transactionId});
    const preserved=(await second.readPendingUpload())?.transactionId===replacement.transactionId;
    const signal=new AbortController();signal.abort();
    const cancelled=await code(()=>second.clearPendingUpload({transactionId:replacement.transactionId,signal:signal.signal}));
    const cleared=await second.clearPendingUpload({transactionId:replacement.transactionId});
    const empty=await second.readPendingUpload();
    second.withdrawConsent();
    const withdrawn=await code(()=>second.readPendingUpload());
    return {legacy,invalidId,extraField,smallBlob,initial,blockedByBudget,beforeConsent,otherAccount,retained,differentBytes,conflict,replaced,
     staleClear,preserved,cancelled,cleared,empty,withdrawn,recovered:recovered.transactionId===base.transactionId&&
      recovered.workspaceId===base.workspaceId&&recovered.expectedRevision===null&&recovered.name===base.name&&
      await recovered.blob.text()===await base.blob.text()};
   }finally{first.close();second.close();outsider.close();}
  },dbName+'-checkpoint');
  assert.deepEqual(checkpoint,{legacy:true,invalidId:'INVALID_WORKSPACE_REQUEST',extraField:'INVALID_WORKSPACE_REQUEST',
   smallBlob:'WORKSPACE_STORAGE_LIMIT',initial:{status:'saved'},blockedByBudget:'WORKSPACE_STORAGE_QUOTA',
   beforeConsent:'LOCAL_WORKSPACE_CONSENT_REQUIRED',otherAccount:null,retained:{status:'retained'},
   differentBytes:'WORKSPACE_PENDING_CONFLICT',conflict:'WORKSPACE_PENDING_CONFLICT',replaced:{status:'saved'},staleClear:{status:'unchanged'},preserved:true,
   cancelled:'ABORTED',cleared:{status:'cleared'},empty:null,withdrawn:'LOCAL_WORKSPACE_CONSENT_REQUIRED',recovered:true});

  const browserFaults=await page.evaluate(async()=>{
   const {createWorkspaceLocalStorage}=await import('/pyplot/core/workspace-local-storage.mjs');
   const settings={ownerId:'isolated-browser-faults',isAuthorized:()=>true,databaseName:'workspace-faults-'+crypto.randomUUID(),limits:{chunkBytes:32}};
   const store=createWorkspaceLocalStorage(settings);
   const code=work=>work().then(()=>null,error=>error.code);
   const add=IDBObjectStore.prototype.add;
   try{
    await store.enable({consent:true});
    const prior=await store.save({name:'Committed fixture',requestId:crypto.randomUUID(),payload:'before'.repeat(25)});
    const id=prior.workspace.id,expectedRevision=prior.revision.id;
    const failure=async name=>{
     let written=0;
     const requestId=crypto.randomUUID(),payload='replacement'.repeat(10);
     IDBObjectStore.prototype.add=function(...args){
      if(this.name==='chunks'&&++written===2){
       if(name==='quota')throw new DOMException('Synthetic quota failure','QuotaExceededError');
       const pending=add.apply(this,args);this.transaction.abort();return pending;
      }
      return add.apply(this,args);
     };
     try{return await code(()=>store.save({id,expectedRevision,name:'Interrupted fixture',requestId,payload}));}
     finally{IDBObjectStore.prototype.add=add;}
    };
    const injectedQuota=await failure('quota'),transactionAbort=await failure('abort');
    const retained=await store.get({id});
    const previous=(await retained.payload.text())==='before'.repeat(25)&&retained.revision.id===expectedRevision;
    const oneRevision=(await store.history({id})).length===1;
    const versionDb=settings.databaseName+'-future';
    await new Promise((resolve,reject)=>{
     const opened=indexedDB.open(versionDb,3);
     opened.onsuccess=()=>{opened.result.close();resolve();};
     opened.onerror=()=>reject(opened.error);
    });
    const future=createWorkspaceLocalStorage({...settings,databaseName:versionDb});
    const refused=createWorkspaceLocalStorage({...settings,indexedDB:{open(){throw new DOMException('Synthetic access refusal','SecurityError');}}});
    const blockedOpen=createWorkspaceLocalStorage({...settings,indexedDB:{open(){
     const pending={error:new DOMException('Synthetic open failure','AbortError')};
     queueMicrotask(()=>pending.onerror());
     return pending;
    }}});
    try{
     const blocked=await blockedOpen.enable({consent:true}).catch(error=>error);
     return {injectedQuota,transactionAbort,previous,oneRevision,
      future:await code(()=>future.enable({consent:true})),refused:await code(()=>refused.enable({consent:true})),
      blockedOpen:blocked.code,blockedOpenMessage:blocked.message};
    }finally{future.close();refused.close();blockedOpen.close();}
   }finally{IDBObjectStore.prototype.add=add;store.close();}
  });
  assert.deepEqual(browserFaults,{injectedQuota:'WORKSPACE_STORAGE_QUOTA',transactionAbort:'WORKSPACE_STORAGE_INTERRUPTED',
   previous:true,oneRevision:true,future:'WORKSPACE_STORAGE_VERSION',refused:'WORKSPACE_STORAGE_UNAVAILABLE',
   blockedOpen:'WORKSPACE_STORAGE_UNAVAILABLE',
   blockedOpenMessage:'Local browser storage is unavailable. Continue with a session workspace or export a copy.'});

  await page.evaluate(()=>window.workspaceLocalFixture.deny());
  assert.deepEqual(await call(page,'list'),{error:'ACCESS_DENIED'});
 }finally{await context.close();}
}
