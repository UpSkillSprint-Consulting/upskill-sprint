const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const adapter=import('../pyplot/core/workspace-cloud-storage.mjs');
const database=import('../scripts/pyplot-fixtures/workspace-cloud-database.mjs');
const workspaceId='01234567-0123-4123-8123-012345678901';
const first='10000000-0123-4123-8123-012345678901',second='20000000-0123-4123-8123-012345678901';
const rival='30000000-0123-4123-8123-012345678901',orphan='40000000-0123-4123-8123-012345678901';
const hash=bytes=>createHash('sha256').update(bytes).digest();
const createBytes=async text=>Buffer.from(await (await (await database).createWorkspaceFixture(text)).blob.arrayBuffer());
const digest=bytes=>hash(Buffer.concat([Buffer.alloc(32),hash(bytes)])).toString('hex');
function rewriteManifest(bytes,change){
 const header=Buffer.from(bytes.subarray(0,46)),previousLength=header.readUInt32BE(10);
 const previous=JSON.parse(bytes.subarray(46,46+previousLength));
 const updated=Buffer.from(JSON.stringify(change(previous)));
 header.writeUInt32BE(updated.length,10);hash(updated).copy(header,14);
 return Buffer.concat([header,updated,bytes.subarray(46+previousLength)]);
}
let db,accounts;
before(async()=>{
 const {cloudAccounts,createIsolatedCloudDatabase}=await database;
 accounts=cloudAccounts;
 db=await createIsolatedCloudDatabase();
});
after(async()=>{await db?.close();});
async function asAccount(id,callback,role='authenticated'){
 return (await database).asCloudAccount(db,id,callback,role);
}
async function rpc(id,operation,input={},role){
 return (await database).cloudRpc(db,id,operation,input,role);
}
const begin=(id,revision,expectedRevision,bytes,more={})=>rpc(id,'begin',{workspaceId,revision,expectedRevision,name:'Local mold settings',
 formatVersion:1,bytes:bytes.length,digest:digest(bytes),consent:true,...more});
const append=(id,revision,bytes,more={})=>rpc(id,'append',{workspaceId,revision,part:0,body:bytes.toString('hex'),digest:hash(bytes).toString('hex'),...more});
const commit=(id,revision)=>rpc(id,'commit',{workspaceId,revision});
const publish=async (account,input,options)=>(await database).publishCloudFixture(db,account,input,options);
const certifiedCommit=async revision=>(await publish('owner',{workspaceId,revision})).data;
const describe=(id,revision)=>rpc(id,'describe',{workspaceId,...(revision?{revision}:{})});
const read=(id,revision)=>rpc(id,'read',{workspaceId,revision,part:0});

test('migration is disabled by default and private payload tables are unavailable to client roles',async()=>{
 assert.deepEqual(await rpc(accounts.owner,'list'),{status:'disabled'});
 assert.deepEqual(await (await database).cloudHistory(db,accounts.owner,workspaceId),{status:'disabled'});
 await assert.rejects(rpc(null,'list',{},'anon'),{code:'42501'});
 await asAccount(accounts.owner,async()=>{
  await assert.rejects(db.exec('select * from pyplot_workspace_private.payloads'),{code:'42501'});
  await assert.rejects(db.exec('select * from pyplot_workspace_private.pilot_enrollment'),{code:'42501'});
  await assert.rejects(db.exec('update pyplot_workspace_private.activation set enabled=true'),{code:'42501'});
  await assert.rejects(db.exec('select pyplot_workspace_private.cleanup_expired()'),{code:'42501'});
 });
});

test('only current pilot enrollments grant cloud access to administrators',async()=>{
 await db.exec('begin; update pyplot_workspace_private.activation set enabled=true');
 try{
  const {owner,nonPilot,premium}=accounts;
  assert.equal((await rpc(owner,'list')).status,'ready');
  assert.deepEqual(await rpc(nonPilot,'list'),{status:'denied'});
  assert.deepEqual(await (await database).cloudHistory(db,nonPilot,workspaceId),{status:'denied'});
  assert.deepEqual(await rpc(premium,'list'),{status:'denied'});
  await db.query('update pyplot_workspace_private.pilot_enrollment set expires_at=now() where user_id=$1',[owner]);
  assert.deepEqual(await rpc(owner,'list'),{status:'denied'});
  assert.deepEqual(await (await database).cloudHistory(db,owner,workspaceId),{status:'denied'});
 }finally{await db.exec('rollback');}
});

test('staging, fail-closed digest checks, idempotent commit and owner-only PostgreSQL RLS',async()=>{
 await db.exec('update pyplot_workspace_private.activation set enabled=true');
 const bytes=await createBytes('synthetic operational dashboard');
 for(const account of [accounts.premium,accounts.registered,accounts.expired,accounts.banned,null])
  assert.deepEqual(await rpc(account,'list'),{status:'denied'});
 assert.deepEqual(await begin(accounts.owner,first,null,bytes,{consent:false}),{status:'consent-required'});
 assert.deepEqual(await begin(accounts.owner,first,null,bytes,{ownerId:accounts.other}),{status:'invalid'});
 assert.equal((await begin(accounts.owner,first,null,bytes)).status,'staged');
 assert.deepEqual(await describe(accounts.owner),{status:'not-found'});
 assert.deepEqual(await read(accounts.owner,first),{status:'not-found'});
 assert.deepEqual(await commit(accounts.owner,first),{status:'incomplete'});
 assert.deepEqual(await append(accounts.owner,first,bytes,{digest:'0'.repeat(64)}),{status:'corrupt'});
 assert.deepEqual(await append(accounts.other,first,bytes),{status:'not-found'});
 assert.equal((await append(accounts.owner,first,bytes)).status,'staged');
 assert.equal((await append(accounts.owner,first,bytes)).status,'staged');
 assert.deepEqual(await commit(accounts.owner,first),{status:'validation-required'});
 assert.deepEqual(await rpc(accounts.other,'validate-read',{workspaceId,revision:first}),{status:'not-found'});
 const stage=await rpc(accounts.owner,'validate-read',{workspaceId,revision:first});
 const certification={actor:accounts.owner,workspace:workspaceId,revision:first,stage:stage.stageId,digest:stage.digest};
 const {cloudAttest,cloudStage}=await database;
 for(const role of ['anon','authenticated']){
  await assert.rejects(cloudAttest(db,certification,role),{code:'42501'});
  await assert.rejects(cloudStage(db,{...certification,part_offset:0},role),{code:'42501'});
 }
 assert.deepEqual(await rpc(accounts.owner,'validate-read',{workspaceId,revision:first,offset:0}),{status:'invalid'});
 let authChecks=0;
 const expired=await publish('owner',{workspaceId,revision:first},{beforeFetch({url}){
  if(url.endsWith('/auth/v1/user')&&++authChecks===2)return Response.json({}, {status:401});
 }});
 assert.equal(expired.status,401);
 assert.deepEqual(await commit(accounts.owner,first),{status:'validation-required'});
 assert.equal((await certifiedCommit(first)).status,'ready');
 assert.equal((await commit(accounts.owner,first)).revision,first);
 assert.equal((await begin(accounts.owner,first,null,bytes)).status,'ready');
 assert.equal((await read(accounts.owner,first)).body,bytes.toString('hex'));
 assert.deepEqual(await read(accounts.other,first),{status:'not-found'});
 assert.deepEqual(await rpc(accounts.other,'list'),{status:'ready',workspaces:[]});
 assert.deepEqual(await rpc(accounts.other,'delete',{workspaceId,expectedRevision:first}),{status:'not-found'});

 const corrupt=bytes.slice();corrupt[corrupt.length-1]^=1;
 assert.equal((await begin(accounts.owner,orphan,first,corrupt)).status,'staged');
 assert.equal((await append(accounts.owner,orphan,corrupt)).status,'staged');
 assert.deepEqual(await certifiedCommit(orphan),{status:'corrupt'});
 assert.equal((await rpc(accounts.owner,'abort',{workspaceId,revision:orphan})).status,'aborted');
 const invalidArchives=[
  rewriteManifest(bytes,m=>({...m,datasetGraph:{}})),
  rewriteManifest(bytes,m=>({...m,datasetGraph:{...m.datasetGraph,active:{...m.datasetGraph.active,version:99}}})),
  rewriteManifest(bytes,m=>({...m,mode:'selected'}))
 ];
 for(const invalid of invalidArchives){
  assert.equal((await begin(accounts.owner,orphan,first,invalid)).status,'staged');
  assert.equal((await append(accounts.owner,orphan,invalid)).status,'staged');
  assert.deepEqual(await certifiedCommit(orphan),{status:'corrupt'});
  assert.deepEqual(await commit(accounts.owner,orphan),{status:'validation-required'});
  assert.equal((await describe(accounts.owner)).revision,first);
  assert.equal((await rpc(accounts.owner,'abort',{workspaceId,revision:orphan})).status,'aborted');
 }

 // Diagnostic grants exist only inside this test transaction. They exercise
 // independent PostgreSQL policy enforcement beneath the production RPC grants.
 await db.exec('begin; grant usage on schema pyplot_workspace_private to authenticated; '+
  'grant select on pyplot_workspace_private.workspaces,pyplot_workspace_private.revisions,pyplot_workspace_private.payloads to authenticated;');
 try{
  for(const [id,expected] of [[accounts.owner,1],[accounts.other,0],[accounts.premium,0],[accounts.expired,0]]){
   await asAccount(id,async()=>{
    for(const table of ['workspaces','revisions','payloads'])
     assert.equal((await db.query('select count(*)::int as count from pyplot_workspace_private.'+table)).rows[0].count,expected);
   });
  }
 }finally{await db.exec('rollback');}
});

test('the previous committed revision survives an incomplete upload, conflict, expiry and withdrawal',async()=>{
 const bytes=await createBytes('next synthetic version');
 assert.equal((await begin(accounts.owner,second,first,bytes)).status,'staged');
 assert.equal((await begin(accounts.owner,rival,first,bytes)).status,'staged');
 assert.deepEqual(await commit(accounts.owner,rival),{status:'incomplete'});
 assert.equal((await describe(accounts.owner)).revision,first);
 assert.equal((await append(accounts.owner,second,bytes)).status,'staged');
 assert.equal((await append(accounts.owner,rival,bytes)).status,'staged');
 assert.equal((await certifiedCommit(second)).status,'ready');
 assert.deepEqual(await commit(accounts.owner,rival),{status:'conflict'});
 assert.equal((await describe(accounts.owner)).revision,second);
 assert.equal((await describe(accounts.owner,first)).revision,first);
 assert.equal((await rpc(accounts.owner,'abort',{workspaceId,revision:rival})).status,'aborted');

 assert.equal((await begin(accounts.owner,orphan,second,bytes)).status,'staged');
 assert.equal((await append(accounts.owner,orphan,bytes)).status,'staged');
 await db.query("update public.user_access_grants set granted_at=now()-interval '2 days',expires_at=now()-interval '1 day' where user_id=$1",[accounts.owner]);
 assert.deepEqual(await commit(accounts.owner,orphan),{status:'denied'});
 assert.deepEqual(await read(accounts.owner,second),{status:'denied'});
 await db.query('update public.user_access_grants set expires_at=null where user_id=$1',[accounts.owner]);
 await db.query("update pyplot_workspace_private.revisions set created_at=now()-interval '25 hours' where revision_id=$1",[orphan]);
 assert.equal((await rpc(accounts.owner,'cleanup')).status,'cleaned');
 assert.deepEqual(await commit(accounts.owner,orphan),{status:'not-found'});
 assert.equal((await db.query('select count(*)::int as n from pyplot_workspace_private.payloads where revision_id=$1',[orphan])).rows[0].n,0);
 assert.deepEqual(await rpc(accounts.owner,'delete',{workspaceId,expectedRevision:first}),{status:'conflict'});
 assert.equal((await rpc(accounts.owner,'delete',{workspaceId,expectedRevision:second})).status,'deleted');
 assert.deepEqual(await read(accounts.owner,first),{status:'not-found'});
 assert.deepEqual(await begin(accounts.owner,first,null,bytes),{status:'conflict'});
 assert.equal((await db.query('select count(*)::int as n from pyplot_workspace_private.payloads')).rows[0].n,0);
});

test('cloud adapter transports exact multipart bytes through actual PostgreSQL and stops on consent withdrawal',async()=>{
 const {createWorkspaceCloudStorage,CLOUD_WORKSPACE_CHUNK_BYTES}=await adapter;
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const source=createWorkerService(),target=createWorkerService({portableImportsEnabled:true});
 const dataset=source('register',{input:{name:'Synthetic rows',source:{kind:'sample'},
  columns:[{name:'Measurement',type:'number'},{name:'Component',type:'text'}],
  rows:Array.from({length:375000},(_,i)=>[i===0?-0:i/4,'Part '+(i%13)])}});
 const {blob}=await source('workspacePersistence',{action:'capture',confirmed:true});
 const id='01234567-0123-4123-8123-012345678902',content=Buffer.from(await blob.arrayBuffer());
 assert.ok(content.length>16*CLOUD_WORKSPACE_CHUNK_BYTES);
 let calls=0,consent=false,active=true;
 const client={async rpc(_name,args){calls++;return {data:await rpc(accounts.owner,args.operation,args.input)};}};
 const opts={client,publish:input=>publish('owner',input),isCurrent:()=>active,hasCloudConsent:()=>consent};
 const disabled=createWorkspaceCloudStorage(opts);
 await assert.rejects(disabled.list(),{code:'CLOUD_PERSISTENCE_DISABLED'});
 assert.equal(calls,0);
 const storage=createWorkspaceCloudStorage({...opts,enabled:true}),input={workspaceId:id,name:'Synthetic rows',blob:new Blob([content]),expectedRevision:null};
 await assert.rejects(storage.save(input),{code:'CLOUD_CONSENT_REQUIRED'});
 assert.equal(calls,0);
 consent=true;
 await assert.rejects(createWorkspaceCloudStorage({...opts,publish:undefined,enabled:true}).save(input),{code:'CLOUD_VALIDATOR_UNAVAILABLE'});
 assert.equal(calls,0);
 const committed=await storage.save(input);
 assert.equal(committed.bytes,content.length);
 assert.equal((await storage.list())[0].revision,committed.revision);
 const download=await storage.read(id);
 assert.deepEqual(Buffer.from(await download.blob.arrayBuffer()),content);
 const restored=await target('workspacePersistence',{action:'importPortable',confirmed:true,blob:download.blob});
 assert.deepEqual(restored.activePin,{datasetId:dataset.id,version:1});
 const range={datasetId:dataset.id,version:1,offset:0,limit:3};
 assert.deepEqual(target('range',range),source('range',range));
 assert.ok(Object.is(target('range',range).columns[0].values[0],-0));
 const progress=[];
 const retry=await storage.save({...input,transactionId:committed.revision},{onProgress:(done,total)=>progress.push([done,total])});
 assert.equal(retry.revision,committed.revision);
 assert.deepEqual(progress,[]);
 await assert.rejects(storage.save({...input,expectedRevision:committed.revision},{
  onProgress:()=>{consent=false;}
 }),{code:'CLOUD_CONSENT_REQUIRED'});
 assert.equal((await storage.read(id)).revision,committed.revision);
 assert.equal((await db.query("select count(*)::int as n from pyplot_workspace_private.revisions where committed_at is null")).rows[0].n,0);
 active=false;
 await assert.rejects(storage.list(),{code:'ACCESS_DENIED'});
 active=true;
 assert.equal(await storage.delete(id,committed.revision),'deleted');
});

function interruptBlobRead(blob,readNumber,interrupt){
 let reads=0;
 const faulted=blob.slice();
 const slice=faulted.slice.bind(faulted);
 faulted.slice=(...bounds)=>{
  const part=slice(...bounds);
  if(++reads===readNumber){
   const read=part.arrayBuffer.bind(part);
   part.arrayBuffer=async()=>{
    await interrupt();
    return read();
   };
  }
  return part;
 };
 return faulted;
}

test('digest read failure has a usable retry ID and never starts or aborts an upload',async()=>{
 const {createWorkspaceCloudStorage}=await adapter;
 const blob=new Blob([await createBytes('Digest failure fixture')]);
 const workspaceId=crypto.randomUUID();
 let calls=0;
 const storage=createWorkspaceCloudStorage({enabled:true,isCurrent:()=>true,hasCloudConsent:()=>true,
  client:{rpc(){calls++;}},publish(){calls++;}});
 const fileFailure=()=>{throw new DOMException('Synthetic browser read failure','NotReadableError');};
 const input={workspaceId,name:'Digest fixture',expectedRevision:null};
 await assert.rejects(storage.save({...input,blob:interruptBlobRead(blob,1,fileFailure)}),error=>{
  assert.equal(error.code,'CLOUD_TRANSPORT_UNAVAILABLE');
  assert.match(error.transactionId,/^[0-9a-f-]{36}$/);
  assert.doesNotMatch(error.message,/Synthetic browser read failure/);
  return true;
 });
 const abort=new AbortController();
 const failWhileCancelling=()=>{abort.abort();fileFailure();};
 await assert.rejects(storage.save({...input,blob:interruptBlobRead(blob,1,failWhileCancelling)},
  {signal:abort.signal}),{code:'ABORTED'});
 const unexpected=Object.freeze(new Error('Unexpected fixture exception'));
 await assert.rejects(storage.save({...input,blob:interruptBlobRead(blob,1,()=>{throw unexpected;})}),
  error=>error===unexpected);
 assert.equal(calls,0);
});

test('cloud chunk interruptions preserve the committed revision and retry exactly once through PostgreSQL',async()=>{
 const {createWorkspaceCloudStorage,CLOUD_WORKSPACE_CHUNK_BYTES}=await adapter;
 const {createWorkspaceFixture}=await database;
 const {blob}=await createWorkspaceFixture('Multipart recovery fixture',40000);
 const firstBlob=(await createWorkspaceFixture('Committed recovery fixture')).blob;
 const parts=Math.ceil(blob.size/CLOUD_WORKSPACE_CHUNK_BYTES);
 assert.ok(parts>1);
 const id=crypto.randomUUID();
 let beforeAppend=false,afterAppend=false,active=true,consent=true;
 const storage=createWorkspaceCloudStorage({enabled:true,isCurrent:()=>active,hasCloudConsent:()=>consent,
  client:{async rpc(_name,{operation,input}){
   if(operation==='append'&&beforeAppend){beforeAppend=false;throw new TypeError('Synthetic disconnection before append');}
   const data=await rpc(accounts.owner,operation,input);
   if(operation==='append'&&afterAppend){afterAppend=false;throw new TypeError('Synthetic lost append reply');}
   return {data};
  }},publish:input=>publish('owner',input)});
 const input={workspaceId:id,name:'Interrupted multipart fixture'};
 let head=(await storage.save({...input,blob:firstBlob,expectedRevision:null})).revision;
 const fileFailure=()=>{throw new DOMException('Synthetic WebKit read failure','NotReadableError');};
 for(const [name,disconnect,onProgress] of [
  ['before append',()=>{beforeAppend=true;return blob;}],
  ['append reply lost',()=>{afterAppend=true;return blob;}],
  ['after client receives the first append reply',()=>blob,()=>{beforeAppend=true;}],
  ['second upload chunk read',()=>interruptBlobRead(blob,parts+2,fileFailure)]
 ]){
  const transactionId=crypto.randomUUID();
  const retry={...input,blob,transactionId,expectedRevision:head};
  await assert.rejects(storage.save({...retry,blob:disconnect()},{onProgress}),{code:'CLOUD_TRANSPORT_UNAVAILABLE',transactionId},name);
  assert.equal((await storage.read(id)).revision,head,name);
  await assert.rejects(storage.describe(id,{revision:transactionId}),{code:'WORKSPACE_NOT_FOUND'},name);
  const committed=await storage.save(retry);
  assert.equal(committed.revision,transactionId,name);
  assert.equal(committed.parentRevision,head,name);
  assert.equal((await storage.save(retry)).revision,transactionId,name);
  assert.equal((await db.query('select count(*)::int as n from pyplot_workspace_private.revisions where revision_id=$1',[transactionId])).rows[0].n,1);
  head=committed.revision;
 }
 const abort=new AbortController();
 for(const [code,interrupt,signal] of [
  ['ABORTED',()=>abort.abort(),abort.signal],
  ['CLOUD_CONSENT_REQUIRED',()=>{consent=false;}],
  ['ACCESS_DENIED',()=>{active=false;}]
 ]){
  const transactionId=crypto.randomUUID();
  const faulted=interruptBlobRead(blob,parts+2,interrupt);
  await assert.rejects(storage.save({...input,blob:faulted,expectedRevision:head,transactionId},{signal}),{code,transactionId});
  consent=true;active=true;
  assert.equal((await storage.describe(id)).revision,head);
  await assert.rejects(storage.describe(id,{revision:transactionId}),{code:'WORKSPACE_NOT_FOUND'});
  const staged=(await db.query('select count(*)::int as n from pyplot_workspace_private.revisions where revision_id=$1',[transactionId])).rows[0].n;
  assert.equal(staged,code==='ACCESS_DENIED'?1:0);
  if(staged)await storage.discardStage(id,transactionId);
 }
 assert.equal(await storage.delete(id,head),'deleted');
});

test('history returns the three committed owner revisions and excludes unpublished stages',async()=>{
 const {createWorkspaceCloudStorage}=await adapter;
 const {cloudHistory,createWorkspaceFixture}=await database;
 const {blob}=await createWorkspaceFixture('History fixture');
 const id=crypto.randomUUID(),committed=[];
 const storage=createWorkspaceCloudStorage({enabled:true,isCurrent:()=>true,hasCloudConsent:()=>true,
  client:{async rpc(name,{operation,input,workspace}){
   return {data:name==='pyplot_workspace_cloud_history'?await cloudHistory(db,accounts.owner,workspace):
    await rpc(accounts.owner,operation,input)};
  }},publish:input=>publish('owner',input)});
 for(const name of ['Original','Renamed','Updated','Current']){
  committed.unshift(await storage.save({workspaceId:id,blob,name,expectedRevision:committed[0]?.revision??null}));
 }
 const bytes=Buffer.from(await blob.arrayBuffer()),stage=crypto.randomUUID();
 assert.equal((await begin(accounts.owner,stage,committed[0].revision,bytes,{workspaceId:id})).status,'staged');
 assert.deepEqual(await storage.history(id),committed.slice(0,3));
 assert.equal((await storage.read(id,{revision:committed[1].revision})).revision,committed[1].revision);
 await assert.rejects(storage.describe(id,{revision:committed[3].revision}),{code:'WORKSPACE_NOT_FOUND'});
 await assert.rejects(storage.describe(id,{revision:stage}),{code:'WORKSPACE_NOT_FOUND'});
 assert.deepEqual(await cloudHistory(db,accounts.other,id),{status:'not-found'});
 for(const account of ['premium','expired','banned','registered']){
  assert.deepEqual(await cloudHistory(db,accounts[account],id),{status:'denied'});
 }
 await assert.rejects(cloudHistory(db,null,id,'anon'),{code:'42501'});
 await storage.discardStage(id,stage);
 assert.equal(await storage.delete(id,committed[0].revision),'deleted');
 await assert.rejects(storage.history(id),{code:'WORKSPACE_NOT_FOUND'});
});

test('upstream publish throttling and lost publish replies preserve one committed result on explicit retry',async context=>{
 const {createWorkspaceCloudPublisher,createWorkspaceCloudStorage}=await adapter;
 const {createWorkspaceFixture,isolatedCloudPublisher}=await database;
 const {blob}=await createWorkspaceFixture('Rate limit and confirmation fixture');
 const id=crypto.randomUUID(),transactionId=crypto.randomUUID();
 context.mock.timers.enable({apis:['Date'],now:new Date()});
 let mode='throttle',publishCalls=0;
 const handler=isolatedCloudPublisher(db,{beforeFetch({url,init}){
  if(mode==='throttle'&&url.endsWith('/pyplot_workspace_cloud')&&JSON.parse(init.body).operation==='validate-read')
   return new Response(null,{status:429,headers:{'Retry-After':'2'}});
 }});
 const request=async (_url,init)=>{
  publishCalls++;
  const response=await handler(new Request('http://localhost/pyplot-workspace-publish',init));
  if(mode==='lost-ack')throw new TypeError('Synthetic lost certified publish reply');
  return response;
 };
 const rateLimits=new Map();
 const createStorage=()=>createWorkspaceCloudStorage({enabled:true,isCurrent:()=>true,hasCloudConsent:()=>true,rateLimits,
  client:{async rpc(_name,{operation,input}){return {data:await rpc(accounts.owner,operation,input)};}},
  publish:createWorkspaceCloudPublisher({getAccessToken:()=> 'local.owner.token',request})});
 const storage=createStorage();
 const input={workspaceId:id,transactionId,name:'Throttled publish fixture',blob,expectedRevision:null};
 await assert.rejects(storage.save(input),{code:'CLOUD_RATE_LIMITED',retryAfterMs:2000,transactionId});
 assert.equal(publishCalls,1);
 await assert.rejects(storage.describe(id),{code:'WORKSPACE_NOT_FOUND'});
 context.mock.timers.tick(1500);
 await assert.rejects(createStorage().save(input),{code:'CLOUD_RATE_LIMITED',retryAfterMs:500,transactionId});
 assert.equal(publishCalls,1);
 context.mock.timers.tick(500);
 mode='lost-ack';
 await assert.rejects(storage.save(input),{code:'CLOUD_TRANSPORT_UNAVAILABLE',transactionId});
 const head=await storage.describe(id);
 assert.equal(head.revision,transactionId);
 mode='normal';
 assert.deepEqual(await storage.save(input),head);
 assert.equal(publishCalls,2);
 assert.equal((await db.query('select count(*)::int as n from pyplot_workspace_private.revisions where revision_id=$1',
  [transactionId])).rows[0].n,1);
 assert.equal(await storage.delete(id,head.revision),'deleted');
});

test('retryable HTTP failures at every remote mutation boundary leave the committed head intact',async()=>{
 const {createWorkspaceCloudPublisher,createWorkspaceCloudStorage}=await adapter;
 const {createWorkspaceFixture,isolatedCloudPublisher}=await database;
 const {blob}=await createWorkspaceFixture('Mutation boundary fixture');
 const id=crypto.randomUUID();
 let fault,requests=0;
 function gatewayFailure(phase){
  if(!fault||fault.phase!==phase)return null;
  requests++;
  return {status:fault.status,error:{},retryAfter:'0'};
 }
 const handler=isolatedCloudPublisher(db,{beforeFetch({url,init}){
  const name=url.split('/').at(-1);
  const phase=name==='pyplot_workspace_cloud'?JSON.parse(init.body).operation:{
   pyplot_workspace_cloud_stage:'validate-parts',pyplot_workspace_cloud_attest:'certify'
  }[name];
  const response=gatewayFailure(phase);
  if(response)return new Response(null,{status:response.status,headers:{'Retry-After':'0'}});
 }});
 const storage=createWorkspaceCloudStorage({enabled:true,isCurrent:()=>true,hasCloudConsent:()=>true,
  client:{async rpc(_name,{operation,input}){
   return gatewayFailure(operation)??{data:await rpc(accounts.owner,operation,input)};
  }},
  publish:createWorkspaceCloudPublisher({getAccessToken:()=> 'local.owner.token',
   request:(_url,init)=>handler(new Request('http://localhost/pyplot-workspace-publish',init))})});
 const statuses=[408,429,500,502,503,504];
 const phases=['begin','append','validate-read','validate-parts','certify','commit'];
 let head=await storage.save({workspaceId:id,blob,name:'Previous committed head',expectedRevision:null});
 async function withFault(phase,status,run){
  fault={phase,status};
  const count=requests;
  const code=status===429?'CLOUD_RATE_LIMITED':'CLOUD_TRANSPORT_UNAVAILABLE';
  try{await assert.rejects(run(),{code},phase+' '+status);}
  finally{fault=null;}
  assert.equal(requests,count+1,phase+' '+status+' request count');
 }
 for(const phase of phases){
  for(const status of statuses){
   const transactionId=crypto.randomUUID();
   const input={workspaceId:id,blob,name:'Rename '+phase+' '+status,expectedRevision:head.revision,transactionId};
   await withFault(phase,status,()=>storage.save(input));
   assert.deepEqual(await storage.describe(id),head);
   await assert.rejects(storage.describe(id,{revision:transactionId}),{code:'WORKSPACE_NOT_FOUND'});
   const committed=await storage.save(input);
   assert.equal(committed.revision,transactionId);
   assert.equal(committed.parentRevision,head.revision);
   assert.deepEqual(await storage.save(input),committed);
   head=committed;
  }
 }
 for(const status of statuses){
  for(const phase of ['delete','cleanup']){
   await withFault(phase,status,()=>phase==='delete'?storage.delete(id,head.revision):storage.cleanup());
   assert.deepEqual(await storage.describe(id),head);
  }
 }
 assert.equal(await storage.cleanup(),'cleaned');
 assert.equal(await storage.delete(id,head.revision),'deleted');
 assert.equal(await storage.delete(id,head.revision),'not-found');
});

test('gateway timeouts and cancellation finish even when the underlying request ignores abort',async context=>{
 const {createWorkspaceCloudStorage}=await adapter;
 context.mock.timers.enable({apis:['setTimeout']});
 let respond,calls=0,accountCurrent=true;
 const storage=createWorkspaceCloudStorage({enabled:true,isCurrent:()=>accountCurrent,
  client:{rpc(){
   calls++;
   return new Promise(resolve=>{respond=resolve;});
  }}});
 const timedOut=assert.rejects(storage.list(),{code:'CLOUD_TRANSPORT_UNAVAILABLE'});
 context.mock.timers.tick(15_000);
 await timedOut;
 respond({data:{status:'ready',workspaces:[]}});
 const controller=new AbortController();
 const cancelled=assert.rejects(storage.list({signal:controller.signal}),{code:'ABORTED'});
 controller.abort();
 await cancelled;
 respond({data:{status:'ready',workspaces:[]}});
 assert.equal(calls,2);
 const retry=storage.list();
 respond({data:{status:'ready',workspaces:[]}});
 assert.deepEqual(await retry,[]);
 const stale=assert.rejects(storage.list(),{code:'ACCESS_DENIED'});
 accountCurrent=false;
 respond({data:{status:'ready',workspaces:[]}});
 await stale;
});

test('cloud deletion remains available when the owner reaches the reserved tombstone capacity',async()=>{
 const {createWorkspaceCloudStorage}=await adapter;
 const id='01234567-0123-4123-8123-012345678903';
 const client={async rpc(_name,args){return {data:await rpc(accounts.other,args.operation,args.input)};}};
 const storage=createWorkspaceCloudStorage({client,publish:input=>publish('other',input),isCurrent:()=>true,hasCloudConsent:()=>true,enabled:true});
 const blob=new Blob([await createBytes('Deletion capacity')]);
 const revision=await storage.save({workspaceId:id,name:'Deletion capacity',blob,expectedRevision:null});
 await db.query('insert into pyplot_workspace_private.deleted(owner_id,workspace_id) select $1,md5(series::text)::uuid from generate_series(1,1023) series',[accounts.other]);
 await assert.rejects(storage.save({workspaceId:crypto.randomUUID(),name:'At capacity',blob,expectedRevision:null}),{code:'WORKSPACE_STORAGE_LIMIT'});
 assert.equal(await storage.delete(id,revision.revision),'deleted');
 assert.equal((await storage.list()).length,0);
});

test('an aborted stage cannot reuse a restore certificate after being recreated',async()=>{
 const bytes=await createBytes('Workspace with a replaceable stage');
 const target={workspaceId:'01234567-0123-4123-8123-012345678904'};
 const start=()=>begin(accounts.owner,rival,null,bytes,target);
 const stage=()=>rpc(accounts.owner,'validate-read',{...target,revision:rival});
 assert.equal((await start()).status,'staged');
 const original=await stage();
 assert.equal((await rpc(accounts.owner,'abort',{...target,revision:rival})).status,'aborted');
 assert.equal((await start()).status,'staged');
 assert.notEqual((await stage()).stageId,original.stageId);
 const {cloudAttest}=await database;
 assert.deepEqual(await cloudAttest(db,{actor:accounts.owner,workspace:target.workspaceId,revision:rival,
  stage:original.stageId,digest:original.digest}),{status:'conflict'});
 assert.equal((await append(accounts.owner,rival,bytes,target)).status,'staged');
 assert.deepEqual(await rpc(accounts.owner,'commit',{...target,revision:rival}),{status:'validation-required'});
 assert.equal((await rpc(accounts.owner,'abort',{...target,revision:rival})).status,'aborted');
});
