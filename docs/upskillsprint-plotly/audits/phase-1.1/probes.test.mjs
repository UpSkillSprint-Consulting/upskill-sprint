// Independent audit probes. Each test asserts CURRENT behaviour so that a
// "pass" here documents a finding (defect or confirmed-good behaviour).
import {test} from 'node:test';
import assert from 'node:assert/strict';
const R='../../../../pyplot/core/';
const core=await import(R+'dataset.mjs');
const {createWorkerService,handleMessage}=await import(R+'worker-service.mjs');
const {WorkspaceSession}=await import(R+'session.mjs');
const {bindWorkspace}=await import(R+'workspace-binding.mjs');
const {DatasetWorkerClient}=await import(R+'worker-client.mjs');
const {DatasetRegistry,selectAnalysisData,createDataset,classifyCell}=core;
let n=0;const opts=()=>({idFactory:()=>'id-'+(++n),clock:()=>new Date('2026-12-04T00:00:00Z')});
const ds=(rows,cols=[{name:'X',type:'number'},{name:'Y',type:'number'}])=>({name:'T',source:{kind:'manual'},columns:cols,rows});
const req=(d,extra={})=>({datasetId:d.id,version:d.version,columnIds:d.columns.map(c=>c.id),...extra});

test('F-STAT-01 default policies hand null and numeric-looking strings to numeric consumers',()=>{
  const reg=new DatasetRegistry(opts());
  const d=reg.register(ds([[1,10],[null,20],['12',30],['',40]]));
  const r=selectAnalysisData(reg,req(d));          // no policies supplied
  assert.equal(r.counts.included,4);assert.equal(r.counts.excluded,0);
  const xs=r.rows.map(x=>x.values[0]);
  assert.deepEqual(xs,[1,null,'12','']);
  // A naive consumer: sum via + produces string concatenation; mean is silently wrong.
  const naiveSum=xs.reduce((a,b)=>a+b,0);
  assert.equal(naiveSum,'112');                     // 0+1+null=1, 1+'12'='112', +''='112'
  const naiveMean=xs.reduce((a,b)=>a+Number(b),0)/xs.length; // Number(null)=0, Number('')=0
  assert.equal(naiveMean,13/4);                     // true mean of valid X is 1
});

test('F-STAT-02 whitespace-only text is neither blank nor invalid in text columns; invalid in number columns',()=>{
  assert.equal(classifyCell('  ','number'),'invalid');
  assert.equal(classifyCell('  ','text'),'valid');
  assert.equal(classifyCell('\t','unknown'),'valid');
});

test('F-STAT-03 temporal, unknown and mixed types accept any scalar as valid',()=>{
  for(const t of ['date','time','datetime','duration','unknown','mixed'])
    for(const v of [true,'not a date',-1e300,'2026-02-30']) assert.equal(classifyCell(v,t),'valid');
});

test('F-STAT-04 a row with both null and invalid values is attributed only to missing',()=>{
  const reg=new DatasetRegistry(opts());
  const d=reg.register(ds([[null,'bad'],[1,2]]));
  const r=selectAnalysisData(reg,req(d,{missingPolicy:'listwise',invalidPolicy:'exclude'}));
  assert.equal(r.exclusions.missingRowIds.length,1);assert.equal(r.exclusions.invalidRowIds.length,0);
});

test('F-STAT-05 error policy fires on rows that listwise deletion would have removed',()=>{
  const reg=new DatasetRegistry(opts());
  const d=reg.register(ds([[null,''],[1,2]]));
  assert.throws(()=>selectAnalysisData(reg,req(d,{missingPolicy:'listwise',blankPolicy:'error'})),e=>e.code==='BLANK_ANALYSIS_VALUE');
});

test('F-DATA-01 duplicate regenerates every row and column ID with no row-level provenance map',()=>{
  const reg=new DatasetRegistry(opts());const d=reg.register(ds([[1,2],[3,4]]));
  const c=reg.duplicate(d.id,'Copy');
  assert.notEqual(c.columns[0].id,d.columns[0].id);
  assert.ok(c.rows.every((r,i)=>r.id!==d.rows[i].id));
  assert.equal(Object.keys(c.rows[0]).join(),'id,values');   // no sourceRowId
  assert.equal(c.operation,'import');                          // audit trail says import, not duplicate
});

test('F-DATA-02 deleting a parent leaves a derived dataset with dangling lineage',()=>{
  const reg=new DatasetRegistry(opts());const d=reg.register(ds([[1,2]]));
  const c=reg.duplicate(d.id,'Copy');reg.delete(d.id,{expectedVersion:1});
  assert.equal(c.source.parentDatasetId,d.id);
  assert.throws(()=>reg.get(c.source.parentDatasetId),e=>e.code==='UNKNOWN_DATASET');
});

test('F-DATA-03 metadata strings bypass the text budget (column name, unit, levels, dataset name)',()=>{
  const reg=new DatasetRegistry({...opts(),limits:{stringUnits:10},workspaceLimits:{stringUnits:10}});
  const big='x'.repeat(5_000_000);
  const d=reg.register({name:big,source:{kind:'csv',filename:big},columns:[{name:big,unit:big,levels:[big,big+'y']}],rows:[[1]]});
  assert.equal(reg.usage.stringUnits,0);   // ~30 million UTF-16 units held, budget reports 0
  assert.equal(d.columns[0].levels.length,2);
});

test('F-DATA-04 type override and levels are not checked against stored data',()=>{
  const reg=new DatasetRegistry(opts());const d=reg.register(ds([['a','b']],[{name:'A',type:'text'},{name:'B',type:'text'}]));
  const v2=reg.revise(d.id,1,{columns:[{id:d.columns[0].id,type:'number',levels:['zzz']}]});
  assert.equal(v2.columns[0].type,'number');
  const r=selectAnalysisData(reg,req(v2));
  assert.equal(r.rows[0].values[0],'a');          // returned under default preserve policy
});

test('F-DATA-05 version cap makes a dataset permanently non-revisable',()=>{
  const reg=new DatasetRegistry({...opts(),workspaceLimits:{versions:3}});let d=reg.register(ds([[1,2]]));
  d=reg.revise(d.id,1,{name:'a'});d=reg.revise(d.id,2,{name:'b'});
  assert.throws(()=>reg.revise(d.id,3,{name:'c'}),e=>e.code==='WORKSPACE_LIMIT');
});

test('F-DATA-06 text budget is checked only after the full dataset has been allocated',()=>{
  const reg=new DatasetRegistry({...opts(),workspaceLimits:{stringUnits:5}});
  let ids=0;const r=new DatasetRegistry({idFactory:()=>{ids++;return 'i'+ids},workspaceLimits:{stringUnits:5}});
  assert.throws(()=>r.register(ds([['abcdef','x'],['y','z']],[{name:'A'},{name:'B'}])),e=>e.code==='WORKSPACE_LIMIT');
  assert.ok(ids>=5,'row and column IDs were generated before workspace text rejection');
});

test('F-WORK-01 two-column projection is refused above 50,000 rows by the worker contract',()=>{
  const svc=createWorkerService();
  const rows=Array.from({length:50001},(_,i)=>[i,i]);
  const d=svc('register',{input:ds(rows)});
  assert.throws(()=>svc('analysis',{datasetId:d.id,version:1,columnIds:d.columns.map(c=>c.id)}),e=>e.code==='OUTPUT_LIMIT');
});

test('F-WORK-02 non-DataError exceptions are masked as WORKER_FAILURE with null args',()=>{
  const svc=createWorkerService();
  assert.equal(handleMessage(svc,{protocol:1,id:1,operation:'register',args:null}).error.code,'WORKER_FAILURE');
  assert.equal(handleMessage(svc,null).error.code,'INVALID_MESSAGE');
});

// ---- lifecycle: a realistic async worker built on the real worker service ----
function asyncWorker(delayMs){
  const svc=createWorkerService();const L={};
  return {addEventListener:(k,f)=>L[k]=f,terminate(){this.terminated=true},
    postMessage(m){const reply=handleMessage(svc,structuredClone(m));setTimeout(()=>L.message?.({data:structuredClone(reply)}),delayMs)}};
}
function target(){const L=new Map();return {visibilityState:'visible',addEventListener(k,f){L.set(k,f)},removeEventListener(k){L.delete(k)},emit(k){L.get(k)?.()}}}
async function harness(delayMs){
  let user={id:'admin'};
  const session=new WorkspaceSession({verify:async()=>({data:'administrator'}),workerFactory:()=>new DatasetWorkerClient({workerFactory:()=>asyncWorker(delayMs)})});
  const auth={getUser:()=>user,onChange:f=>f(user)};
  const win=target(),doc=target();
  const binding=bindWorkspace({auth,session,document:doc,window:win,intervalMs:1e9});
  await new Promise(r=>setImmediate(r));
  return {binding,session,win};
}

test('F-LIFE-01 focus revalidation during an in-flight register discards the result but the dataset persists',async()=>{
  const {binding,win}=await harness(50);
  try{
    const p=binding.request('register',{input:ds([[1,2]])});
    await new Promise(r=>setTimeout(r,10));win.emit('focus');      // same administrator, routine focus
    await assert.rejects(p,e=>e.code==='STALE_SESSION');
    const list=await binding.request('list');
    assert.equal(list.datasets.length,1);                          // phantom: UI was told it failed
    await binding.request('register',{input:ds([[1,2]])});         // user retries
    assert.equal((await binding.request('list')).datasets.length,2);
  }finally{binding.dispose()}
});

test('F-LIFE-02 overlapping requests for the same administrator both fail; simultaneous ones report ACCESS_DENIED',async()=>{
  const {binding}=await harness(30);
  try{
    const s=await Promise.allSettled([binding.request('list'),binding.request('list')]);
    assert.equal(s[0].status,'fulfilled');assert.equal(s[1].reason.code,'ACCESS_DENIED');  // admin told "denied"
    const a=binding.request('list');await new Promise(r=>setTimeout(r,10));const b=binding.request('list');
    const o=await Promise.allSettled([a,b]);
    assert.equal(o[0].reason.code,'STALE_SESSION');assert.equal(o[1].reason.code,'WORKER_BUSY');
  }finally{binding.dispose()}
});

test('F-LIFE-03 every operation costs one role RPC',async()=>{
  let calls=0;const session=new WorkspaceSession({verify:async()=>{calls++;return {data:'administrator'}},workerFactory:()=>new DatasetWorkerClient({workerFactory:()=>asyncWorker(0)})});
  const user={id:'a'};const binding=bindWorkspace({auth:{getUser:()=>user,onChange:f=>f(user)},session,document:target(),window:target(),intervalMs:1e9});
  await new Promise(r=>setImmediate(r));const before=calls;
  for(let i=0;i<20;i++) await binding.request('list');
  assert.equal(calls-before,20);binding.dispose();
});

test('F-LIFE-04 worker crash leaves session "ready"; next request reports ACCESS_DENIED; next revalidation silently starts an empty workspace',async()=>{
  const clients=[];
  const session=new WorkspaceSession({verify:async()=>({data:'administrator'}),workerFactory:()=>{const c=new DatasetWorkerClient({workerFactory:()=>asyncWorker(0)});clients.push(c);return c}});
  await session.update({id:'a'});await session.request('register',{input:ds([[1,2]])});
  clients[0].close('WORKER_FAILURE');
  assert.equal(session.state,'ready');
  await assert.rejects(session.request('list'),e=>e.code==='ACCESS_DENIED');
  await session.update({id:'a'});
  assert.equal((await session.request('list')).datasets.length,0);  // data gone, no event surfaced
  session.dispose();
});

test('F-SEC-01 projection reply exposes no prototype pollution via __proto__ keys in limits/patch',()=>{
  const reg=new DatasetRegistry(opts());const d=reg.register(ds([[1,2]]));
  assert.throws(()=>reg.revise(d.id,1,JSON.parse('{"__proto__":{"polluted":1}}')),e=>e.code==='INVALID_PATCH');
  assert.throws(()=>new DatasetRegistry({limits:JSON.parse('{"__proto__":{"rows":1}}')}),e=>e.code==='INVALID_LIMIT');
  assert.equal(({}).polluted,undefined);
});

test('F-EDGE boundary and edge inputs',()=>{
  const reg=new DatasetRegistry({...opts(),limits:{rows:3,cells:6}});
  assert.equal(reg.register(ds([])).rowCount,0);                               // empty dataset accepted
  assert.equal(reg.register(ds([[1,2],[3,4],[5,6]])).rowCount,3);              // exactly at limits
  assert.throws(()=>reg.register(ds([[1,2],[3,4],[5,6],[7,8]])),e=>e.code==='DATASET_LIMIT');
  const u=reg.register(ds([['😀','Ünïcödé']],[{name:'😀'},{name:'Ω'}]));
  assert.equal(reg.usage.stringUnits,9);                                       // UTF-16 units, emoji=2
  assert.throws(()=>reg.register(ds([[1,2]],[])),e=>e.code==='INVALID_COLUMNS');
  assert.throws(()=>reg.register(ds([[NaN,1]])),e=>e.code==='INVALID_CELL');
  assert.throws(()=>reg.register(ds([[1n,1]])),e=>e.code==='INVALID_CELL');
  assert.throws(()=>reg.register(ds([[new Date(),1]])),e=>e.code==='INVALID_CELL'); // no native Date cells
  assert.equal(classifyCell(2**53,'integer'),'invalid');
  assert.equal(classifyCell(-0,'integer'),'valid');
});
