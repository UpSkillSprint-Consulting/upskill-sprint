const {test}=require('node:test');
const assert=require('node:assert/strict');
const core=import('../pyplot/core/dataset.mjs');
const options=()=>{let i=0;return {idFactory:()=> 'id-'+(++i),clock:()=>new Date('2026-12-04T00:00:00Z')}};
const input=()=>({name:'Example',source:{kind:'manual'},columns:[{name:'X',type:'number'},{name:'Y',type:'number'}],rows:[[1,2],[null,4],[3,null],[0,0]]});
const code=c=>e=>e.code===c;
test('immutable snapshot does not alias caller data',async()=>{
 const {createDataset}=await core;const raw=input();const d=createDataset(raw,options());
 raw.rows[0][0]=99;raw.columns[0].name='changed';
 assert.equal(d.rows[0].values[0],1);assert.equal(d.columns[0].name,'X');
 assert.ok(Object.isFrozen(d.rows[0].values));assert.equal(d.rowCount,4);assert.equal(d.schemaVersion,1);
});
test('metadata versioning preserves IDs and original data',async()=>{
 const {DatasetRegistry}=await core;const reg=new DatasetRegistry(options());const d=reg.register(input());
 const next=reg.revise(d.id,1,{name:'Renamed',columns:[{id:d.columns[0].id,name:'Predictor',roles:['predictor']}]});
 assert.equal(next.version,2);assert.equal(next.parentVersion,1);assert.equal(next.columns[0].id,d.columns[0].id);assert.equal(next.rows,d.rows);
 assert.equal(reg.get(d.id,1).columns[0].name,'X');assert.equal(reg.history(d.id).length,2);
 assert.throws(()=>reg.revise(d.id,1,{}),code('VERSION_CONFLICT'));
});
test('paired filtering retains row identity and zeros',async()=>{
 const {DatasetRegistry,selectAnalysisData}=await core;const reg=new DatasetRegistry(options());const d=reg.register(input());
 const result=selectAnalysisData(reg,{datasetId:d.id,version:1,columnIds:d.columns.map(c=>c.id),missingPolicy:'listwise'});
 assert.deepEqual(result.rows.map(r=>r.values),[[1,2],[0,0]]);
 assert.deepEqual(result.rows.map(r=>r.id),[d.rows[0].id,d.rows[3].id]);
 assert.deepEqual(result.counts,{original:4,included:2,excluded:2});
 assert.deepEqual(result.exclusions.missingRowIds,[d.rows[1].id,d.rows[2].id]);
});
test('projection respects requested column order and historical version',async()=>{
 const {DatasetRegistry,selectAnalysisData}=await core;const reg=new DatasetRegistry(options());const d=reg.register(input());
 reg.revise(d.id,1,{columns:[{id:d.columns[0].id,name:'New'}]});
 const r=selectAnalysisData(reg,{datasetId:d.id,version:1,columnIds:[d.columns[1].id,d.columns[0].id]});
 assert.deepEqual(r.rows[0].values,[2,1]);assert.equal(r.columns[1].name,'X');assert.equal(r.rows.length,4);
});
test('multiple datasets, duplication lineage and dependency protection',async()=>{
 const {DatasetRegistry}=await core;const reg=new DatasetRegistry(options());const d=reg.register(input());const copy=reg.duplicate(d.id,'Copy');
 assert.notEqual(copy.id,d.id);assert.notEqual(copy.rows[0].id,d.rows[0].id);
 assert.equal(copy.source.parentDatasetId,d.id);assert.equal(copy.source.parentVersion,1);
 assert.equal(reg.activeId,copy.id);reg.addDependency(d.id,'analysis-1');
 assert.throws(()=>reg.delete(d.id,{expectedVersion:1}),code('DEPENDENT_ANALYSES'));
 reg.removeDependency(d.id,'analysis-1');reg.delete(d.id,{expectedVersion:1});
 assert.equal(reg.list().length,1);reg.clear();assert.equal(reg.activeId,null);
});
test('reject malformed and sparse inputs atomically',async()=>{
 const {DatasetRegistry}=await core;const reg=new DatasetRegistry(options());
 for(const rows of [[[1]],[[1,Infinity]],[[1,{}]],[[1,undefined]],new Array(2),[new Array(2)]]){
  assert.throws(()=>reg.register({...input(),rows}));
 }
 assert.equal(reg.list().length,0);
});
test('reject unsupported metadata, duplicate IDs and unpinned requests',async()=>{
 const {DatasetRegistry,createDataset,selectAnalysisData}=await core;const reg=new DatasetRegistry(options());const d=reg.register(input());
 assert.throws(()=>createDataset(input(),{idFactory:()=> 'same'}),code('DUPLICATE_ID'));
 assert.throws(()=>reg.revise(d.id,1,{rows:[]}),code('INVALID_PATCH'));
 assert.throws(()=>selectAnalysisData(reg,{datasetId:d.id,columnIds:[d.columns[0].id]}),code('INVALID_VERSION'));
 assert.throws(()=>selectAnalysisData(reg,{datasetId:d.id,version:1,columnIds:['missing']}),code('UNKNOWN_COLUMN'));
});
test('adapter import is atomic and respects cancellation',async()=>{
 const {DatasetRegistry,importFromAdapter}=await core;const reg=new DatasetRegistry(options());const controller=new AbortController();
 await assert.rejects(importFromAdapter(reg,{parse:async()=>{controller.abort();return input()}},null,{signal:controller.signal}),code('ABORTED'));
 assert.equal(reg.list().length,0);
 await assert.rejects(importFromAdapter(reg,{parse:async()=>{throw Error('parse failed')}},null));
 assert.equal(reg.list().length,0);
 const d=await importFromAdapter(reg,{parse:async()=>input()},null);assert.equal(reg.get(d.id),d);
});
test('duplicate headers and literal spreadsheet-like strings preserved',async()=>{
 const {createDataset}=await core;const d=createDataset({name:'Raw',source:{kind:'csv'},columns:[{name:'ID'},{name:'ID'}],rows:[['001','=1+1']]},options());
 assert.notEqual(d.columns[0].id,d.columns[1].id);assert.deepEqual(d.rows[0].values,['001','=1+1']);
});
