const {test}=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {pathToFileURL}=require('node:url');
const {Worker}=require('node:worker_threads');
const worker=import('../pyplot/core/worker-service.mjs');
const ws=(dispatch,action,args,signal,onProgress)=>dispatch('workspacePersistence',{action,...args},signal,onProgress);
const register=(dispatch,name,rows)=>dispatch('register',{input:{name,source:{kind:'sample'},columns:[{name:'Reading',type:'number'}],rows}});
const bytes=async blob=>Buffer.from(await blob.arrayBuffer());

async function fixture({cloudPersistenceEnabled=true}={}){
 const {createWorkerService}=await worker;
 let user='account-a',consent=false,opens=0;
 const stored=new Map(),writes=[];
 const dispatch=createWorkerService({cloudPersistenceEnabled,persistenceOwner:()=>user,
  localStorageFactory({ownerId,isAuthorized}){
   opens++;
   const check=()=>{assert.equal(ownerId,user);assert.equal(isAuthorized(),true);};
   return {
    close(){consent=false;},
    enable(args){check();assert.equal(args.consent,true);consent=true;return {status:'enabled'};},
    estimate(){check();return {consent};},
    get({id,revision}){
     check();const result=stored.get(id);assert.ok(result);
     if(revision!==undefined)assert.equal(revision,result.revision.id);
     return result;
    },
    save(args){
     check();assert.equal(consent,true);writes.push(args);
     const id='copied-workspace-'+writes.length,revision={id:'copied-revision-'+writes.length};
     const workspace={id,name:args.name,revision:revision.id,storageMode:'local'};
     stored.set(id,{workspace,revision,payload:args.payload});
     return {workspace,revision,replayed:false};
    }
   };
  }});
 const source=createWorkerService();
 const dataset=register(source,'Candidate observations',[[-0],[Number.MAX_VALUE],[7]]);
 const pin={datasetId:dataset.id,version:1};
 const selector={schemaVersion:1,analysisSchemaVersion:1,analysisId:'histogram',datasetPin:pin,
  roles:{measurement:[dataset.columns[0].id]}};
 const provider={providerSchemaVersion:1,selection:selector};
 const explorer={datasetPin:pin,columnId:dataset.columns[0].id,query:{sort:{columnId:dataset.columns[0].id,direction:'desc'}}};
 const captured=await ws(source,'capture',{confirmed:true,configuration:{selector,provider,explorer}});
 stored.set('existing-workspace',{workspace:{id:'existing-workspace'},revision:{id:'existing-revision'},payload:captured.blob});
 return {dispatch,source,captured,pin,writes,stored,opens:()=>opens,setOwner:value=>{user=value;}};
}

test('the authorized worker cloud bridge is default-off and leaves ordinary archive export available',async()=>{
 const {dispatch,captured,opens}=await fixture({cloudPersistenceEnabled:false});
 const dataset=register(dispatch,'Session dataset',[[13]]);
 const choices=[['localRead',{id:'existing-workspace'}],['localCopy',{name:'Cloud copy',requestId:'copy-1',blob:captured.blob}],
  ['cloudRestore',{blob:captured.blob}],['cloudPendingRead',{}],['cloudPendingWrite',{}],['cloudPendingClear',{}]];
 for(const [action,args] of choices)
  await assert.rejects(ws(dispatch,action,{...args,confirmed:true}),{code:'CLOUD_PERSISTENCE_DISABLED'});
 assert.equal(opens(),0);
 assert.equal(dispatch('list').activeId,dataset.id);
 assert.equal((await ws(dispatch,'capture',{confirmed:true})).datasetCount,1);
});

test('the tracked Worker bootstrap leaves cloud transitions disabled with its cloud capability requested',async()=>{
 const url=pathToFileURL(require.resolve('../pyplot/core/dataset.worker.mjs'));
 url.searchParams.set('cloudWorkspaces','1');
 const setup=`import {parentPort,workerData} from 'node:worker_threads';
 globalThis.self={addEventListener(type,listener){parentPort.on(type,data=>listener({data}));},
  postMessage(value){parentPort.postMessage(value);}};
 await import(workerData);
 parentPort.postMessage('ready');`;
 const thread=new Worker(new URL('data:text/javascript,'+encodeURIComponent(setup)),{workerData:url.href});
 try{
  assert.deepEqual(await once(thread,'message'),['ready']);
  const response=once(thread,'message');
  thread.postMessage({protocol:1,id:1,operation:'workspacePersistence',cancellable:true,workspaceOwner:'account-a',
   args:{action:'cloudRestore',blob:new Blob(),confirmed:true}});
  const [result]=await response;
  assert.equal(result.ok,false);
  assert.equal(result.error.code,'CLOUD_PERSISTENCE_DISABLED');
 }finally{await thread.terminate();}
});

test('cloud restore and cross-storage copies require owner scope and explicit confirmation',async()=>{
 const {dispatch,captured,opens,setOwner}=await fixture();
 const choices=[['localRead',{id:'existing-workspace'}],['localCopy',{name:'Cloud copy',requestId:'copy-1',blob:captured.blob}],
  ['cloudRestore',{blob:captured.blob}],['cloudPendingRead',{}],['cloudPendingWrite',{}],['cloudPendingClear',{}]];
 for(const [action,args] of choices)
  await assert.rejects(ws(dispatch,action,args),{code:'WORKSPACE_CONFIRMATION_REQUIRED'});
 setOwner(null);
 for(const [action,args] of choices)
  await assert.rejects(ws(dispatch,action,{...args,confirmed:true}),{code:'ACCESS_DENIED'});
 assert.equal(opens(),0);
});

test('cloud pending publication cannot access IndexedDB without active local storage consent',async()=>{
 const {createWorkerService}=await worker;
 const dispatch=createWorkerService({cloudPersistenceEnabled:true,persistenceOwner:()=> 'account-a'});
 for(const action of ['cloudPendingRead','cloudPendingWrite','cloudPendingClear'])
  await assert.rejects(ws(dispatch,action,{confirmed:true}),{code:'LOCAL_WORKSPACE_CONSENT_REQUIRED'});
 await assert.rejects(ws(dispatch,'cloudPendingRead',{confirmed:true,token:'unexpected'}),{code:'INVALID_WORKSPACE_REQUEST'});
});

test('cross-storage copies preserve complete archive bytes and cloud restore uses the existing replacement generation',async()=>{
 const {dispatch,source,captured,pin,writes,stored}=await fixture();
 const active=register(dispatch,'Live observations',[[19]]);
 const local=await ws(dispatch,'localRead',{id:'existing-workspace',revision:'existing-revision',confirmed:true});
 assert.equal(local.workspace.id,'existing-workspace');
 assert.equal(local.revision.id,'existing-revision');
 assert.deepEqual(await bytes(local.blob),await bytes(captured.blob));
 const copy={name:'Cloud copy',requestId:'copy-request-token',blob:captured.blob,confirmed:true};
 await assert.rejects(ws(dispatch,'localCopy',copy),{code:'LOCAL_WORKSPACE_CONSENT_REQUIRED'});
 await ws(dispatch,'localEnable',{consent:true});
 const copied=await ws(dispatch,'localCopy',copy);
 assert.equal(writes.length,1);
 assert.equal(writes[0].expectedRevision,null);
 assert.equal(writes[0].id,undefined);
 assert.equal(writes[0].datasetCount,1);
 assert.deepEqual(await bytes(stored.get(copied.workspace.id).payload),await bytes(captured.blob));
 assert.ok(stored.has('existing-workspace'));
 assert.equal(dispatch('list').activeId,active.id);
 const restoreId=crypto.randomUUID();
 const restored=await ws(dispatch,'cloudRestore',{blob:local.blob,restoreId,confirmed:true});
 assert.equal(restored.action,'cloudRestore');
 assert.equal(restored.restoreId,restoreId);
 assert.equal(restored.generation,1);
 assert.deepEqual(restored.activePin,pin);
 assert.deepEqual(restored.configuration,captured.configuration);
 assert.deepEqual(dispatch('range',{...pin,offset:0,limit:3}),source('range',{...pin,offset:0,limit:3}));
 assert.deepEqual((await ws(dispatch,'recoveryState',{})).replacement,restored);
 assert.equal(writes.length,1);
 await assert.rejects(ws(dispatch,'importPortable',{blob:local.blob,confirmed:true}),{code:'IMPORTS_DISABLED'});
});

test('failed cloud validation and interrupted local copy preserve active and stored state',async()=>{
 const {dispatch,source,captured,writes,stored,setOwner}=await fixture();
 const active=register(dispatch,'Keep active',[[27]]);
 const configOnly=await ws(source,'capture',{mode:'configuration',confirmed:true});
 await ws(dispatch,'localEnable',{consent:true});
 const copy={name:'Cloud copy',requestId:'copy-request-token',confirmed:true};
 for(const action of ['cloudRestore','localCopy']){
  const args=action==='localCopy'?copy:{confirmed:true};
  await assert.rejects(ws(dispatch,action,{...args,blob:configOnly.blob}),{code:'INVALID_WORKSPACE_PAYLOAD'});
  await assert.rejects(ws(dispatch,action,{...args,blob:captured.blob.slice(0,10)}),{code:'INVALID_WORKSPACE_FILE'});
  const cancelled=new AbortController();
  await assert.rejects(ws(dispatch,action,{...args,blob:captured.blob},cancelled.signal,()=>cancelled.abort()),{code:'ABORTED'});
  await assert.rejects(ws(dispatch,action,{...args,blob:captured.blob},undefined,()=>setOwner(null)),{code:'ACCESS_DENIED'});
  setOwner('account-a');
 }
 assert.equal(dispatch('list').activeId,active.id);
 assert.equal((await ws(dispatch,'recoveryState',{})).replacement,null);
 assert.equal(writes.length,0);
 assert.equal(stored.size,1);
});
