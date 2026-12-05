const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Worker}=require('node:worker_threads');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const modules=Promise.all([import('../pyplot/core/dataset.mjs'),import('../pyplot/core/data-access.mjs'),import('../pyplot/core/worker-client.mjs')]);
test('row and independent column-oriented store produce identical consumer contracts',async()=>{
 const [{DatasetRegistry},{createDataAccess,createDataAccessFromStore}]=await modules;
 const r=new DatasetRegistry();const d=r.register({name:'Parity',source:{kind:'manual'},columns:[{name:'X',type:'number'},{name:'Y',type:'number'}],rows:[[0,2],[null,3],[4,5],['bad',6],['',7]]});
 const a=createDataAccess(r),meta=a.metadata({datasetId:d.id,version:1});
 const values=d.columns.map((_,j)=>d.rows.map(row=>row.values[j])),ids=d.rows.map(row=>row.id);
 const b=createDataAccessFromStore({open:()=>({metadata:meta,rowId:i=>ids[i],value:(i,j)=>values[j][i]})});
 const req={datasetId:d.id,version:1,columnIds:d.columns.map(c=>c.id).reverse()};
 assert.deepEqual(a.range(req),b.range(req));
 assert.deepEqual(a.projectNumeric({...req,blankPolicy:'exclude',invalidPolicy:'exclude'}),b.projectNumeric({...req,blankPolicy:'exclude',invalidPolicy:'exclude'}));
 assert.throws(()=>b.projectNumeric(req),e=>e.code==='INVALID_ANALYSIS_VALUE');
});
test('actual Node worker thread runs shared browser worker entry and transfers numeric results',async()=>{
 const [,,{DatasetWorkerClient}]=await modules;
 const url=pathToFileURL(path.join(__dirname,'../pyplot/core/worker-entry.mjs')).href;
 const source="import {parentPort} from 'node:worker_threads';import {attachWorker} from "+JSON.stringify(url)+";attachWorker({listen:fn=>parentPort.on('message',fn),send:(reply,transfer)=>{parentPort.postMessage(reply,transfer);if(transfer.length&&transfer.some(b=>b.byteLength!==0))throw Error('Buffer not detached');}});";
 const worker=new Worker(new URL('data:text/javascript,'+encodeURIComponent(source)));
 const adapter={addEventListener(k,fn){worker.on(k,v=>fn(k==='message'?{data:v}:v));},postMessage:m=>worker.postMessage(m),terminate:()=>worker.terminate()};
 const client=new DatasetWorkerClient({workerFactory:()=>adapter,timeoutMs:5000});
 try{
  const d=await client.request('register',{input:{name:'Thread',source:{kind:'manual'},columns:[{name:'X',type:'number'}],rows:[[1],[null],[0]]}});
  const req={datasetId:d.id,version:1,columnIds:[d.columns[0].id]};
  const result=await client.request('projectNumeric',req);
  assert.ok(result.columns[0].values instanceof Float64Array);
  assert.deepEqual([...result.columns[0].values],[1,0]);assert.deepEqual([...result.sourceIndices],[0,2]);
  assert.equal((await client.request('list')).datasets.length,1);
  assert.deepEqual((await client.request('range',req)).columns[0].values,[1,null,0]);
  await assert.rejects(client.request('projectNumeric',{...req,version:99}),e=>e.code==='UNKNOWN_VERSION');
 }finally{client.close();}
});
