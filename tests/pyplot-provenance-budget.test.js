const {test}=require('node:test');
const assert=require('node:assert/strict');
const core=import('../pyplot/core/dataset.mjs');
const input=()=>({name:'T',source:{kind:'manual'},columns:[{name:'X',type:'number'}],rows:[[1],[2]]});
const opts=()=>{let i=0;return {idFactory:()=>String(++i),clock:()=>new Date(0)}};
test('oversized metadata and category level counts are rejected atomically',async()=>{
 const {DatasetRegistry}=await core;const r=new DatasetRegistry(opts());
 assert.throws(()=>r.register({...input(),name:'x'.repeat(4097)}),e=>e.code==='DATASET_LIMIT');
 assert.throws(()=>r.register({...input(),columns:[{name:'X',levels:Array.from({length:10001},(_,i)=>i)}]}),e=>e.code==='DATASET_LIMIT');
 assert.throws(()=>r.register({...input(),columns:[{name:'X',levels:['x'.repeat(4097)]}]}),e=>e.code==='DATASET_LIMIT');
 assert.equal(r.usage.datasets,0);
});
test('dataset metadata budget counts names, source strings and levels',async()=>{
 const {DatasetRegistry}=await core;const r=new DatasetRegistry({...opts(),limits:{metadataUnits:150}});
 assert.throws(()=>r.register({...input(),source:{kind:'csv',filename:'x'.repeat(150)}}),e=>e.code==='DATASET_LIMIT');
 assert.equal(r.usage.metadataUnits,0);
});
test('workspace metadata history budget is atomic and released on deletion',async()=>{
 const {DatasetRegistry}=await core;const r=new DatasetRegistry({...opts(),workspaceLimits:{metadataUnits:400}});
 const d=r.register(input()),before=r.usage.metadataUnits;
 assert.ok(before>0);
 assert.throws(()=>r.revise(d.id,1,{name:'x'.repeat(400)}),e=>e.code==='WORKSPACE_LIMIT');
 assert.equal(r.get(d.id).version,1);assert.equal(r.usage.metadataUnits,before);
 const v2=r.revise(d.id,1,{name:'Updated'});assert.ok(r.usage.metadataUnits>before);
 r.delete(d.id,{expectedVersion:v2.version});assert.equal(r.usage.metadataUnits,0);
});
test('duplicate has explicit operation and pinned source-row and column provenance',async()=>{
 const {DatasetRegistry,OPERATIONS}=await core;const r=new DatasetRegistry(opts());
 const d=r.register(input());const copy=r.duplicate(d.id,'Copy');assert.ok(OPERATIONS.includes(copy.operation));assert.equal(copy.operation,'duplicate');
 r.revise(d.id,1,{name:'Renamed'});const p=r.provenance(copy.id,1,1,1);
 assert.equal(p.parentVersion,1);assert.deepEqual(p.rows,[{rowId:copy.rows[1].id,parentRowId:d.rows[1].id,parentRowIndex:1}]);
 assert.deepEqual(p.columns,[{columnId:copy.columns[0].id,parentColumnId:d.columns[0].id}]);
 assert.throws(()=>r.delete(d.id,{expectedVersion:2}),e=>e.code==='DEPENDENT_DATASETS');
 r.delete(copy.id,{expectedVersion:1});r.delete(d.id,{expectedVersion:2});assert.equal(r.usage.datasets,0);
});
test('tab delimiters preserved; derived inputs cannot claim unpinned lineage',async()=>{
 const {DatasetRegistry}=await core;const r=new DatasetRegistry(opts());
 assert.equal(r.register({...input(),source:{kind:'tsv',delimiter:'\t'}}).source.delimiter,'\t');
 assert.throws(()=>r.register({...input(),source:{kind:'derived'}}),e=>e.code==='INVALID_LINEAGE');
});
