// "People with access": who may read the lists and what is in them. Real migrations on a real Postgres engine.
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync,readdirSync}=require('node:fs');
const {join}=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const root=join(__dirname,'..'),read=name=>readFileSync(join(root,name),'utf8');
const ids=Object.fromEntries(['owner','admin','learner','other','ended','former','banned'].map((name,i)=>[name,'00000000-0000-4000-b000-00000000000'+(i+1)]));
let db;
async function as(user,sql,args=[],role='authenticated'){
 await db.exec('set role '+role);await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user??'']);
 try{return (await db.query(sql,args)).rows[0].data;}finally{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub','',false)");}
}
const exams=(user,find=null,key=null,offset=0)=>as(user,'select public.admin_list_exam_access($1,$2,$3) as data',[find,key,offset]);
const tools=(user,find=null,key=null,offset=0)=>as(user,'select public.admin_list_tool_access($1,$2,$3) as data',[find,key,offset]);
const levels=(user,find=null,offset=0)=>as(user,'select public.owner_list_access($1,$2) as data',[find,offset]);
before(async()=>{
 db=new PGlite();
 await db.exec(`create role anon; create role authenticated; create schema auth;
  create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,banned_until timestamptz);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  grant usage on schema auth to anon,authenticated;`);
 const owner=read('supabase/owner-access-admin.sql').match(/lower\(email\)='([^']+)'/)[1];
 for(const [name,id] of Object.entries(ids))await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,name==='owner'?owner:name+'@People.invalid']);
 await db.exec(read('supabase/access-levels.sql'));await db.exec(read('supabase/owner-access-admin.sql'));
 for(const suffix of ['_exam_access_foundation.sql','_exam_access_admin.sql','_exam_access_directory.sql','_tool_access.sql','_exam_access_active_accounts.sql','_tool_access_pyplot.sql','_admin_access_lists.sql','_owner_access_list.sql'])
  await db.exec(read('supabase/migrations/'+readdirSync(join(root,'supabase/migrations')).find(name=>name.endsWith(suffix))));
 await db.query("insert into public.user_access_grants(user_id,access_key) values($1,'administrator'),($2,'administrator'),($3,'administrator'),($4,'premium'),($5,'registered')",[ids.owner,ids.admin,ids.banned,ids.other,ids.learner]);
 await db.query("insert into public.user_access_grants(user_id,access_key,granted_at,expires_at) values($1,'special',now()-interval '2 days',now()-interval '1 day')",[ids.ended]);
 await db.query("update auth.users set banned_until=now()+interval '1 day' where id=$1",[ids.banned]);
 for(const [table,column,key] of [['user_exam_grants','exam_key','cssbb'],['user_tool_grants','tool_key','pyplot']]){
  await db.query(`insert into public.${table}(user_id,${column}) values($1,$2)`,[ids.learner,key]);
  await db.query(`insert into public.${table}(user_id,${column},granted_at,expires_at) values($1,$2,now()-interval '2 days',now()-interval '1 day')`,[ids.ended,key]);
  await db.query(`insert into public.${table}(user_id,${column}) values($1,$2)`,[ids.former,key]);
  await db.query(`update public.${table} set status='revoked',revoked_at=now() where user_id=$1`,[ids.former]);
 }
 await db.query("insert into public.user_tool_grants(user_id,tool_key) values($1,'material_checker')",[ids.other]);
});
after(async()=>{await db?.close();});
test('only live administrators can list grants, and only the owner can list membership levels',async()=>{
 for(const user of [ids.learner,ids.other,ids.ended,ids.banned,null]){
  await assert.rejects(exams(user),{code:'42501'});await assert.rejects(tools(user),{code:'42501'});await assert.rejects(levels(user),{code:'42501'});
 }
 await assert.rejects(levels(ids.admin),{code:'42501'},'an administrator is not the owner');
 for(const sql of ['select public.admin_list_exam_access() as data','select public.admin_list_tool_access() as data','select public.owner_list_access() as data',
  'select exam_access_private.list_exam_access(null,null,0) as data','select tool_access_private.list_tool_access(null,null,0) as data','select access_private.list_access(null,0) as data'])
  await assert.rejects(as(null,sql,[],'anon'),{code:'42501'});
 for(const sql of ['select exam_access_private.list_exam_access(null,null,0) as data','select tool_access_private.list_tool_access(null,null,0) as data','select access_private.list_access(null,0) as data'])
  await assert.rejects(as(ids.learner,sql),{code:'42501'},'the private function checks for itself');
});
test('the lists hold people with a grant, current ones first, and nobody else',async()=>{
 for(const list of [await exams(ids.admin),await tools(ids.admin,null,'pyplot')]){
  assert.deepEqual(list.people.map(row=>[row.email,row.access_status]),[['learner@People.invalid','granted'],['ended@People.invalid','expired'],['former@People.invalid','revoked']]);
  assert.equal(list.total,3);assert.deepEqual(Object.keys(list.people[0]).sort(),['access_status','badge','email','expires_at',list.people[0].exam_key?'exam_key':'tool_key','user_id'].sort());
 }
 const engineering=await tools(ids.admin);assert.deepEqual(engineering.people.map(row=>row.tool_key),['material_checker'],'PyPlot has its own page');
 assert.deepEqual(engineering.items.map(item=>item.key),['material_checker','material_lookup','steel_explorer']);
 const accounts=await levels(ids.owner);assert.equal(accounts.total,5,'Registered accounts are not listed');
 assert.equal(accounts.people.at(-1).access_status,'expired');assert.deepEqual(accounts.people.filter(row=>row.is_owner).map(row=>row.user_id),[ids.owner]);
});
test('finding by part of an email, by exam and by page',async()=>{
 assert.deepEqual((await exams(ids.admin,' LEARN ')).people.map(row=>row.user_id),[ids.learner]);
 assert.equal((await exams(ids.admin,'%')).total,0,'wildcards are ordinary characters');
 assert.equal((await exams(ids.admin,null,'pmp')).total,0);assert.equal((await exams(ids.admin,null,'cssbb')).total,3);
 const page=await exams(ids.admin,null,null,2);assert.equal(page.total,3);assert.deepEqual(page.people.map(row=>row.user_id),[ids.former]);
 assert.deepEqual((await levels(ids.owner,'other@')).people.map(row=>row.level),['premium']);
 for(const bad of [()=>exams(ids.admin,null,null,-1),()=>exams(ids.admin,'x'.repeat(255)),()=>tools(ids.admin,null,null,-1),()=>levels(ids.owner,null,-1)])await assert.rejects(bad(),{code:'22023'});
});
