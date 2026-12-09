import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

export const cloudAccounts=Object.freeze({
 owner:'00000000-0000-4000-a000-000000000001',
 other:'00000000-0000-4000-a000-000000000002',
 premium:'00000000-0000-4000-a000-000000000003',
 expired:'00000000-0000-4000-a000-000000000004',
 banned:'00000000-0000-4000-a000-000000000005',
 registered:'00000000-0000-4000-a000-000000000006'
});
const source=path=>readFileSync(new URL(path,import.meta.url),'utf8');

export async function createIsolatedCloudDatabase(){
 const db=new PGlite();
 try{
  await db.exec(`create role anon; create role authenticated; create schema auth;
   create table auth.users(id uuid primary key,email_confirmed_at timestamptz,banned_until timestamptz);
   create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
   grant usage on schema auth to anon,authenticated;`);
  await db.exec(source('../../supabase/access-levels.sql'));
  await db.exec(source('../../supabase/migrations/20261207190000_pyplot_workspace_cloud.sql'));
  for(const id of Object.values(cloudAccounts))await db.query('insert into auth.users(id,email_confirmed_at) values($1,now())',[id]);
  const {owner,other,premium,expired,banned}=cloudAccounts;
  await db.query(`insert into public.user_access_grants(user_id,access_key) values($1,'administrator'),($2,'administrator'),
   ($3,'premium'),($4,'administrator'),($5,'administrator')`,[owner,other,premium,expired,banned]);
  await db.query(`update public.user_access_grants set granted_at=now()-interval '2 days',expires_at=now()-interval '1 day' where user_id=$1`,[expired]);
  await db.query(`update auth.users set banned_until=now()+interval '1 day' where id=$1`,[banned]);
 }catch(error){await db.close();throw error;}
 return db;
}

export async function asCloudAccount(db,id,callback,role='authenticated'){
 if(!['anon','authenticated'].includes(role))throw Error('Unsupported test role');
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

export async function createWorkspaceFixture(name,rows=1){
 const {createWorkerService}=await import('../../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 worker('register',{input:{name,source:{kind:'sample'},columns:[{name:'Observation',type:'number'},{name:'Region',type:'text'}],
  rows:Array.from({length:rows},(_,i)=>[i===0?-0:i/8,'Region '+(i%17)])}});
 return worker('workspacePersistence',{action:'capture',confirmed:true});
}
