const {test}=require('node:test');
const assert=require('node:assert/strict');
const mods=Promise.all([import('../pyplot/core/dataset.mjs'),import('../pyplot/core/worker-service.mjs'),import('../pyplot/core/data-access.mjs'),import('../pyplot/core/temporal.mjs')]);
const raw=()=>({name:'Closeout',source:{kind:'manual'},columns:[{name:'X',type:'number'},{name:'Y',type:'number'}],rows:[[0,1],[null,2],['',3],['bad',null],[4,5]]});
test('registration replay does not allocate new dataset IDs and rejects whitespace keys',async()=>{
 const [, {createWorkerService}]=await mods;let n=0;const s=createWorkerService({idFactory:()=>String(++n)});
 const key='closeout_key_0001',input=raw();const original=s('register',{input,registrationKey:key}),before=n;
 assert.deepEqual(s('register',{input:raw(),registrationKey:key}),original);assert.equal(n,before);
 assert.throws(()=>s('register',{input,registrationKey:key+'\n'}),e=>e.code==='INVALID_REGISTRATION_KEY');
 assert.throws(()=>s('register',{input:{...input,rows:[[0,1],[null,2],['',3],['bad',null],[-0,5]]},registrationKey:key}),e=>e.code==='REGISTRATION_CONFLICT');
});
test('numeric categorical metadata consumes structural budget',async()=>{
 const [{DatasetRegistry}]=await mods;const r=new DatasetRegistry({limits:{metadataUnits:300}});
 assert.throws(()=>r.register({name:'Numeric categories',source:{kind:'manual'},columns:[{name:'X',levels:Array.from({length:1000},(_,i)=>i)}],rows:[[1]]}),e=>e.code==='DATASET_LIMIT');
 assert.equal(r.usage.datasets,0);
});
test('legacy and typed projections share exclusion precedence and row order',async()=>{
 const [{DatasetRegistry,selectAnalysisData},,{createDataAccess}]=await mods;const r=new DatasetRegistry(),d=r.register(raw());
 const req={datasetId:d.id,version:1,columnIds:d.columns.map(c=>c.id).reverse(),blankPolicy:'exclude',invalidPolicy:'exclude'};
 const old=selectAnalysisData(r,req),typed=createDataAccess(r).projectNumeric(req);
 assert.deepEqual(typed.counts,old.counts);assert.deepEqual(typed.exclusions,old.exclusions);
 assert.deepEqual(typed.rowIds,old.rows.map(r=>r.id));assert.deepEqual([...typed.sourceIndices],[0,4]);
 assert.deepEqual([...typed.columns[0].values],[1,5]);assert.deepEqual([...typed.columns[1].values],[0,4]);
});
test('strict temporal helpers reject surrounding whitespace and line terminators',async()=>{
 const [,,,{parseIsoDate,parseIsoTime,parseIsoDatetime}]=await mods;
 for(const [fn,s] of [[parseIsoDate,'2024-02-29'],[parseIsoTime,'12:30'],[parseIsoDatetime,'2024-02-29T12:30Z']])
  for(const v of [s+'\n',' '+s,s+'\r'])assert.throws(()=>fn(v),RangeError);
});
