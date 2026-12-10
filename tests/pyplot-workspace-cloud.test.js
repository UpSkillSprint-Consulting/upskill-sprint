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
 await assert.rejects(rpc(null,'list',{},'anon'),{code:'42501'});
 await asAccount(accounts.owner,async()=>{
  await assert.rejects(db.exec('select * from pyplot_workspace_private.payloads'),{code:'42501'});
  await assert.rejects(db.exec('update pyplot_workspace_private.activation set enabled=true'),{code:'42501'});
  await assert.rejects(db.exec('select pyplot_workspace_private.cleanup_expired()'),{code:'42501'});
 });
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
