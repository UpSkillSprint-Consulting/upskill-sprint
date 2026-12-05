const {test}=require('node:test');
const assert=require('node:assert/strict');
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
