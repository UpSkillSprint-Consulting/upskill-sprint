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
test('import commit checks the current server role even without a new Auth event',async()=>{
 const {WorkspaceSession}=await modulePromise;
 const owner=user('a');
 let role=admin,verified=0;
 const {session,workers}=fixture(WorkspaceSession,async identity=>{assert.equal(identity,owner);verified++;return role;});
 await session.update(owner);
 workers[0].request=async(operation,args,{authorizeImportCommit})=>{
  assert.equal(operation,'importSource');
  role={data:'registered'};
  assert.equal(await authorizeImportCommit(),false);
  return 'staged data';
 };
 await assert.rejects(session.request('importSource'),{code:'STALE_SESSION'});
 assert.equal(verified,2);
 assert.equal(session.state,'denied');
 assert.equal(workers[0].closed,true);
 session.dispose();
});
test('worker loss is explicit and routine reauthorization cannot silently recreate workspace',async()=>{
 const {WorkspaceSession}=await modulePromise;const {session,workers}=fixture(WorkspaceSession,async()=>admin);
 await session.update(user('a'));workers[0].close();
 await assert.rejects(session.request('list'),e=>e.code==='WORKER_LOST');assert.equal(session.state,'worker-lost');
 await session.update(user('a'));assert.equal(session.state,'worker-lost');assert.equal(workers.length,1);session.dispose();
});

test('transient RPC outage locks existing datasets and restores same worker after verification',async()=>{
 const {WorkspaceSession}=await modulePromise;const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 let result=admin,calls=0,closed=0,created=0;
 const session=new WorkspaceSession({verify:async()=>result,workerFactory:()=>{created++;const svc=createWorkerService();return {closed:false,close(){this.closed=true;closed++},request:async(op,args)=>{calls++;return svc(op,args)}}}});
 try{
  await session.update(user('a'));const d=await session.request('register',{input:{name:'D',source:{kind:'manual'},columns:[{name:'X'}],rows:[[1]]}});
  const epoch=session.epoch;
  for(const status of [0,408,429,503]){
   result={status,error:{message:'Temporary provider failure'}};await session.update(user('a'));
   assert.equal(session.state,'suspended');assert.equal(session.epoch,epoch);const before=calls;
   await assert.rejects(session.request('list'),e=>e.code==='AUTH_SUSPENDED');assert.equal(calls,before);assert.equal(closed,0);
   result=admin;await session.update(user('a'));assert.equal(session.state,'ready');assert.equal(created,1);
   assert.equal((await session.request('list')).datasets[0].id,d.id);
  }
 }finally{session.dispose();}
});
test('suspension does not retain data after explicit role loss or account change',async()=>{
 const {WorkspaceSession}=await modulePromise;
 for(const mode of ['denial','switch','logout','dispose','invalid','unauthorized']){
  let result=admin;const {session,workers}=fixture(WorkspaceSession,async()=>result);
  try{
   await session.update(user('a'));result={status:503,error:{message:'unavailable'}};await session.update(user('a'));assert.equal(session.state,'suspended');
   if(mode==='denial'){result={data:'premium'};await session.update(user('a'));assert.equal(session.state,'denied');}
   if(mode==='switch'){result=admin;await session.update(user('b'));assert.equal(workers.length,2);}
   if(mode==='logout')await session.update(null);
   if(mode==='dispose')session.dispose();
   if(mode==='invalid'){result={data:123};await session.update(user('a'));assert.equal(session.state,'unavailable');}
   if(mode==='unauthorized'){result={status:401,error:{message:'expired'}};await session.update(user('a'));assert.equal(session.state,'unavailable');}
   assert.equal(workers[0].closed,true,mode);
  }finally{session.dispose();}
 }
});
test('grace expiry destroys worker and prevents silent recreation even with repeated transport failure',async()=>{
 const {WorkspaceSession}=await modulePromise;let result=admin;const {session,workers}=fixture(WorkspaceSession,async()=>result,{suspensionMs:20});
 try{
  await session.update(user('a'));result={status:502,error:{}};await session.update(user('a'));await session.update(user('a'));
  await new Promise(r=>setTimeout(r,40));assert.equal(session.state,'worker-lost');assert.equal(workers[0].closed,true);
  result=admin;await session.update(user('a'));assert.equal(session.state,'worker-lost');assert.equal(workers.length,1);
  await assert.rejects(session.request('list'),e=>e.code==='WORKER_LOST');
 }finally{session.dispose();}
});
test('results and worker errors are not exposed while authorization is suspended',async()=>{
 const {WorkspaceSession}=await modulePromise;
 for(const mode of ['success','failure']){
  let result=admin;const {session,workers}=fixture(WorkspaceSession,async()=>result);
  try{
   await session.update(user('a'));let resolve,reject;
   workers[0].request=()=>new Promise((r,j)=>{resolve=r;reject=j});
   const pending=session.request('register');result={status:0,error:{}};await session.update(user('a'));
   if(mode==='success')resolve('private data');else reject(new Error('private error'));
   await assert.rejects(pending,e=>e.code==='AUTH_SUSPENDED');assert.equal(workers[0].closed,false);
  }finally{session.dispose();}
 }
});
test('initial outage never creates or suspends a workspace; routine timeout suspends verified worker',async()=>{
 const {WorkspaceSession}=await modulePromise;let verify=async()=>{throw new TypeError('Failed to fetch')};
 const {session,workers}=fixture(WorkspaceSession,()=>verify(),{timeoutMs:10});
 try{
  await session.update(user('a'));assert.equal(session.state,'unavailable');assert.equal(workers.length,0);
  verify=async()=>admin;await session.update(user('a'));verify=()=>new Promise(()=>{});await session.update(user('a'));
  assert.equal(session.state,'suspended');assert.equal(workers[0].closed,false);
  verify=async()=>admin;await session.update(user('a'));assert.equal(workers.length,1);assert.equal(session.state,'ready');
 }finally{session.dispose();}
});

test('same denied identity refresh does not announce checking again, but can regain administrator access',async()=>{
 const {WorkspaceSession}=await modulePromise;let result={data:'registered'};const {session,workers,states}=fixture(WorkspaceSession,async()=>result);
 try{await session.update(user('a'));await session.update(user('a'));assert.deepEqual(states,['checking','denied']);assert.equal(workers.length,0);
 result=admin;await session.update(user('a'));assert.equal(session.state,'ready');assert.equal(workers.length,1);
 }finally{session.dispose();}
});
