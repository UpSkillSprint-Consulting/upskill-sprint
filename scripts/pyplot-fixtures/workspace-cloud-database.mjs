import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {createHandler} from '../../netlify/functions/pyplot-workspace-publish.mjs';

export const cloudAccounts=Object.freeze({
 owner:'00000000-0000-4000-a000-000000000001',
 other:'00000000-0000-4000-a000-000000000002',
 premium:'00000000-0000-4000-a000-000000000003',
 expired:'00000000-0000-4000-a000-000000000004',
 banned:'00000000-0000-4000-a000-000000000005',
 registered:'00000000-0000-4000-a000-000000000006',
 nonPilot:'00000000-0000-4000-a000-000000000007'
});
const source=path=>readFileSync(new URL(path,import.meta.url),'utf8');

export async function createIsolatedCloudDatabase(){
 const db=new PGlite();
 try{
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
   create table auth.users(id uuid primary key,email_confirmed_at timestamptz,banned_until timestamptz);
   create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
   grant usage on schema auth to anon,authenticated;`);
  await db.exec(source('../../supabase/access-levels.sql'));
  await db.exec(source('../../supabase/migrations/20261207190000_pyplot_workspace_cloud.sql'));
  await db.exec(source('../../supabase/migrations/20261210180000_pyplot_workspace_cloud_history.sql'));
  await db.exec(source('../../supabase/migrations/20261217220000_pyplot_cloud_pilot_enrollment.sql'));
  for(const id of Object.values(cloudAccounts))await db.query('insert into auth.users(id,email_confirmed_at) values($1,now())',[id]);
  const {owner,other,premium,expired,banned,nonPilot}=cloudAccounts;
  await db.query(`insert into public.user_access_grants(user_id,access_key) values($1,'administrator'),($2,'administrator'),
   ($3,'premium'),($4,'administrator'),($5,'administrator'),($6,'administrator')`,[owner,other,premium,expired,banned,nonPilot]);
  await db.query(`insert into pyplot_workspace_private.pilot_enrollment(user_id,expires_at)
   select id,now()+interval '1 day' from auth.users where id<>$1`,[nonPilot]);
  await db.query(`update public.user_access_grants set granted_at=now()-interval '2 days',expires_at=now()-interval '1 day' where user_id=$1`,[expired]);
  await db.query(`update auth.users set banned_until=now()+interval '1 day' where id=$1`,[banned]);
 }catch(error){await db.close();throw error;}
 return db;
}

export async function asCloudAccount(db,id,callback,role='authenticated'){
 if(!['anon','authenticated','service_role'].includes(role))throw Error('Unsupported test role');
 await db.exec('set role '+role);
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id??'']);
 try{return await callback();}
 finally{
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub','',false)");
 }
}

export async function cloudRpc(db,id,operation,input={},role){
 return asCloudAccount(db,id,async()=>(await db.query('select public.pyplot_workspace_cloud($1,$2::jsonb) as data',
  [operation,JSON.stringify(input)])).rows[0].data,role);
}

export async function cloudHistory(db,id,workspace,role){
 return asCloudAccount(db,id,async()=>(await db.query('select public.pyplot_workspace_cloud_history($1) as data',
  [workspace])).rows[0].data,role);
}

export async function createWorkspaceFixture(name,rows=1){
 const {createWorkerService}=await import('../../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 worker('register',{input:{name,source:{kind:'sample'},columns:[{name:'Observation',type:'number'},{name:'Region',type:'text'}],
  rows:Array.from({length:rows},(_,i)=>[i===0?-0:i/8,'Region '+(i%17)])}});
 return worker('workspacePersistence',{action:'capture',confirmed:true});
}

const testSettings={url:'https://supabase.example.test',key:'test-publishable-key',serviceKey:'local.service.token'};
export async function cloudAttest(db,input,role='service_role'){
 return asCloudAccount(db,null,async()=>(await db.query(
  'select public.pyplot_workspace_cloud_attest($1,$2,$3,$4,$5) as data',
  [input.actor,input.workspace,input.revision,input.stage,input.digest])).rows[0].data,role);
}

export async function cloudStage(db,input,role='service_role'){
 return asCloudAccount(db,null,async()=>(await db.query(
  'select public.pyplot_workspace_cloud_stage($1,$2,$3,$4,$5) as data',
  [input.actor,input.workspace,input.revision,input.stage,input.part_offset])).rows[0].data,role);
}

export function isolatedCloudPublisher(db,{beforeFetch}={}){
 return createHandler({getSettings:()=>testSettings,async request(url,init){
  const token=init.headers.Authorization?.slice(7);
  const account=Object.keys(cloudAccounts).find(key=>token==='local.'+key+'.token');
  const actor=cloudAccounts[account];
  const override=await beforeFetch?.({url,init,actor});
  if(override)return override;
  if(url.endsWith('/auth/v1/user'))return actor?Response.json({id:actor}):Response.json({}, {status:401});
  const input=JSON.parse(init.body);
  if(url.endsWith('/pyplot_workspace_cloud_stage')&&token===testSettings.serviceKey&&init.headers.apikey===testSettings.serviceKey)
   return Response.json(await cloudStage(db,input));
  if(url.endsWith('/pyplot_workspace_cloud_attest')&&token===testSettings.serviceKey&&init.headers.apikey===testSettings.serviceKey)
   return Response.json(await cloudAttest(db,input));
  if(url.endsWith('/pyplot_workspace_cloud')&&actor&&init.headers.apikey===testSettings.key)
   return Response.json(await cloudRpc(db,actor,input.operation,input.input));
  return Response.json({}, {status:403});
 }});
}

export async function publishCloudFixture(db,account,input,options){
 const token='local.'+account+'.token';
 const reply=await isolatedCloudPublisher(db,options)(new Request('http://localhost/pyplot-workspace-publish',{
  method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(input)
 }));
 return reply.ok?{data:await reply.json()}:{status:reply.status,error:{}};
}
