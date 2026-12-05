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
