const {test}=require('node:test');
const assert=require('node:assert/strict');
const modules=Promise.all([import('../pyplot/core/dataset.mjs'),import('../pyplot/core/data-access.mjs'),import('../pyplot/core/worker-service.mjs')]);
const input={name:'Example',source:{kind:'manual'},columns:[{name:'X',type:'number'},{name:'Y',type:'number'}],rows:[[1,10],[null,20],['12',30],['',40],[0,50]]};
test('analysis defaults reject invalid or blank numeric observations without coercion',async()=>{
 const [{DatasetRegistry,selectAnalysisData}]=await modules;const reg=new DatasetRegistry();const d=reg.register(input);const req={datasetId:d.id,version:1,columnIds:[d.columns[0].id]};
 assert.throws(()=>selectAnalysisData(reg,req),e=>e.code==='INVALID_ANALYSIS_VALUE');
 const r=selectAnalysisData(reg,{...req,invalidPolicy:'exclude',blankPolicy:'exclude'});
 assert.deepEqual(r.rows.map(x=>x.values[0]),[1,0]);assert.equal(r.counts.excluded,3);
});
test('raw range preserves original cells and requested column order without aliasing storage',async()=>{
 const [{DatasetRegistry},{createDataAccess}]=await modules;const reg=new DatasetRegistry();const d=reg.register(input);const a=createDataAccess(reg);const req={datasetId:d.id,version:1,columnIds:[d.columns[1].id,d.columns[0].id]};
 const r=a.range(req);assert.deepEqual(r.columns[1].values,[1,null,'12','',0]);assert.deepEqual(r.columns[0].values,[10,20,30,40,50]);assert.equal(a.metadata(req).rows,undefined);
 r.columns[1].values[0]=999;assert.equal(a.range(req).columns[1].values[0],1);
 assert.throws(()=>a.range({...req,version:undefined}),e=>e.code==='INVALID_VERSION');
});
test('typed projections preserve aligned IDs, finite values and explicit exclusions',async()=>{
 const [{DatasetRegistry},{createDataAccess}]=await modules;const reg=new DatasetRegistry();const d=reg.register(input);const a=createDataAccess(reg);const req={datasetId:d.id,version:1,columnIds:d.columns.map(c=>c.id),invalidPolicy:'exclude',blankPolicy:'exclude'};
 const r=a.projectNumeric(req);assert.ok(r.columns[0].values instanceof Float64Array);assert.deepEqual([...r.columns[0].values],[1,0]);assert.deepEqual([...r.columns[1].values],[10,50]);assert.deepEqual(r.rowIds,[d.rows[0].id,d.rows[4].id]);assert.equal(r.counts.included+r.counts.excluded,5);
 r.columns[0].values[0]=999;assert.equal(a.projectNumeric(req).columns[0].values[0],1);
 assert.throws(()=>a.projectNumeric({...req,missingPolicy:'preserve'}),e=>e.code==='INVALID_POLICY');
});
test('worker exposes storage-independent range and numeric projection',async()=>{
 const [,,{createWorkerService}]=await modules;const dispatch=createWorkerService();const d=dispatch('register',{input});const req={datasetId:d.id,version:1,columnIds:d.columns.map(c=>c.id)};
 assert.equal(dispatch('metadata',req).rows,undefined);assert.equal(dispatch('range',req).rowIds.length,5);
 const result=dispatch('projectNumeric',{...req,invalidPolicy:'exclude',blankPolicy:'exclude'});assert.deepEqual([...result.columns[0].values],[1,0]);
});
