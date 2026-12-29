const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=async()=>({...await import('../pyplot/core/access-check.mjs'),...await import('../pyplot/core/session.mjs')});
const client=(replies,calls=[])=>({calls,rpc:async(name,args)=>{calls.push(args?name+':'+args.requested_tool_key:name);const reply=replies[name];if(reply instanceof Error)throw reply;return reply;}});

test('administrators and granted accounts open PyPlot, and nobody else',async()=>{
 const {verifyAccess,WorkspaceSession}=await load();
 const state=async replies=>{
  const session=new WorkspaceSession({verify:()=>verifyAccess(client(replies)),workerFactory:()=>({closed:false,close(){this.closed=true;}})});
  try{await session.update({id:'person'});return [session.state,session.role];}finally{session.dispose();}
 };
 const level=data=>({current_access_level:{data}}),grant=data=>({can_access_tool:{data}});
 assert.deepEqual(await state(level('administrator')),['ready','administrator']);
 for(const role of ['registered','special','premium']){
  assert.deepEqual(await state({...level(role),...grant(true)}),['ready','granted'],role);
  assert.deepEqual(await state({...level(role),...grant(false)}),['denied',null],role);
 }
 // Only a real true opens it. Errors and odd answers never do.
 for(const reply of [{data:'true'},{data:'administrator'},{data:'granted'},{data:1},{data:null},{error:{message:'missing'},data:null},undefined,Error('broken')])
  assert.deepEqual(await state({...level('registered'),can_access_tool:reply}),['unavailable',null]);
 assert.deepEqual(await state({current_access_level:{error:{},data:null},...grant(true)}),['unavailable',null]);
});
test('administrators are not asked twice, and taking access back closes the workspace',async()=>{
 const {verifyAccess,WorkspaceSession}=await load(),admin=client({current_access_level:{data:'administrator'}});
 await verifyAccess(admin);assert.deepEqual(admin.calls,['current_access_level']);
 const replies={current_access_level:{data:'registered'},can_access_tool:{data:true}},person=client(replies);let worker;
 const session=new WorkspaceSession({verify:()=>verifyAccess(person),workerFactory:()=>worker={closed:false,close(){this.closed=true;}}});
 try{
  await session.update({id:'person'});assert.equal(session.state,'ready');assert.deepEqual(person.calls,['current_access_level','can_access_tool:pyplot']);
  replies.can_access_tool={data:false};await session.update({id:'person'});assert.equal(session.state,'denied');assert.equal(worker.closed,true);
 }finally{session.dispose();}
});

test('a request names only this account and PyPlot, and is not sent twice',async()=>{
 const {createAccessRequests}=await import('../pyplot/core/access-check.mjs');let row=null;const filters=[],sent=[];
 const query={select:()=>query,eq:(...pair)=>{filters.push(pair.join('='));return query;},maybeSingle:async()=>({data:row})};
 const requests=createAccessRequests({getUser:()=>({id:'me'}),getClient:()=>({from:()=>query,rpc:async(name,args)=>{sent.push([name,args]);return {data:row={status:'pending',revision:4}};}})});
 row={status:'declined',revision:3};assert.equal((await requests.send()).status,'pending');
 assert.deepEqual(filters,['tool_key=pyplot','user_id=me']);assert.deepEqual(sent,[['request_tool_access',{requested_tool_key:'pyplot',operation:'request',expected_revision:3}]]);
 await requests.send();assert.equal(sent.length,1);
 const refused=createAccessRequests({getUser:()=>({id:'me'}),getClient:()=>({from:()=>({...query,select:()=>query}),rpc:async()=>({error:{code:'22023',message:'Please wait'}})})});
 row=null;await assert.rejects(refused.send(),{code:'22023',message:'Please wait'});
});
