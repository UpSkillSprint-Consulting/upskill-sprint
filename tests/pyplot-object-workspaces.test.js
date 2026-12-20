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
 const beforeFetch=async({url,init})=>{
  if(!url.includes('/storage/v1/object/'))return;
  assert.equal(init.headers.Authorization,'Bearer local.service.token');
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
 await rpc('premium','abort',interrupted);
 assert.equal((await cloudHistory(db,accounts.premium,workspaceId)).revisions.length,3);
 assert.equal((await rpc('owner','object-read',{workspaceId,revision})).status,'not-found');
 assert.equal((await db.query('select * from pyplot_workspace_private.payloads')).rows.length,0);
 assert.deepEqual(await (await store.read(workspaceId)).blob.arrayBuffer(),await blob.arrayBuffer());
 assert.equal((await db.query('select public.pyplot_orphan_parts()')).rows.length,1);
 const key=Array.from(objects.keys()).at(-1);
 const original=objects.get(key);
 objects.set(key,Buffer.alloc(original.length));
 await assert.rejects(store.read(workspaceId),{code:'WORKSPACE_CORRUPT'});
 objects.set(key,original);
 assert.equal(await store.delete(workspaceId,revision),'deleted');
 assert.equal((await db.query('select public.pyplot_orphan_parts()')).rows.length,4);
});
