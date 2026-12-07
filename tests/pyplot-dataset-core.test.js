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
 const r=selectAnalysisData(reg,{datasetId:d.id,version:1,columnIds:[d.columns[1].id,d.columns[0].id],missingPolicy:'preserve'});
 assert.deepEqual(r.rows[0].values,[2,1]);assert.equal(r.columns[1].name,'X');assert.equal(r.rows.length,4);
});
test('multiple datasets, duplication lineage and dependency protection',async()=>{
 const {DatasetRegistry}=await core;const reg=new DatasetRegistry(options());const d=reg.register(input());const copy=reg.duplicate(d.id,'Copy');
 assert.notEqual(copy.id,d.id);assert.notEqual(copy.rows[0].id,d.rows[0].id);
 assert.equal(copy.source.parentDatasetId,d.id);assert.equal(copy.source.parentVersion,1);
 assert.equal(reg.activeId,copy.id);reg.addDependency(d.id,'analysis-1');
 assert.throws(()=>reg.delete(d.id,{expectedVersion:1}),code('DEPENDENT_ANALYSES'));
 reg.removeDependency(d.id,'analysis-1');assert.throws(()=>reg.delete(d.id,{expectedVersion:1}),code('DEPENDENT_DATASETS'));reg.delete(copy.id,{expectedVersion:1});reg.delete(d.id,{expectedVersion:1});
 assert.equal(reg.list().length,0);reg.clear();assert.equal(reg.activeId,null);
});
test('reject malformed and sparse inputs atomically',async()=>{
 const {DatasetRegistry}=await core;const reg=new DatasetRegistry(options());
 for(const [rows,expected] of [[[[1]],'ROW_WIDTH'],[[[1,Infinity]],'INVALID_CELL'],[[[1,{}]],'INVALID_CELL'],[[[1,undefined]],'INVALID_CELL'],[new Array(2),'ROW_WIDTH'],[[new Array(2)],'INVALID_CELL']]){
  assert.throws(()=>reg.register({...input(),rows}),code(expected));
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

test('sparse roles and levels are rejected',async()=>{
 const {createDataset}=await core;
 for(const patch of [{roles:new Array(1)},{levels:new Array(1)}]) assert.throws(()=>createDataset({...input(),columns:[{name:'X',...patch},{name:'Y'}]},options()));
});
test('metadata cannot bless a forged mutable snapshot',async()=>{
 const {createDataset,reviseMetadata}=await core;const d=createDataset(input(),options());
 assert.throws(()=>reviseMetadata({...d,rows:[]},{}),code('INVALID_SNAPSHOT'));
});
test('pending import cannot repopulate cleared workspace',async()=>{
 const {DatasetRegistry,importFromAdapter}=await core;const reg=new DatasetRegistry(options());
 let finish;const pending=importFromAdapter(reg,{parse:()=>new Promise(resolve=>{finish=resolve})},null);
 reg.clear();finish(input());await assert.rejects(pending,code('STALE_SESSION'));assert.equal(reg.list().length,0);
});
test('lineage requires real parent version in same registry',async()=>{
 const {DatasetRegistry}=await core;const reg=new DatasetRegistry(options());
 assert.throws(()=>reg.register({...input(),source:{kind:'derived',parentDatasetId:'unknown',parentVersion:1}}),code('UNKNOWN_DATASET'));
 assert.throws(()=>reg.register({...input(),source:{kind:'derived',parentVersion:1}}),code('INVALID_LINEAGE'));
 assert.equal(reg.list().length,0);
});
test('missing blank invalid and zero remain distinguishable',async()=>{
 const {classifyCell,DatasetRegistry,selectAnalysisData}=await core;
 assert.equal(classifyCell(null,'number'),'missing');assert.equal(classifyCell('','number'),'blank');
 assert.equal(classifyCell('bad','number'),'invalid');assert.equal(classifyCell(0,'number'),'valid');
 assert.equal(classifyCell(false,'boolean'),'valid');
 const reg=new DatasetRegistry(options());const d=reg.register({...input(),rows:[[0,2],['bad',3],[null,4],['',5]]});
 const req={datasetId:d.id,version:1,columnIds:d.columns.map(c=>c.id),missingPolicy:'listwise'};
 const result=selectAnalysisData(reg,{...req,invalidPolicy:'exclude',blankPolicy:'preserve'});
 assert.deepEqual(result.rows.map(r=>r.values),[[0,2],['',5]]);
 assert.deepEqual(result.exclusions.invalidRowIds,[d.rows[1].id]);
 assert.throws(()=>selectAnalysisData(reg,{...req,invalidPolicy:'error',blankPolicy:'preserve'}),code('INVALID_ANALYSIS_VALUE'));
});

test('allocation limits reject oversized inputs before registration',async()=>{
 const {DatasetRegistry}=await core;const reg=new DatasetRegistry({...options(),limits:{cells:7}});
 assert.throws(()=>reg.register(input()),code('DATASET_LIMIT'));assert.equal(reg.list().length,0);
});
test('explicit blank policy preserves paired rows and accounts for exclusions',async()=>{
 const {DatasetRegistry,selectAnalysisData}=await core;const reg=new DatasetRegistry(options());const d=reg.register({...input(),rows:[[0,1],['',2],[null,3],['bad',4]]});
 const req={datasetId:d.id,version:1,columnIds:d.columns.map(c=>c.id),missingPolicy:'listwise',invalidPolicy:'exclude',blankPolicy:'exclude'};
 const r=selectAnalysisData(reg,req);assert.deepEqual(r.rows.map(x=>x.values),[[0,1]]);assert.equal(r.counts.excluded,3);assert.deepEqual(r.exclusions.blankRowIds,[d.rows[1].id]);
});

test('workspace aggregate cell budget is atomic and released by deletion',async()=>{
 const {DatasetRegistry}=await core;const reg=new DatasetRegistry({...options(),workspaceLimits:{cells:12}});
 const d=reg.register(input());assert.throws(()=>reg.register(input()),code('WORKSPACE_LIMIT'));
 assert.equal(reg.activeId,d.id);assert.equal(reg.usage.datasets,1);assert.equal(reg.usage.cells,8);assert.equal(reg.usage.stringUnits,0);assert.ok(reg.usage.metadataUnits>0);
 reg.delete(d.id,{expectedVersion:1});assert.equal(reg.usage.cells,0);reg.register(input());reg.clear();
 assert.deepEqual(reg.usage,{datasets:0,cells:0,stringUnits:0,metadataUnits:0,bytes:0});
});
test('per-dataset and aggregate text budgets preserve original values',async()=>{
 const {DatasetRegistry}=await core;const raw={name:'Text',source:{kind:'manual'},columns:[{name:'Text'}],rows:[['abc']]};
 const small=new DatasetRegistry({...options(),limits:{stringUnits:2}});
 assert.throws(()=>small.register(raw),code('DATASET_LIMIT'));assert.equal(small.list().length,0);
 const reg=new DatasetRegistry({...options(),workspaceLimits:{stringUnits:5}});
 const d=reg.register(raw);assert.equal(d.rows[0].values[0],'abc');
 assert.throws(()=>reg.duplicate(d.id,'Copy'),code('WORKSPACE_LIMIT'));assert.equal(reg.usage.stringUnits,3);
});
test('dataset count and metadata history limits prevent unbounded retention',async()=>{
 const {DatasetRegistry}=await core;const reg=new DatasetRegistry({...options(),workspaceLimits:{datasets:1,versions:2}});
 const d=reg.register(input());assert.throws(()=>reg.register(input()),code('WORKSPACE_LIMIT'));
 reg.revise(d.id,1,{name:'V2'});assert.throws(()=>reg.revise(d.id,2,{name:'V3'}),code('WORKSPACE_LIMIT'));
 assert.equal(reg.history(d.id).length,2);assert.equal(reg.usage.cells,8);
});
