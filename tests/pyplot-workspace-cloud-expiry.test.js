const assert=require('node:assert/strict');
const {createHash,randomUUID}=require('node:crypto');
const {test}=require('node:test');

const hash=bytes=>createHash('sha256').update(bytes).digest();

// A top-level statement keeps its start timestamp across a sleep, just as
// an RPC keeps that timestamp while waiting for the per-owner advisory lock.
// Run the expiry and mutation in one statement without racing Node timers.
async function afterGrantDeadline(db,fixture,role,call){
 assert.ok(['authenticated','service_role'].includes(role));
 await db.query("select set_config('pyplot.expiry_fixture',$1,false)",[JSON.stringify(fixture)]);
 await db.exec(`
  do $$
  declare
   fixture jsonb := current_setting('pyplot.expiry_fixture')::jsonb;
   owner uuid := (fixture->>'actor')::uuid;
   deadline timestamptz := clock_timestamp()+interval '50 milliseconds';
   result jsonb;
  begin
   update public.user_access_grants set expires_at=deadline where user_id=owner;
   perform set_config('request.jwt.claim.sub',owner::text,true);
   perform pg_sleep_until(deadline+interval '1 millisecond');
   if not (statement_timestamp()<deadline and clock_timestamp()>=deadline) then
    raise exception 'The fixture must cross the grant deadline inside one statement';
   end if;
   set local role ${role};
   result := ${call};
   reset role;
   perform set_config('pyplot.expiry_result',result::text,false);
   update public.user_access_grants set expires_at=null where user_id=owner;
  end;
  $$;
 `);
 return (await db.query("select current_setting('pyplot.expiry_result')::jsonb as result")).rows[0].result;
}

test('a grant deadline crossed inside one statement prevents certification and commit',async()=>{
 const {cloudAccounts,cloudAttest,cloudRpc,createIsolatedCloudDatabase,createWorkspaceFixture,publishCloudFixture}
  =await import('../scripts/pyplot-fixtures/workspace-cloud-database.mjs');
 const db=await createIsolatedCloudDatabase();
 try{
  const actor=cloudAccounts.owner,workspaceId=randomUUID(),first=randomUUID(),revision=randomUUID();
  await db.exec('update pyplot_workspace_private.activation set enabled=true');
  const {blob}=await createWorkspaceFixture('Synthetic grant deadline');
  const bytes=Buffer.from(await blob.arrayBuffer()),leaf=hash(bytes);
  const digest=hash(Buffer.concat([Buffer.alloc(32),leaf])).toString('hex');
  async function stage(revision,expectedRevision){
   const target={workspaceId,revision};
   const begun=await cloudRpc(db,actor,'begin',{...target,expectedRevision,name:'Grant deadline fixture',
    formatVersion:1,bytes:bytes.length,digest,consent:true});
   assert.equal(begun.status,'staged');
   assert.equal((await cloudRpc(db,actor,'append',{...target,part:0,body:bytes.toString('hex'),digest:leaf.toString('hex')})).status,'staged');
   return cloudRpc(db,actor,'validate-read',target);
  }
  await stage(first,null);
  assert.equal((await publishCloudFixture(db,'owner',{workspaceId,revision:first})).data.status,'ready');
  const next=await stage(revision,first);
  assert.equal(next.status,'staged');
  const target={workspaceId,revision},certificate={actor,workspace:workspaceId,revision,stage:next.stageId,digest};
  const delayedCertification=await afterGrantDeadline(db,certificate,'service_role',
   `public.pyplot_workspace_cloud_attest(owner,(fixture->>'workspace')::uuid,(fixture->>'revision')::uuid,
    (fixture->>'stage')::uuid,fixture->>'digest')`);
  assert.deepEqual(delayedCertification,{status:'denied'});
  assert.deepEqual(await cloudRpc(db,actor,'commit',target),{status:'validation-required'});
  assert.deepEqual(await cloudAttest(db,certificate),{status:'validated'});
  const delayedCommit=await afterGrantDeadline(db,{actor,target},'authenticated',
   `public.pyplot_workspace_cloud('commit',fixture->'target')`);
  assert.deepEqual(delayedCommit,{status:'denied'});
  assert.equal((await cloudRpc(db,actor,'describe',{workspaceId})).revision,first);
  assert.deepEqual(await cloudRpc(db,actor,'describe',target),{status:'not-found'});
  assert.equal((await cloudRpc(db,actor,'read',{workspaceId,revision:first,part:0})).body,bytes.toString('hex'));
  assert.equal((await cloudRpc(db,actor,'commit',target)).revision,revision);
 }finally{
  await db.close();
 }
});
