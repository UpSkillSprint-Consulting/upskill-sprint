const {test}=require('node:test');
const assert=require('node:assert/strict');
const input=(n=1)=>({name:'Cancellation fixture',source:{kind:'manual'},columns:[{name:'X',type:'number'}],rows:Array.from({length:n},(_,i)=>[i])});
const mods=Promise.all([import('../pyplot/core/worker-client.mjs'),import('../pyplot/core/worker-entry.mjs'),import('../pyplot/core/dataset.mjs')]);
async function fixture(){
 const [{DatasetWorkerClient},{attachWorker}]=await mods;let receive;const listeners={};
 const worker={addEventListener(k,f){listeners[k]=f},postMessage(m){setTimeout(()=>receive(structuredClone(m)),0)},terminate(){this.terminated=true}};
 attachWorker({listen:f=>receive=f,send:r=>setTimeout(()=>listeners.message({data:r}),0)});
 return {client:new DatasetWorkerClient({workerFactory:()=>worker}),worker};
}
test('pre-aborted registration never dispatches and preserves existing datasets',async()=>{
 const {client,worker}=await fixture();try{
  const d=await client.request('register',{input:input()});
  const c=new AbortController();c.abort();
  await assert.rejects(client.request('register',{input:input()},{signal:c.signal}),e=>e.code==='ABORTED');
  assert.equal((await client.request('list')).datasets[0].id,d.id);assert.equal(worker.terminated,undefined);
 }finally{client.close();}
});
test('cancellation during cooperative registration leaves prior dataset and key reusable',async()=>{
 const {client,worker}=await fixture();try{
  const existing=await client.request('register',{input:input()});
  const c=new AbortController(),args={input:input(40000),registrationKey:'cancel_retry_000001'};
  const p=client.request('register',args,{signal:c.signal});setTimeout(()=>c.abort(),5);
  await assert.rejects(p,e=>e.code==='ABORTED');
  const list=await client.request('list');assert.deepEqual(list.datasets.map(x=>x.id),[existing.id]);assert.equal(list.activeId,existing.id);
  const saved=await client.request('register',args,{signal:new AbortController().signal});
  assert.equal((await client.request('register',args)).id,saved.id);assert.equal(worker.terminated,undefined);
 }finally{client.close();}
});
test('late cancellation does not undo a committed registration',async()=>{
 const {client}=await fixture();try{
  const c=new AbortController();const d=await client.request('register',{input:input()},{signal:c.signal});c.abort();
  assert.equal((await client.request('list')).datasets[0].id,d.id);
 }finally{client.close();}
});
test('cooperative registry validation agrees with synchronous registration and is atomic on abort',async()=>{
 const [,,{DatasetRegistry}]=await mods;
 const r=new DatasetRegistry(),existing=r.register(input());
 const c=new AbortController();const p=r.registerCooperatively(input(50000),{signal:c.signal});setTimeout(()=>c.abort(),5);
 await assert.rejects(p,e=>e.code==='ABORTED');assert.equal(r.list().length,1);assert.equal(r.activeId,existing.id);
 const invalid=input(2);invalid.rows[1]=[1,2];await assert.rejects(r.registerCooperatively(invalid),e=>e.code==='ROW_WIDTH');
 assert.equal(r.list().length,1);
});
