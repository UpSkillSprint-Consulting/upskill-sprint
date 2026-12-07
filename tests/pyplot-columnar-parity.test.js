// PERF-04 / A6: the columnar registry must give exactly the results of the
// Phase 1.1 row registry (frozen reference in tests/fixtures/pyplot-reference)
// for every consumer: analysis selection, bounded ranges, numeric projection,
// previews, provenance, duplicates, metadata revisions, usage and retries.
const test=require('node:test');const assert=require('node:assert/strict');
const cur=Promise.all([import('../pyplot/core/dataset.mjs'),import('../pyplot/core/data-access.mjs'),import('../pyplot/core/worker-service.mjs')]);
const ref=Promise.all([import('./fixtures/pyplot-reference/row-registry.mjs'),import('./fixtures/pyplot-reference/row-data-access.mjs')]);
// Deterministic PRNG so failures reproduce.
function rng(seed){let s=seed>>>0;return ()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
const TYPES=['number','integer','text','boolean','date','time','datetime','duration','mixed','unknown'];
function cellFor(r,type){
 const x=r();
 if(x<0.12)return null;if(x<0.17)return '';
 const pick=r();
 if(pick<0.08)return ['a','Ünïcode ✓','=1+1','0012','  spaced '][Math.floor(r()*5)];
 if(pick<0.12)return r()<0.5;
 if(pick<0.15)return [-0,0,Number.MAX_SAFE_INTEGER,-1e308,5e-324,0.1+0.2][Math.floor(r()*6)];
 switch(type){
  case 'integer':return Math.floor(r()*2e6)-1e6;
  case 'text':return 'v'+Math.floor(r()*50);
  case 'boolean':return r()<0.5;
  case 'date':return Math.floor(r()*40000)-20000;
  case 'time':return Math.floor(r()*86400000);
  case 'datetime':return Math.floor(r()*4e12);
  case 'duration':return Math.floor(r()*1e9)-5e8;
  case 'mixed':return [1.5,'x',true,false,-0][Math.floor(r()*5)];
  default:return r()*1000-500;
 }
}
function dataset(seed,rows,width){
 const r=rng(seed),columns=Array.from({length:width},(_,j)=>({name:'C'+j,type:TYPES[Math.floor(r()*TYPES.length)],roles:[]}));
 return {name:'P'+seed,source:{kind:'manual'},columns,rows:Array.from({length:rows},()=>columns.map(c=>cellFor(r,c.type)))};
}
const opts=()=>{let i=0;return {idFactory:()=>'id-'+(++i),clock:()=>new Date('2026-12-05T00:00:00Z')};};
// Row identities differ by design (namespace:index vs per-row id); compare by index.
function byIndex(snapshot,list){const m=new Map(snapshot.rows.map((row,i)=>[row.id,i]));return list.map(id=>m.get(id));}
function normalise(result,snapshot){
 const o=JSON.parse(JSON.stringify(result,(k,v)=>v instanceof Float64Array||v instanceof Int32Array?Array.from(v,x=>Object.is(x,-0)?'-0':x):Object.is(v,-0)?'-0':v));
 const ids=x=>byIndex(snapshot,x);
 if(o.rows)o.rows=o.rows.map(r=>r.id!==undefined?{...r,id:ids([r.id])[0]}:r.rowId!==undefined?{...r,rowId:ids([r.rowId])[0],parentRowId:'p'}:r);
 if(o.rowIds)o.rowIds=ids(o.rowIds);
 if(o.exclusions)for(const k of Object.keys(o.exclusions))o.exclusions[k]=ids(o.exclusions[k]);
 for(const k of ['datasetId','id','createdAt','updatedAt'])delete o[k];
 if(o.columns)o.columns=o.columns.map(c=>c&&c.column?{...c,column:{...c.column,id:undefined}}:c&&c.id?{...c,id:undefined}:c);
 return o;
}
const outcome=(f,snap)=>{try{return {ok:normalise(f(),snap)};}catch(e){return {error:e.code};}};
test('analysis selection, ranges, numeric projection and previews equal the row registry',async()=>{
 const [[C],[{createDataAccess:CA}]]=[await cur,[await import('../pyplot/core/data-access.mjs')]];
 const [R,{createDataAccess:RA}]=await ref;
 for(let seed=1;seed<=40;seed++){
  const input=dataset(seed,1+seed*7,1+seed%9);
  const cr=new C.DatasetRegistry(opts()),rr=new R.DatasetRegistry(opts());
  const cd=cr.register(input),rd=rr.register(input);
  assert.equal(cd.rowCount,rd.rowCount);assert.deepEqual({...cr.usage,bytes:undefined},{...rr.usage,bytes:undefined});
  // Every cell, including -0 and type-incompatible values, is preserved.
  for(let i=0;i<rd.rowCount;i++)for(let j=0;j<rd.columnCount;j++)assert.ok(Object.is(cd.rows[i].values[j],rd.rows[i].values[j]),'seed '+seed+' cell '+i+','+j);
  const ca=CA(cr),ra=RA(rr),r=rng(seed*31);
  for(let q=0;q<12;q++){
   const k=1+Math.floor(r()*cd.columnCount),pick=[...cd.columns.keys()].sort(()=>r()-0.5).slice(0,k);
   const policies={missingPolicy:['preserve','listwise'][q%2],blankPolicy:['preserve','exclude','error'][q%3],invalidPolicy:['preserve','exclude','error'][(q+1)%3]};
   const cReq={datasetId:cd.id,version:1,columnIds:pick.map(j=>cd.columns[j].id),...policies},rReq={datasetId:rd.id,version:1,columnIds:pick.map(j=>rd.columns[j].id),...policies};
   assert.deepEqual(outcome(()=>C.selectAnalysisData(cr,cReq),cd),outcome(()=>R.selectAnalysisData(rr,rReq),rd),'analysis seed '+seed+' q '+q);
   const off=Math.floor(r()*cd.rowCount),lim=1+Math.floor(r()*50);
   assert.deepEqual(outcome(()=>ca.range({...cReq,offset:off,limit:lim}),cd),outcome(()=>ra.range({...rReq,offset:off,limit:lim}),rd),'range seed '+seed);
   const np={...cReq,missingPolicy:'listwise',blankPolicy:'exclude',invalidPolicy:q%2?'exclude':'error'},rnp={...rReq,missingPolicy:'listwise',blankPolicy:'exclude',invalidPolicy:q%2?'exclude':'error'};
   assert.deepEqual(outcome(()=>ca.projectNumeric(np),cd),outcome(()=>ra.projectNumeric(rnp),rd),'projection seed '+seed);
  }
  const pv=(snap,list)=>list.map(row=>({index:byIndex(snap,[row.id])[0],values:row.values.map(v=>Object.is(v,-0)?'-0':v)}));
  assert.deepEqual(pv(cd,cd.rows.slice(2,9)),pv(rd,rd.rows.slice(2,9)));
 }
});
test('duplicates, revisions, provenance and retry comparison equal the row registry',async()=>{
 const [[C]]=[await cur];const [R]=await ref;
 for(let seed=50;seed<60;seed++){
  const input=dataset(seed,25,4);
  const cr=new C.DatasetRegistry(opts()),rr=new R.DatasetRegistry(opts());
  const cd=cr.register(input),rd=rr.register(input);
  const c2=cr.duplicate(cd.id,'Copy'),r2=rr.duplicate(rd.id,'Copy');
  assert.equal(c2.operation,r2.operation);assert.notEqual(c2.rows[0].id,cd.rows[0].id);
  for(let i=0;i<cd.rowCount;i++)assert.deepEqual(c2.rows[i].values.map(String),r2.rows[i].values.map(String));
  const cp=cr.provenance(c2.id,1,3,5),rp=rr.provenance(r2.id,1,3,5);
  assert.deepEqual(cp.rows.map(x=>x.parentRowIndex),rp.rows.map(x=>x.parentRowIndex));
  assert.deepEqual(cp.rows.map(x=>[byIndex(c2,[x.rowId])[0],byIndex(cd,[x.parentRowId])[0]]),rp.rows.map(x=>[byIndex(r2,[x.rowId])[0],byIndex(rd,[x.parentRowId])[0]]));
  const cv=cr.revise(cd.id,1,{name:'Renamed'}),rv=rr.revise(rd.id,1,{name:'Renamed'});
  assert.equal(cv.rows,cd.rows,'revisions share cell storage');assert.equal(cv.name,rv.name);
  assert.equal(C.matchesRegistration(cd,input),R.matchesRegistration(rd,input));
  const changed={...input,rows:input.rows.map((row,i)=>i===3?row.map((v,j)=>j===0?(v===1?2:1):v):row)};
  assert.equal(C.matchesRegistration(cd,changed),R.matchesRegistration(rd,changed));
  assert.equal(C.matchesRegistration(cd,changed),false);
 }
});
test('worker preview and registration ledger behave as before',async()=>{
 const [[,,{createWorkerService}]]=[await cur];
 const d=createWorkerService(opts()),input=dataset(7,30,3);
 const s=d('register',{input,registrationKey:'k'.repeat(20)});
 assert.equal(d('register',{input,registrationKey:'k'.repeat(20)}).id,s.id);
 assert.throws(()=>d('register',{input:{...input,rows:input.rows.map(r=>r.map(()=>1))},registrationKey:'k'.repeat(20)}),e=>e.code==='REGISTRATION_CONFLICT');
 const p=d('preview',{id:s.id,version:1,offset:5,limit:4});assert.equal(p.rows.length,4);assert.deepEqual(p.rows[0].values,input.rows[5].map(v=>v));
});
test('XS-16 rollbackRegistration deletes the dataset and frees the key; it is not a public operation',async()=>{
 const [[,,{createWorkerService}]]=[await cur];const fs=require('node:fs');
 const d=createWorkerService(opts()),input=dataset(9,5,2),key='r'.repeat(20);
 const s=d('register',{input,registrationKey:key});
 assert.throws(()=>d('rollbackRegistration',{registrationKey:key,id:'other'}),e=>e.code==='INVALID_OPERATION');
 d('rollbackRegistration',{registrationKey:key,id:s.id});
 assert.equal(d('registrationStatus',{registrationKey:key}).status,'not-found');assert.equal(d('list').datasets.length,0);
 assert.notEqual(d('register',{input,registrationKey:key}).id,s.id,'a retry registers again');
 assert.doesNotMatch(fs.readFileSync(require('node:path').join(__dirname,'..','pyplot','core','workspace-operations.mjs'),'utf8'),/rollbackRegistration/);
});
