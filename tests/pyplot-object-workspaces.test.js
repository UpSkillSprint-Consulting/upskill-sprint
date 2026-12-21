const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

test('private Storage revisions enforce account quotas, validation and ownership',async t=>{
 const {cloudAccounts:accounts,createIsolatedCloudDatabase,cloudRpc,publishCloudFixture,createWorkspaceFixture,cloudHistory}=await import('../scripts/pyplot-fixtures/workspace-cloud-database.mjs');
 const {createWorkspaceCloudStorage}=await import('../pyplot/core/workspace-cloud-storage.mjs');
 const db=await createIsolatedCloudDatabase();
 t.after(()=>db.close());
 await db.exec(`create schema storage;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(bucket_id text,name text,created_at timestamptz default now());
  alter table storage.objects enable row level security;`);
 await db.exec(fs.readFileSync('supabase/migrations/20261218120000_pyplot_private_objects.sql','utf8'));
 const rpc=(user,op,input)=>cloudRpc(db,accounts[user],op,input);
 await db.exec('update pyplot_workspace_private.activation set enabled=true');
 assert.equal((await rpc('premium','list')).status,'denied');
 await db.exec('update pyplot_workspace_private.activation set members_enabled=true');
 for(const user of ['registered','expired','banned','nonPilot'])assert.equal((await rpc(user,'list')).status,'denied');
 const workspaceId=crypto.randomUUID();
 const reserve=bytes=>({workspaceId,revision:crypto.randomUUID(),expectedRevision:null,bytes,name:'Reserve',consent:true,formatVersion:1,digest:'a'.repeat(64)});
 const first=reserve(50000000);
 assert.equal((await rpc('premium','begin',first)).status,'staged');
 assert.equal((await rpc('premium','begin',reserve(47))).status,'limit');
 assert.equal((await rpc('owner','begin',reserve(50000001))).status,'staged');
 const target={workspaceId,revision:first.revision};
 assert.equal((await rpc('premium','commit',target)).status,'validation-required');
 await rpc('premium','abort',target);
 const objects=new Map();
 let failDelete=false;
 async function removeParts(init){
  if(failDelete)return new Response(null,{status:503});
  const {prefixes}=JSON.parse(init.body);
  const removed=[];
  for(const name of prefixes){
   assert.ok(objects.delete(name));
   await db.query("delete from storage.objects where bucket_id='pyplot-private' and name=$1",[name]);
   removed.push({name});
  }
  return Response.json(removed);
 }
 const beforeFetch=async({url,init})=>{
  if(!url.includes('/storage/v1/object/'))return;
  assert.equal(init.headers.Authorization,'Bearer local.service.token');
  if(init.method==='DELETE')return removeParts(init);
  const key=url.split('/pyplot-private/')[1];
  assert.ok(key.startsWith(accounts.premium+'/'));
  if(init.method==='POST'){
   if(objects.has(key))return new Response(null,{status:409});
   objects.set(key,init.body);
   await db.query("insert into storage.objects values('pyplot-private',$1,now()-interval '10 minutes')",[key]);
   return new Response(null);
  }
  return objects.has(key)?new Response(objects.get(key)):new Response(null,{status:404});
 };
 const upload=input=>publishCloudFixture(db,'premium',input,{beforeFetch});
 const store=createWorkspaceCloudStorage({enabled:true,objectParts:true,isCurrent:()=>true,hasCloudConsent:()=>true,
  publish:upload,client:{async rpc(name,{operation,input}){return {data:await rpc('premium',operation,input)};}}});
 const {blob}=await createWorkspaceFixture('Portable data');
 let revision=null;
 for(let i=0;i<4;i++){
  const saved=await store.save({workspaceId,name:'Test',blob,expectedRevision:revision});
  revision=saved.revision;
 }
 // An interrupted upload must not replace the last good revision.
 const partial={...reserve(blob.size),expectedRevision:revision};
 assert.equal((await rpc('premium','begin',partial)).status,'staged');
 const interrupted={workspaceId,revision:partial.revision};
 assert.equal((await upload(interrupted)).data.status,'incomplete');
 assert.equal((await store.describe(workspaceId)).revision,revision);
 // Leave an in-progress upload in Storage when the user deletes the workspace.
 const bytes=Buffer.from(await blob.arrayBuffer());
 const piece={...interrupted,operation:'append',part:0,body:bytes.toString('hex'),
  digest:require('node:crypto').createHash('sha256').update(bytes).digest('hex')};
 assert.equal((await upload(piece)).data.status,'staged');
 assert.equal((await cloudHistory(db,accounts.premium,workspaceId)).revisions.length,3);
 assert.equal((await rpc('owner','object-read',{workspaceId,revision})).status,'not-found');
 assert.equal((await db.query('select * from pyplot_workspace_private.payloads')).rows.length,0);
 assert.deepEqual(await (await store.read(workspaceId)).blob.arrayBuffer(),await blob.arrayBuffer());
 assert.equal((await db.query('select public.pyplot_orphan_parts()')).rows.length,1);
 const key=Array.from(objects.keys()).at(-2);
 const original=objects.get(key);
 objects.set(key,Buffer.alloc(original.length));
 await assert.rejects(store.read(workspaceId),{code:'WORKSPACE_CORRUPT'});
 objects.set(key,original);
 const other=await store.save({workspaceId:crypto.randomUUID(),name:'Keep me',blob,expectedRevision:null});
 assert.equal((await publishCloudFixture(db,'owner',{operation:'delete',workspaceId,revision},{beforeFetch})).data.status,'not-found');
 await assert.rejects(store.delete(workspaceId,first.revision),{code:'WORKSPACE_CONFLICT'});
 assert.equal(objects.size,6);
 assert.equal(await store.delete(workspaceId,revision),'deleted');
 assert.equal(objects.size,1);
 assert.equal((await db.query('select public.pyplot_orphan_parts()')).rows.length,0);
 assert.equal((await db.query('select * from pyplot_workspace_private.revisions where owner_id=$1 and workspace_id=$2',
   [accounts.premium,workspaceId])).rows.length,0);
 assert.equal((await upload(piece)).data.status,'denied');
 assert.equal((await store.read(other.workspaceId)).revision,other.revision);
 assert.equal((await cloudHistory(db,accounts.premium,workspaceId)).status,'not-found');
 failDelete=true;
 assert.equal(await store.delete(other.workspaceId,other.revision),'cleanup-pending');
 assert.equal((await rpc('premium','begin',{...reserve(50000000),workspaceId:crypto.randomUUID()})).status,'staged');
 assert.equal(objects.size,1);
 failDelete=false;
 const {default:cleanup}=await import('../netlify/functions/pyplot-object-cleanup.mjs');
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  if(url.endsWith('/pyplot_orphan_parts'))return Response.json((await db.query('select public.pyplot_orphan_parts() as path')).rows.map(row=>row.path));
  assert.equal(init.method,'DELETE');
  return removeParts(init);
 });
 const env={PYPLOT_OBJECT_CLEANUP_ENABLED:'true',SUPABASE_URL:'https://supabase.example.test',SUPABASE_SERVICE_ROLE_KEY:'test-only'};
 globalThis.Netlify={env:{get:key=>env[key]}};
 try{await cleanup();}finally{delete globalThis.Netlify;}
 assert.equal(objects.size,0);
});

test('production publisher and sweep use modern secrets only as apikey and retain legacy JWT support',async t=>{
 const {createHandler}=await import('../netlify/functions/pyplot-workspace-publish.mjs');
 const {default:cleanup}=await import('../netlify/functions/pyplot-object-cleanup.mjs');
 const env={PYPLOT_OBJECT_CLEANUP_ENABLED:'true',PYPLOT_CLOUD_PUBLISH_ENABLED:'true',
  SUPABASE_URL:'https://supabase.example.test',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'};
 globalThis.Netlify={env:{get:key=>env[key]}};
 t.after(()=>{delete globalThis.Netlify;});
 const id=crypto.randomUUID(),workspaceId=crypto.randomUUID(),revision=crypto.randomUUID();
 const path=[id,workspaceId,crypto.randomUUID(),0].join('/');
 const calls=[];
 const request=async(url,{headers})=>{
  calls.push([headers.apikey,headers.Authorization]);
  if(url.endsWith('/user'))return Response.json({id});
  if(url.endsWith('/pyplot_workspace_cloud'))return Response.json({status:'deleted',paths:[path]});
  if(url.endsWith('/pyplot_orphan_parts'))return Response.json([path]);
  return Response.json([{name:path}]);
 };
 t.mock.method(globalThis,'fetch',request);
 for(const secret of ['sb_secret_example','legacy.test.key']){
  env.SUPABASE_SERVICE_ROLE_KEY=secret;
  calls.length=0;
  const result=await createHandler({request})(new Request('https://example.test/publish',{
   method:'POST',headers:{Authorization:'Bearer test.user.token'},body:JSON.stringify({operation:'delete',workspaceId,revision})}));
  assert.deepEqual(await result.json(),{status:'deleted',cleanupPending:false});
  await cleanup();
  const user=[env.SUPABASE_PUBLISHABLE_KEY,'Bearer test.user.token'];
  const service=[secret,secret.startsWith('sb_secret_')?undefined:'Bearer '+secret];
  assert.deepEqual(calls,[user,user,service,service,service]);
 }
});
