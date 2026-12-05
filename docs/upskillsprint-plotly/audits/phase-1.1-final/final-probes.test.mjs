// Final merge-readiness probes for PR #437 head 8b5a1fa.
// Each test asserts the behaviour observed at that head. A test named
// "DEFECT" passing means the defect was reproduced.
import {test} from 'node:test';
import assert from 'node:assert/strict';
const R=(process.env.PYPLOT_ROOT??'/home/claude/upskillsprint-consulting/upskill-sprint')+'/pyplot/core/';
const core=await import(R+'dataset.mjs');
const {createWorkerService,handleMessage}=await import(R+'worker-service.mjs');
const {WorkspaceSession}=await import(R+'session.mjs');
const {bindWorkspace}=await import(R+'workspace-binding.mjs');
const {DatasetWorkerClient}=await import(R+'worker-client.mjs');
const {createDataAccess}=await import(R+'data-access.mjs');
const T=await import(R+'temporal.mjs');
const {DatasetRegistry,selectAnalysisData,classifyCell}=core;
const ds=(rows,cols=[{name:'X',type:'number'},{name:'Y',type:'number'}])=>({name:'T',source:{kind:'manual'},columns:cols,rows});
const tick=ms=>new Promise(r=>setTimeout(r,ms));

// ---------- harness: async worker built on the real worker service ----------
function asyncWorker(delayMs,{crashOn}={}){
  const svc=createWorkerService();const L={};
  return {addEventListener:(k,f)=>L[k]=f,terminate(){this.terminated=true},
    postMessage(m){
      if(crashOn===m.operation){setTimeout(()=>L.error?.(new Error('crash')),delayMs);return;}
      const reply=handleMessage(svc,structuredClone(m));setTimeout(()=>L.message?.({data:structuredClone(reply)}),delayMs)}};
}
function target(){const L=new Map();return {visibilityState:'visible',addEventListener(k,f){L.set(k,f)},removeEventListener(k){L.delete(k)},emit(k){L.get(k)?.()}}}
async function harness({delayMs=40,verify,crashOn,timeoutMs}={}){
  let user={id:'admin'};let role='administrator';let rpc=0;
  const session=new WorkspaceSession({verify:verify??(async()=>{rpc++;await tick(15);return {data:role}}),
    workerFactory:o=>new DatasetWorkerClient({...o,timeoutMs:timeoutMs??30000,workerFactory:()=>asyncWorker(delayMs,{crashOn})})});
  const listeners=[];const auth={getUser:()=>user,onChange:f=>{listeners.push(f);f(user)}};
  const win=target(),doc=target();
  const binding=bindWorkspace({auth,session,document:doc,window:win,intervalMs:1e9});
  await tick(40);
  return {binding,session,win,setRole:r=>role=r,setUser:u=>{user=u;listeners.forEach(f=>f(u))},rpc:()=>rpc};
}

// ================= Original lifecycle findings (P1-02, P2-14) =================
test('RESOLVED P1-02: focus during in-flight register resolves once and creates one dataset',async()=>{
  const h=await harness();
  try{
    const p=h.binding.request('register',{input:ds([[1,2]])});
    await tick(30);h.win.emit('focus');
    const d=await p;assert.equal(d.version,1);
    await tick(40);
    assert.equal((await h.binding.request('list')).datasets.length,1);
  }finally{h.binding.dispose()}
});
test('RESOLVED P1-02: role loss during an in-flight request still rejects and revokes',async()=>{
  const h=await harness();
  try{
    const p=h.binding.request('list');await tick(25);h.setRole('registered');h.win.emit('focus');
    await assert.rejects(p,e=>['STALE_SESSION','ACCESS_DENIED'].includes(e.code));
    await tick(40);assert.equal(h.session.state,'denied');
  }finally{h.binding.dispose()}
});
test('RESOLVED P1-02: logout during in-flight register rejects; new login sees an empty workspace',async()=>{
  const h=await harness();
  try{
    const p=h.binding.request('register',{input:ds([[1,2]])});await tick(20);h.setUser(null);
    await assert.rejects(p,e=>e.code==='STALE_SESSION');
    assert.equal(h.session.state,'signed-out');
    h.setUser({id:'admin'});await tick(60);
    assert.equal((await h.binding.request('list')).datasets.length,0);
  }finally{h.binding.dispose()}
});
test('BY DESIGN: overlapping requests: second gets WORKER_BUSY, first succeeds',async()=>{
  const h=await harness();
  try{
    const a=h.binding.request('list');const b=h.binding.request('list');
    const s=await Promise.allSettled([a,b]);
    assert.equal(s[0].status,'fulfilled');assert.equal(s[1].reason.code,'WORKER_BUSY');
  }finally{h.binding.dispose()}
});
test('RESOLVED P2-14: worker crash publishes worker-lost, never silently recreates a workspace',async()=>{
  const h=await harness({crashOn:'register'});
  try{
    await assert.rejects(h.binding.request('register',{input:ds([[1,2]])}),e=>e.code==='WORKER_LOST');
    assert.equal(h.session.state,'worker-lost');
    h.win.emit('focus');await tick(60);
    assert.equal(h.session.state,'worker-lost');
    await assert.rejects(h.binding.request('list'),e=>e.code==='WORKER_LOST');
  }finally{h.binding.dispose()}
});
test('RESOLVED P2-14: worker timeout is reported as WORKER_LOST',async()=>{
  const h=await harness({delayMs:200,timeoutMs:50});
  try{
    await assert.rejects(h.binding.request('list'),e=>e.code==='WORKER_LOST');
    assert.equal(h.session.state,'worker-lost');
  }finally{h.binding.dispose()}
});
test('OPEN P2-05: every operation still costs one role RPC',async()=>{
  const h=await harness({delayMs:0});
  try{const before=h.rpc();for(let i=0;i<10;i++)await h.binding.request('list');assert.equal(h.rpc()-before,10);}
  finally{h.binding.dispose()}
});

// ================= New lifecycle defects =================
test('DEFECT N-03: a request issued right after a window focus event is rejected with REVALIDATING',async()=>{
  const h=await harness();
  try{
    h.win.emit('focus');                         // e.g. clicking back into the browser window
    await assert.rejects(h.binding.request('list'),e=>e.code==='REVALIDATING');
    await tick(60);
    assert.equal((await h.binding.request('list')).datasets.length,0); // works once the check ends
  }finally{h.binding.dispose()}
});
test('DEFECT N-04: one transient verification failure during a routine re-check destroys the workspace and its data',async()=>{
  let fail=false;
  const h=await harness({verify:async()=>{await tick(5);if(fail)throw new Error('network');return {data:'administrator'}}});
  try{
    await h.binding.request('register',{input:ds([[1,2]])});
    fail=true;h.win.emit('focus');await tick(30);
    assert.equal(h.session.state,'unavailable');
    fail=false;h.win.emit('focus');await tick(80);
    assert.equal(h.session.state,'ready');
    assert.equal((await h.binding.request('list')).datasets.length,0);   // dataset gone after a blip
  }finally{h.binding.dispose()}
});

// ================= Keyed registration retry =================
test('VERIFY: keyed retry returns the original dataset, constructs nothing, generates no IDs',async()=>{
  let ids=0;const svc=createWorkerService({idFactory:()=>'id-'+(++ids)});
  const key='final_audit_key_0001';
  const a=svc('register',{input:ds([[1,2],[3,4]]),registrationKey:key});const before=ids;
  const b=svc('register',{input:ds([[1,2],[3,4]]),registrationKey:key});
  assert.deepEqual(b,a);assert.equal(ids,before);
  assert.equal(svc('list').datasets.length,1);
  assert.equal(svc('list').usage.cells,4);
});
test('VERIFY: keyed retry through session + async worker after a focus re-check',async()=>{
  const h=await harness();
  try{
    const args={input:ds([[1,2]]),registrationKey:'final_audit_key_0002'};
    const p=h.binding.request('register',args);await tick(30);h.win.emit('focus');
    const a=await p;await tick(40);const b=await h.binding.request('register',args);
    assert.equal(a.id,b.id);assert.equal((await h.binding.request('list')).datasets.length,1);
  }finally{h.binding.dispose()}
});
test('VERIFY: retry conflicts — changed cell, -0 vs 0, changed type, changed level order, changed source',()=>{
  const svc=createWorkerService();const key='final_audit_key_0003';
  const base={name:'T',source:{kind:'csv',filename:'a.csv'},columns:[{name:'X',type:'number',levels:[1,2]},{name:'Y',type:'number'}],rows:[[0,2]]};
  svc('register',{input:base,registrationKey:key});
  const variants=[{...base,rows:[[-0,2]]},{...base,rows:[[0,3]]},{...base,columns:[{...base.columns[0],type:'integer'},base.columns[1]]},
    {...base,columns:[{...base.columns[0],levels:[2,1]},base.columns[1]]},{...base,source:{kind:'csv',filename:'b.csv'}},{...base,name:'U'}];
  for(const v of variants)assert.throws(()=>svc('register',{input:v,registrationKey:key}),e=>e.code==='REGISTRATION_CONFLICT');
  assert.equal(svc('list').datasets.length,1);
});
test('OBSERVATION: retry with a ragged row reports ROW_WIDTH, not REGISTRATION_CONFLICT',()=>{
  const svc=createWorkerService();const key='final_audit_key_0004';
  svc('register',{input:ds([[1,2]]),registrationKey:key});
  assert.throws(()=>svc('register',{input:ds([[1]]),registrationKey:key}),e=>e.code==='ROW_WIDTH');
});
test('OBSERVATION: replay after revision returns version-1 summary while latest is version 2',()=>{
  const svc=createWorkerService();const key='final_audit_key_0005';
  const a=svc('register',{input:ds([[1,2]]),registrationKey:key});svc('revise',{id:a.id,version:1,patch:{name:'New'}});
  const b=svc('register',{input:ds([[1,2]]),registrationKey:key});
  assert.equal(b.version,1);assert.equal(svc('list').datasets[0].version,2);
});
test('BY DESIGN: unkeyed retries still create a second dataset',()=>{
  const svc=createWorkerService();svc('register',{input:ds([[1,2]])});svc('register',{input:ds([[1,2]])});
  assert.equal(svc('list').datasets.length,2);
});

// ================= Structural metadata budgets =================
test('RESOLVED P2-03b: oversized metadata is rejected and nothing is held',()=>{
  const r=new DatasetRegistry();const big='x'.repeat(5_000_000);
  for(const input of [{...ds([[1,2]]),name:big},{...ds([[1,2]]),source:{kind:'csv',filename:big}},
    ds([[1]],[{name:big}]),ds([[1]],[{name:'A',unit:big}]),ds([[1]],[{name:'A',levels:[big]}])])
    assert.throws(()=>r.register(input),e=>e.code==='DATASET_LIMIT');
  assert.equal(r.usage.datasets,0);assert.equal(r.usage.metadataUnits,0);
});
test('VERIFY: 2,000 columns with 4,096-char names exceed the per-dataset metadata budget',()=>{
  const r=new DatasetRegistry();
  const cols=Array.from({length:2000},(_,i)=>({name:String(i).padEnd(4096,'x')}));
  assert.throws(()=>r.register(ds([Array(2000).fill(1)],cols)),e=>e.code==='DATASET_LIMIT');
});
test('VERIFY: workspace metadata budget across datasets and version history is atomic',()=>{
  const r=new DatasetRegistry({workspaceLimits:{metadataUnits:20000}});
  const name='n'.repeat(4000);const d=r.register({...ds([[1,2]]),name});
  let v=d.version;let err;
  for(let i=0;i<10&&!err;i++){try{v=r.revise(d.id,v,{name:name.slice(0,3999-i)}).version}catch(e){err=e}}
  assert.equal(err?.code,'WORKSPACE_LIMIT');
  const used=r.usage.metadataUnits;assert.ok(used<=20000);
  assert.equal(r.get(d.id).version,v);
});
test('OBSERVATION: generated row IDs are not charged to any budget (structural, not user-controlled)',()=>{
  const r=new DatasetRegistry();r.register(ds(Array.from({length:1000},(_,i)=>[i,i])));
  const u1=r.usage.metadataUnits;r.register(ds(Array.from({length:100000},(_,i)=>[i,i])));
  assert.equal(r.usage.metadataUnits,2*u1);assert.equal(r.usage.stringUnits,0);   // 100x rows, same metadata charge
});

// ================= Temporal validation =================
test('RESOLVED P1-04: temporal classification table',()=>{
  const table=[[true,'date','invalid'],['2026-01-01','date','invalid'],[1.5,'date','invalid'],[1e8,'date','valid'],[1e8+1,'date','invalid'],
    [-1e8,'date','valid'],[0,'time','valid'],[86399999,'time','valid'],[86400000,'time','invalid'],[-1,'time','invalid'],
    [8.64e15,'datetime','valid'],[8.64e15+1,'datetime','invalid'],[2**53,'duration','invalid'],[-(2**53-1),'duration','valid'],
    [null,'datetime','missing'],['','date','blank'],[-1e300,'datetime','invalid']];
  for(const [v,t,want] of table)assert.equal(classifyCell(v,t),want,`${v} ${t}`);
});
test('VERIFY: strict ISO parsing boundaries',()=>{
  assert.equal(T.parseIsoDate('1970-01-01'),0);assert.equal(T.parseIsoDate('2024-02-29'),19782);
  for(const bad of ['2026-02-30','1900-02-29','2024-2-29','٢٠٢٤-٠١-٠١','2024-02-29\n','+2024-01-01','2024/01/01'])assert.throws(()=>T.parseIsoDate(bad),RangeError,bad);
  assert.equal(T.parseIsoDate('0000-01-01'),-719528);
  assert.equal(T.parseIsoTime('12:30:00.5'),45000500);
  for(const bad of ['24:00','23:59:60','7:00','12:30:00.1234'])assert.throws(()=>T.parseIsoTime(bad),RangeError,bad);
  assert.equal(T.parseIsoDatetime('2024-03-10T02:30-05:00'),Date.parse('2024-03-10T07:30Z'));
  assert.equal(T.parseIsoDatetime('2024-11-03T01:30-05:00')-T.parseIsoDatetime('2024-11-03T01:30-06:00'),-3600000);
  for(const bad of ['2024-01-01T00:00','2024-01-01T00:00z','2024-01-01T00:00+05','2024-01-01T00:00+24:00','2024-01-01 00:00Z'])assert.throws(()=>T.parseIsoDatetime(bad),RangeError,bad);
});
test('VERIFY: Excel serial conversion incl. 1900 leap-year bug and 1904 system',()=>{
  const iso=d=>new Date(d*T.DAY_MS).toISOString().slice(0,10);
  assert.equal(iso(T.excelSerialToDate(1,'1900')),'1900-01-01');
  assert.equal(iso(T.excelSerialToDate(59,'1900')),'1900-02-28');
  assert.throws(()=>T.excelSerialToDate(60,'1900'),RangeError);
  assert.equal(iso(T.excelSerialToDate(61,'1900')),'1900-03-01');
  assert.equal(iso(T.excelSerialToDate(45658,'1900')),'2025-01-01');
  assert.equal(iso(T.excelSerialToDate(0,'1904')),'1904-01-01');
  assert.equal(iso(T.excelSerialToDate(44196,'1904')),'2025-01-01');
  for(const bad of [[1.5,'1900'],[-1,'1900'],[1,'1901']])assert.throws(()=>T.excelSerialToDate(...bad),RangeError);
});
test('VERIFY: temporal metadata validation and revision behaviour',()=>{
  const r=new DatasetRegistry();
  assert.throws(()=>r.register(ds([[0]],[{name:'D',type:'datetime',temporal:{timezone:'Mars/Phobos'}}])),e=>e.code==='INVALID_TEMPORAL_METADATA');
  assert.throws(()=>r.register(ds([[0]],[{name:'D',type:'date',temporal:{timezone:'UTC'}}])),e=>e.code==='INVALID_TEMPORAL_METADATA');
  assert.throws(()=>r.register(ds([[0]],[{name:'D',type:'date',temporal:{precision:'hour'}}])),e=>e.code==='INVALID_TEMPORAL_METADATA');
  assert.throws(()=>r.register(ds([[0]],[{name:'D',type:'number',temporal:{}}])),e=>e.code==='INVALID_TEMPORAL_METADATA');
  const d=r.register(ds([[0]],[{name:'D',type:'datetime',temporal:{timezone:'America/Regina'}}]));
  assert.deepEqual({...d.columns[0].temporal},{encoding:'unix-ms',timezone:'America/Regina'});
  const v2=r.revise(d.id,1,{columns:[{id:d.columns[0].id,type:'number'}]});assert.equal(v2.columns[0].temporal,undefined);
  const v3=r.revise(d.id,2,{columns:[{id:d.columns[0].id,type:'datetime'}]});assert.equal(v3.columns[0].temporal.timezone,'UTC');
});
test('OBSERVATION: canonical domain accepts implausible integers such as yyyymmdd 20260101 in a date column',()=>{
  assert.equal(classifyCell(20260101,'date'),'valid');   // = year ~57,440; parser must not pass raw yyyymmdd
});
test('VERIFY: numeric projection refuses temporal columns',()=>{
  const r=new DatasetRegistry();const d=r.register(ds([[0,1]],[{name:'D',type:'date'},{name:'X',type:'number'}]));
  assert.throws(()=>createDataAccess(r).projectNumeric({datasetId:d.id,version:1,columnIds:[d.columns[0].id]}),e=>e.code==='INVALID_ANALYSIS_TYPE');
});

// ================= Statistical selection consistency =================
test('RESOLVED P1-01: defaults now fail closed on mixed numeric data',()=>{
  const r=new DatasetRegistry();const d=r.register(ds([[1,10],[null,20],['12',30],['',40]]));
  const req={datasetId:d.id,version:1,columnIds:d.columns.map(c=>c.id)};
  assert.throws(()=>selectAnalysisData(r,req),e=>e.code==='INVALID_ANALYSIS_VALUE');   // first offending row is '12'
  assert.throws(()=>createDataAccess(r).projectNumeric(req),e=>e.code==='INVALID_ANALYSIS_VALUE');
  const p=createDataAccess(r).projectNumeric({...req,blankPolicy:'exclude',invalidPolicy:'exclude'});
  assert.deepEqual([...p.columns[0].values],[1]);assert.deepEqual(p.counts,{original:4,included:1,excluded:3});
  assert.throws(()=>createDataAccess(r).projectNumeric({...req,missingPolicy:'preserve'}),e=>e.code==='INVALID_POLICY');
});
test('VERIFY: randomized parity — legacy selection vs typed projection (2,000 cases)',()=>{
  let seed=12345;const rnd=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;
  const pool=[0,1,-0,2.5,-3,1e300,null,'',' ','x','12',true,false,7];
  for(let k=0;k<2000;k++){
    const nr=Math.floor(rnd()*12),nc=1+Math.floor(rnd()*3);
    const types=Array.from({length:nc},()=>rnd()<0.5?'number':'integer');
    const rows=Array.from({length:nr},()=>types.map(()=>pool[Math.floor(rnd()*pool.length)]));
    const r=new DatasetRegistry();const d=r.register(ds(rows,types.map((t,i)=>({name:'C'+i,type:t}))));
    const ids=d.columns.map(c=>c.id);if(rnd()<0.5)ids.reverse();
    const req={datasetId:d.id,version:1,columnIds:ids,blankPolicy:rnd()<0.5?'exclude':'error',invalidPolicy:rnd()<0.5?'exclude':'error'};
    let a,b,ea,eb;try{a=selectAnalysisData(r,req)}catch(e){ea=e.code}try{b=createDataAccess(r).projectNumeric(req)}catch(e){eb=e.code}
    assert.equal(ea,eb);if(ea)continue;
    assert.deepEqual(b.counts,a.counts);assert.deepEqual(b.exclusions,a.exclusions);assert.deepEqual(b.rowIds,a.rows.map(x=>x.id));
    for(let j=0;j<ids.length;j++)assert.ok(a.rows.every((row,i)=>Object.is(row.values[j],b.columns[j].values[i])));
    for(const c of b.columns)for(const v of c.values)assert.ok(Number.isFinite(v));
    assert.equal(b.counts.original,b.counts.included+b.counts.excluded);
  }
});
test('VERIFY: paired order and known listwise result',()=>{
  const r=new DatasetRegistry();const d=r.register(ds([[1,2],[null,4],[3,null],[0,0],[5,6]]));
  const p=createDataAccess(r).projectNumeric({datasetId:d.id,version:1,columnIds:d.columns.map(c=>c.id)});
  assert.deepEqual([...p.columns[0].values],[1,0,5]);assert.deepEqual([...p.columns[1].values],[2,0,6]);
  assert.deepEqual([...p.sourceIndices],[0,3,4]);assert.deepEqual(p.exclusions.missingRowIds,[d.rows[1].id,d.rows[2].id]);
});
test('VERIFY: projection buffers are detached copies; consumer mutation cannot change the registry',()=>{
  const r=new DatasetRegistry();const d=r.register(ds([[1,2]]));const a=createDataAccess(r);
  const req={datasetId:d.id,version:1,columnIds:d.columns.map(c=>c.id)};
  const p=a.projectNumeric(req);p.columns[0].values[0]=99;const g=a.range(req);g.columns[0].values[0]=77;
  assert.equal(a.projectNumeric(req).columns[0].values[0],1);assert.equal(r.get(d.id).rows[0].values[0],1);
});
test('OPEN P2-01: 50,001 x 2 numeric projection still refused (deferred to 1.10)',()=>{
  const r=new DatasetRegistry();const d=r.register(ds(Array.from({length:50001},(_,i)=>[i,i])));
  assert.throws(()=>createDataAccess(r).projectNumeric({datasetId:d.id,version:1,columnIds:d.columns.map(c=>c.id)}),e=>e.code==='OUTPUT_LIMIT');
});
test('ACCEPTED LIMITATION: legacy analysis op still honours an explicit preserve policy',()=>{
  const svc=createWorkerService();const d=svc('register',{input:ds([['12',1]])});
  const out=svc('analysis',{datasetId:d.id,version:1,columnIds:d.columns.map(c=>c.id),invalidPolicy:'preserve'});
  assert.equal(out.rows[0].values[0],'12');
});

// ================= Provenance =================
test('VERIFY: duplicate chain provenance, pins, deletion guards, paging bounds',()=>{
  const r=new DatasetRegistry();const a=r.register(ds([[1,2],[3,4],[5,6]]));
  r.revise(a.id,1,{name:'A2'});
  const b=r.duplicate(a.id,'B');const c=r.duplicate(b.id,'C');
  assert.equal(b.operation,'duplicate');assert.equal(b.source.parentVersion,2);
  const pc=r.provenance(c.id,1,0,1000);
  assert.deepEqual(pc.rows.map(x=>x.parentRowId),b.rows.map(x=>x.id));
  const pb=r.provenance(b.id,1,2,5);assert.deepEqual(pb.rows,[{rowId:b.rows[2].id,parentRowId:a.rows[2].id,parentRowIndex:2}]);
  assert.deepEqual(r.provenance(b.id,1,99,10).rows,[]);
  assert.throws(()=>r.provenance(b.id,1,0,1001),e=>e.code==='INVALID_PAGE');
  assert.throws(()=>r.delete(b.id,{expectedVersion:1}),e=>e.code==='DEPENDENT_DATASETS');
  assert.throws(()=>r.delete(a.id,{expectedVersion:2}),e=>e.code==='DEPENDENT_DATASETS');
  assert.equal(r.provenance(a.id,1).kind,'source');
  r.delete(c.id,{expectedVersion:1});r.delete(b.id,{expectedVersion:1});r.delete(a.id,{expectedVersion:2});
  assert.equal(r.usage.datasets,0);
});
test('VERIFY: directly registered derived dataset is reported as unmapped and still guards its parent',()=>{
  const r=new DatasetRegistry();const a=r.register(ds([[1,2]]));
  const d=r.register({...ds([[9,9]]),source:{kind:'derived',parentDatasetId:a.id,parentVersion:1}});
  assert.equal(d.operation,'derived');assert.equal(r.provenance(d.id,1).kind,'unmapped');
  assert.throws(()=>r.delete(a.id,{expectedVersion:1}),e=>e.code==='DEPENDENT_DATASETS');
});

// ================= Re-run of the original audit edge cases =================
test('RESIDUAL P3: version cap still freezes a dataset permanently',()=>{
  const r=new DatasetRegistry({workspaceLimits:{versions:2}});const d=r.register(ds([[1,2]]));
  r.revise(d.id,1,{name:'a'});assert.throws(()=>r.revise(d.id,2,{name:'b'}),e=>e.code==='WORKSPACE_LIMIT');
});
test('VERIFY: prototype-pollution keys still rejected',()=>{
  const r=new DatasetRegistry();const d=r.register(ds([[1,2]]));
  assert.throws(()=>r.revise(d.id,1,JSON.parse('{"__proto__":{"x":1}}')),e=>e.code==='INVALID_PATCH');
  assert.throws(()=>new DatasetRegistry({workspaceLimits:JSON.parse('{"__proto__":{"datasets":1}}')}),e=>e.code==='INVALID_LIMIT');
  assert.equal(({}).x,undefined);
});
