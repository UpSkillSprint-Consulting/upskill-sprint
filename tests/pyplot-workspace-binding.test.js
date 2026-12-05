const {test}=require('node:test');
const assert=require('node:assert/strict');
const modules=Promise.all([import('../pyplot/core/session.mjs'),import('../pyplot/core/workspace-binding.mjs')]);
function target(){const listeners=new Map();return {visibilityState:'visible',addEventListener(k,f){listeners.set(k,f)},removeEventListener(k,f){if(listeners.get(k)===f)listeners.delete(k)},emit(k){listeners.get(k)?.()}}}
async function setup(){
 const [{WorkspaceSession},{bindWorkspace}]=await modules;
 let user={id:'a'},role='administrator',callback;
 const workers=[];let calls=0;
 const session=new WorkspaceSession({verify:async()=>{calls++;return {data:role}},workerFactory:()=>{const w={closed:false,close(){this.closed=true},request:async()=>({datasets:[]})};workers.push(w);return w}});
 const auth={getUser:()=>user,onChange:f=>{callback=f;f(user)}};
 const document=target(),window=target();
 const binding=bindWorkspace({auth,session,document,window,intervalMs:100000});
 const flush=()=>new Promise(r=>setImmediate(r));
 await flush();
 return {session,binding,workers,window,document,flush,role:r=>{role=r},switch:u=>{user=u;callback(u)},calls:()=>calls};
}
test('binding verifies role before each workspace operation',async()=>{
 const x=await setup();try{assert.equal(x.session.state,'ready');const before=x.calls();assert.deepEqual(await x.binding.request('list'),{datasets:[]});assert.equal(x.calls(),before+1);x.role('registered');await assert.rejects(x.binding.request('list'),e=>e.code==='ACCESS_DENIED');assert.equal(x.workers[0].closed,true);}finally{x.binding.dispose()}
});
test('binding revokes worker on focus and account switch',async()=>{
 const x=await setup();try{x.switch({id:'b'});assert.equal(x.workers[0].closed,true);await x.flush();assert.equal(x.workers.length,2);x.role('premium');x.window.emit('focus');await x.flush();assert.equal(x.session.state,'denied');assert.equal(x.workers[1].closed,true);}finally{x.binding.dispose()}
});
test('pagehide terminates workspace and rejects future commands',async()=>{
 const x=await setup();x.window.emit('pagehide');assert.equal(x.workers[0].closed,true);assert.equal(x.session.state,'closed');await assert.rejects(x.binding.request('list'),e=>e.code==='ACCESS_DENIED');x.switch({id:'c'});await x.flush();assert.equal(x.workers.length,1);
});

test('focus during registration preserves committed result; overlapping command reports busy',async()=>{
 const [{WorkspaceSession},{bindWorkspace}]=await modules;
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const svc=createWorkerService();let finish,started;
 const entered=new Promise(r=>started=r);
 const worker={closed:false,close(){this.closed=true},request(op,args){const value=svc(op,args);if(op==='register'){started();return new Promise(r=>finish=()=>r(value));}return Promise.resolve(value);}};
 const user={id:'admin'},auth={getUser:()=>user,onChange:f=>f(user)};
 const session=new WorkspaceSession({verify:async()=>({data:'administrator'}),workerFactory:()=>worker});
 const win=target(),binding=bindWorkspace({auth,session,document:target(),window:win,intervalMs:100000});
 try{
  await new Promise(r=>setImmediate(r));
  const pending=binding.request('register',{input:{name:'T',source:{kind:'manual'},columns:[{name:'X'}],rows:[[1]]}});
  await entered;
  win.emit('focus');
  await assert.rejects(binding.request('list'),e=>e.code==='WORKER_BUSY');
  finish();const saved=await pending;const result=await binding.request('list');
  assert.equal(result.datasets.length,1);assert.equal(result.datasets[0].id,saved.id);
 }finally{binding.dispose();}
});

test('first action immediately after focus waits for same-user verification',async()=>{
 const x=await setup();try{const before=x.calls();x.window.emit('focus');assert.deepEqual(await x.binding.request('list'),{datasets:[]});assert.equal(x.calls(),before+1);assert.equal(x.workers.length,1);}finally{x.binding.dispose();}
});
test('first action after focus cannot dispatch if verification denies role',async()=>{
 const x=await setup();try{x.role('special');x.window.emit('focus');await assert.rejects(x.binding.request('list'),e=>e.code==='ACCESS_DENIED');assert.equal(x.workers[0].closed,true);}finally{x.binding.dispose();}
});
test('first action after focus cannot cross account switch',async()=>{
 const x=await setup();try{x.window.emit('focus');const pending=x.binding.request('list');x.switch({id:'b'});await assert.rejects(pending,e=>['ACCESS_DENIED','STALE_SESSION'].includes(e.code));assert.equal(x.workers[0].closed,true);}finally{x.binding.dispose();}
});

test('legacy and arbitrary commands cannot reach authorized worker transport',async()=>{const x=await setup();try{const before=x.calls();for(const op of ['preview','analysis','constructor','__proto__',null])await assert.rejects(x.binding.request(op),e=>e.code==='UNKNOWN_OPERATION');assert.equal(x.calls(),before);assert.deepEqual(await x.binding.request('list'),{datasets:[]});}finally{x.binding.dispose();}});
