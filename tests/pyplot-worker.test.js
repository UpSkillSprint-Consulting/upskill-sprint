const {test}=require('node:test');
const assert=require('node:assert/strict');
const {join}=require('node:path');
const {pathToFileURL}=require('node:url');
const {Worker}=require('node:worker_threads');
const modules=Promise.all([import('../pyplot/core/worker-service.mjs'),import('../pyplot/core/worker-client.mjs')]);
const raw={name:'Example',source:{kind:'manual'},columns:[{name:'X',type:'number'},{name:'Y',type:'number'}],rows:[[1,2],[null,3],[4,5]]};
test('worker registry stays internal and preview is bounded',async()=>{
 const [{createWorkerService,handleMessage}]=await modules;
 let n=0;const dispatch=createWorkerService({idFactory:()=>String(++n)});
 const d=dispatch('register',{input:raw});assert.equal(d.rows,undefined);
 assert.equal(dispatch('preview',{id:d.id,version:1,limit:1}).rows.length,1);
 assert.throws(()=>dispatch('preview',{id:d.id,limit:1001}),e=>e.code==='INVALID_PAGE');
 assert.equal(handleMessage(dispatch,{protocol:1,id:2,operation:'nope'}).error.code,'UNKNOWN_OPERATION');
 assert.equal(handleMessage(dispatch,{protocol:2,id:2}).error.code,'INVALID_MESSAGE');
});
test('worker analysis pins version and preserves paired data',async()=>{
 const [{createWorkerService}]=await modules;let n=0;const dispatch=createWorkerService({idFactory:()=>String(++n)});
 const d=dispatch('register',{input:raw});
 const r=dispatch('analysis',{datasetId:d.id,version:1,columnIds:d.columns.map(c=>c.id),missingPolicy:'listwise'});
 assert.deepEqual(r.rows.map(x=>x.values),[[1,2],[4,5]]);
 assert.equal(dispatch('list').usage.cells,6);
});
function fakeWorker(){const listeners={};return {terminated:false,addEventListener:(k,fn)=>listeners[k]=fn,postMessage(m){this.last=m},terminate(){this.terminated=true},emit(k,data){listeners[k]?.(data)}}}
test('worker client matches replies and rejects concurrent commands',async()=>{
 const [, {DatasetWorkerClient}]=await modules;const w=fakeWorker();const c=new DatasetWorkerClient({workerFactory:()=>w});
 const p=c.request('list');await assert.rejects(c.request('list'),e=>e.code==='WORKER_BUSY');
 w.emit('message',{data:{protocol:1,id:999,ok:true,value:'stale'}});
 w.emit('message',{data:{protocol:1,id:w.last.id,ok:true,value:42}});
 assert.equal(await p,42);c.close();assert.equal(w.terminated,true);
});
test('worker shutdown rejects pending tasks and cannot reopen',async()=>{
 const [, {DatasetWorkerClient}]=await modules;const w=fakeWorker();const c=new DatasetWorkerClient({workerFactory:()=>w});
 const p=c.request('register',{input:raw});c.close();
 await assert.rejects(p,e=>e.code==='WORKER_CLOSED');await assert.rejects(c.request('list'),e=>e.code==='WORKER_CLOSED');
});
test('worker errors and timeout fail closed',async()=>{
 const [, {DatasetWorkerClient}]=await modules;
 const w=fakeWorker();const c=new DatasetWorkerClient({workerFactory:()=>w});const p=c.request('list');w.emit('error',{});
 await assert.rejects(p,e=>e.code==='WORKER_FAILURE');
 const t=new DatasetWorkerClient({workerFactory:fakeWorker,timeoutMs:10});await assert.rejects(t.request('list'),e=>e.code==='WORKER_TIMEOUT');
 assert.equal(t.closed,true);
});

test('worker entry independently rejects legacy commands',async()=>{const {attachWorker}=await import('../pyplot/core/worker-entry.mjs');let receive;const replies=[];attachWorker({listen:fn=>receive=fn,send:m=>replies.push(m)});for(const operation of ['preview','analysis','constructor'])receive({protocol:1,id:1,operation,args:{}});assert.ok(replies.every(m=>m.ok===false&&m.error.code==='UNKNOWN_OPERATION'));assert.equal(replies.length,3);receive({protocol:1,id:2,operation:'list'});assert.equal(replies[3].ok,true);});

function statisticalRequest(dataset, method = 'summary') {
 const {id:datasetId,version,schemaVersion:datasetSchemaVersion,columns}=dataset;
 return {schemaVersion:1,method,methodVersion:1,source:{datasetId,version,datasetSchemaVersion,columnId:columns[0].id}};
}

test('statistical computations use the authorized worker transport and recover after cancellation',async t=>{
 const [, {DatasetWorkerClient}]=await modules;
 const [{WorkspaceSession},{createWorkspaceOperationManager},{createWorkspaceApi}]=await Promise.all([
  import('../pyplot/core/session.mjs'),
  import('../pyplot/core/workspace-operation-manager.mjs'),
  import('../pyplot/core/workspace-api.mjs'),
 ]);
 const entry=pathToFileURL(join(__dirname,'../pyplot/core/worker-entry.mjs')).href;
 const bootstrap=`import {parentPort} from 'node:worker_threads';
  import {attachWorker} from ${JSON.stringify(entry)};
  attachWorker({listen:fn=>parentPort.on('message',fn),send:(reply,transfer)=>parentPort.postMessage(reply,transfer)});`;
 const workerFactory=()=>{
  const thread=new Worker(new URL('data:text/javascript,'+encodeURIComponent(bootstrap)));
  return {
   addEventListener(name,listener){
    thread.on(name,name==='message'?data=>listener({data}):listener);
   },
   postMessage:message=>thread.postMessage(message),
   terminate:()=>thread.terminate(),
  };
 };
 const session=new WorkspaceSession({
  verify:async()=>({data:'administrator'}),
  workerFactory:()=>new DatasetWorkerClient({workerFactory}),
 });
 t.after(()=>session.dispose());
 const api=createWorkspaceApi(createWorkspaceOperationManager((...args)=>session.request(...args)));
 await assert.rejects(api.statisticalComputation({}),{code:'ACCESS_DENIED'});
 await session.update({id:'statistical-test'});
 const dataset=await api.register({
  name:'Worker fixture',source:{kind:'sample'},columns:[{name:'Value',type:'number'},{name:'Double',type:'number'}],
  rows:Array.from({length:40_000},(_,i)=>[i,2*i]),
 },{registrationKey:'statistical-worker-fixture'});
 const request=statisticalRequest(dataset,'histogram');
 const progress=[];
 const controller=new AbortController();
 await assert.rejects(api.statisticalComputation(request,{
  signal:controller.signal,
  onProgress(completed,total){progress.push({completed,total});controller.abort();},
 }),{code:'ABORTED'});
 assert.equal(progress.length,1);
 assert.equal(progress[0].total,40_000);
 const small={...request,selection:{start:2,end:8},options:{bins:2}};
 const first=await api.statisticalComputation(small);
 assert.deepEqual(first.result.histogram.bins,[{lower:2,upper:4.5,count:3},{lower:4.5,upper:7,count:3}]);
 assert.equal(first.provenance.seed,null);
 assert.deepEqual(await api.statisticalComputation(small),first);
 const {columnId,...pin}=request.source;
 const paired={...request,method:'paired-alignment',selection:{start:20_000,end:40_000},
  source:{...pin,xColumnId:columnId,yColumnId:dataset.columns[1].id}};
 const alignment=(await api.statisticalComputation(paired)).result.alignment;
 assert.equal(alignment.sourceIndices.length,20_000);
 assert.deepEqual(alignment.sourceIndices.slice(0,2),Uint32Array.of(20_000,20_001));
 assert.deepEqual(alignment.x.slice(-2),Float64Array.of(39_998,39_999));
 assert.deepEqual(alignment.y.slice(-2),Float64Array.of(79_996,79_998));
 await assert.rejects(api.statisticalComputation({...small,seed:12}),{code:'INVALID_STATISTICAL_REQUEST'});
 await assert.rejects(api.statisticalComputation({...small,source:{...small.source,datasetId:'missing'}}),
  {code:'UNKNOWN_DATASET'});
 await session.update(null);
 await assert.rejects(api.statisticalComputation(small),{code:'ACCESS_DENIED'});
});

test('statistical read commands require cancellation support and discard a late reply',async()=>{
 const [, {DatasetWorkerClient}]=await modules;
 const {attachWorker}=await import('../pyplot/core/worker-entry.mjs');
 const replies=[];
 let receive;
 const server=attachWorker({listen:listener=>receive=listener,send:reply=>replies.push(reply)});
 receive({protocol:1,id:1,operation:'statisticalComputation',args:{}});
 assert.equal(replies[0].error.code,'INVALID_MESSAGE');
 server.dispose();

 const transport=fakeWorker();
 const client=new DatasetWorkerClient({workerFactory:()=>transport});
 try{
  const controller=new AbortController();
  const pending=client.request('statisticalComputation',{}, {signal:controller.signal});
  const {id}=transport.last;
  controller.abort();
  assert.deepEqual(transport.last,{protocol:1,id,kind:'cancel'});
  transport.emit('message',{data:{protocol:1,id,ok:true,value:{late:true}}});
  await assert.rejects(pending,{code:'ABORTED'});
 }finally{client.close();}
});

test('statistical execution rejects an over-budget selection before starting profiling',async()=>{
 const [{createStatisticalComputation},{DEFAULT_LIMITS}]=await Promise.all([
  import('../pyplot/core/statistical-computation.mjs'),import('../pyplot/core/dataset.mjs'),
 ]);
 let lookups=0;
 const compute=createStatisticalComputation({get(){lookups++;return {rowCount:DEFAULT_LIMITS.rows+1};}});
 const request=statisticalRequest({id:'large',version:1,schemaVersion:1,columns:[{id:'measurement'}]});
 await assert.rejects(compute(request),{code:'STATISTICAL_RESOURCE_LIMIT'});
 assert.equal(lookups,1);
});
