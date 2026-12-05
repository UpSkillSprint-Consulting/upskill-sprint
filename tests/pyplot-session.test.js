const {test}=require('node:test');
const assert=require('node:assert/strict');
const modulePromise=import('../pyplot/core/session.mjs');
const admin={data:'administrator'};
const user=id=>({id});
function fixture(WorkspaceSession,verify,options={}){
 const workers=[],states=[];
 const session=new WorkspaceSession({verify,workerFactory:()=>{const w={closed:false,close(){this.closed=true},request:async()=>42};workers.push(w);return w},onState:s=>states.push(s),...options});
 return {session,workers,states};
}
test('all non-administrator roles denied without creating workers',async()=>{
 const {WorkspaceSession}=await modulePromise;
 for(const role of ['public','registered','premium','special']){
  const {session,workers}=fixture(WorkspaceSession,async()=>({data:role}));
  await session.update(user('a'));assert.equal(session.state,'denied');assert.equal(workers.length,0);
  await assert.rejects(session.request('list'),e=>e.code==='ACCESS_DENIED');session.dispose();
 }
});
test('logout and account switch terminate old workspace',async()=>{
 const {WorkspaceSession}=await modulePromise;const {session,workers}=fixture(WorkspaceSession,async()=>admin);
 await session.update(user('a'));assert.equal(await session.request('list'),42);
 await session.update(user('a'));assert.equal(workers.length,1);
 await session.update(user('b'));assert.equal(workers[0].closed,true);assert.equal(workers.length,2);
 await session.update(null);assert.equal(workers[1].closed,true);assert.equal(session.state,'signed-out');session.dispose();
});
test('role revocation and RPC error destroy worker',async()=>{
 const {WorkspaceSession}=await modulePromise;let result=admin;const {session,workers}=fixture(WorkspaceSession,async()=>result);
 await session.update(user('a'));result={data:'registered'};await session.update(user('a'));assert.equal(workers[0].closed,true);
 result=admin;await session.update(user('a'));result={error:true};await session.update(user('a'));assert.equal(workers[1].closed,true);assert.equal(session.state,'unavailable');session.dispose();
});
test('stale administrator verification cannot restore after logout',async()=>{
 const {WorkspaceSession}=await modulePromise;let finish;
 const {session,workers}=fixture(WorkspaceSession,()=>new Promise(r=>finish=r));
 const pending=session.update(user('a'));await Promise.resolve();await session.update(null);finish(admin);await pending;
 assert.equal(workers.length,0);assert.equal(session.state,'signed-out');session.dispose();
});
test('late operation result rejected after account switch',async()=>{
 const {WorkspaceSession}=await modulePromise;const {session,workers}=fixture(WorkspaceSession,async()=>admin);
 await session.update(user('a'));let finish;workers[0].request=()=>new Promise(r=>finish=r);
 const pending=session.request('list');await session.update(user('b'));finish('old data');await assert.rejects(pending,e=>e.code==='STALE_SESSION');session.dispose();
});
test('authorization timeout fails closed and disposal is terminal',async()=>{
 const {WorkspaceSession}=await modulePromise;let finish;const {session,workers}=fixture(WorkspaceSession,()=>new Promise(r=>finish=r),{timeoutMs:10});
 await session.update(user('a'));assert.equal(session.state,'unavailable');finish(admin);session.dispose();await session.update(user('a'));assert.equal(workers.length,0);assert.equal(session.state,'closed');
});

test('superseded hung authorization settles without waiting for RPC',async()=>{
 const {WorkspaceSession}=await modulePromise;const {session,workers}=fixture(WorkspaceSession,()=>new Promise(()=>{}),{timeoutMs:60000});
 const first=session.update(user('a'));await Promise.resolve();await session.update(null);
 let timer;try{await Promise.race([first,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('superseded check did not settle')),1000)})]);}finally{clearTimeout(timer);session.dispose();}
 assert.equal(workers.length,0);
});

test('same-administrator recheck holds results until verification succeeds without revoking workspace',async()=>{
 const {WorkspaceSession}=await modulePromise;let verifier=async()=>admin;
 const {session,workers,states}=fixture(WorkspaceSession,()=>verifier());
 await session.update(user('a'));const epoch=session.epoch;
 let reply,allow;workers[0].request=()=>new Promise(r=>reply=r);
 const pending=session.request('register');verifier=()=>new Promise(r=>allow=r);
 const check=session.update(user('a'));await Promise.resolve();
 assert.equal(session.state,'ready');assert.equal(session.epoch,epoch);
 await assert.rejects(session.request('list'),e=>e.code==='REVALIDATING');
 let delivered=false;pending.then(()=>{delivered=true});reply(42);await new Promise(r=>setImmediate(r));
 assert.equal(delivered,false);allow(admin);await check;assert.equal(await pending,42);
 assert.equal(workers.length,1);assert.deepEqual(states,['checking','ready']);session.dispose();
});
test('role loss during operation rejects result and destroys worker',async()=>{
 const {WorkspaceSession}=await modulePromise;let result=admin;
 const {session,workers}=fixture(WorkspaceSession,async()=>result);
 await session.update(user('a'));let reply;workers[0].request=()=>new Promise(r=>reply=r);
 const pending=session.request('register');result={data:'registered'};await session.update(user('a'));reply(42);
 await assert.rejects(pending,e=>e.code==='STALE_SESSION');assert.equal(workers[0].closed,true);session.dispose();
});
test('worker loss is explicit and routine reauthorization cannot silently recreate workspace',async()=>{
 const {WorkspaceSession}=await modulePromise;const {session,workers}=fixture(WorkspaceSession,async()=>admin);
 await session.update(user('a'));workers[0].close();
 await assert.rejects(session.request('list'),e=>e.code==='WORKER_LOST');assert.equal(session.state,'worker-lost');
 await session.update(user('a'));assert.equal(session.state,'worker-lost');assert.equal(workers.length,1);session.dispose();
});
