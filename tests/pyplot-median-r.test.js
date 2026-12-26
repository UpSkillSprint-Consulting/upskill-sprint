const assert=require('node:assert/strict');
const {test}=require('node:test');
const camshaft=require('./fixtures/pyplot-camshaft-length.json');
const dvd=require('./fixtures/pyplot-dvd-thickness.json');

const numeric=name=>({name,type:'number'});
const close=(actual,expected,tolerance=1e-8)=>assert.ok(Math.abs(actual-expected)<tolerance,actual+' should equal '+expected);
const first=result=>result.result.panels[0].stages[0];

async function fixture(columns,rows){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 const dataset=await worker('register',{input:{name:'Median–R reference',source:{kind:'sample'},columns,rows}});
 const ids=dataset.columns.map(column=>column.id);
 const run=(options={},method='median-r')=>worker('statisticalComputation',{schemaVersion:1,method,methodVersion:1,
  source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:options.measurements?.[0]??ids[0]},options});
 return {run,ids};
}

test('Median–R reproduces the ISO DVD worked example in both layouts',async()=>{
 const wide=await fixture(dvd.columns.map(numeric),dvd.rows);
 const long=await fixture(['Thickness','Subgroup ID'].map(numeric),dvd.rows.flatMap((row,index)=>row.map(value=>[value,index+1])));
 const byColumns=await wide.run({layout:'wide',measurements:wide.ids});
 const byId=await long.run({subgroupColumnId:long.ids[1]});
 const bySize=await long.run({subgroupSize:5});
 for(const result of [byColumns,byId,bySize]){
  const phase=first(result);
  assert.deepEqual(phase.points.map(point=>point.value),[12,10,12,15,12,13,13,10,10,12,10,10,10,12,11,10,13,14,15,10]);
  assert.deepEqual(phase.points.map(point=>point.range),[6,5,7,5,8,7,6,8,7,4,4,2,4,6,7,7,7,8,3,7]);
  for(const point of phase.points){
   close(point.i.center,11.7);
   close(point.i.lower,7.6231);
   close(point.i.upper,15.7769);
   close(point.mr.center,5.9);
   close(point.mr.lower,0);
   close(point.mr.upper,12.4726,.006);
   assert.equal(point.iSignals.length+point.mrSignals.length,0);
  }
 }
 assert.deepEqual(first(byColumns).points[0].members.map(member=>member.columnId),wide.ids);
 assert.deepEqual(first(byId).points[1].members.map(member=>member.row),[6,7,8,9,10]);
 const {imrWorksheet}=await import('../pyplot/core/imr-render.mjs');
 const worksheet=imrWorksheet(byColumns,'points');
 const index=worksheet.columns.findIndex(column=>column.name==='Subgroup median');
 assert.equal(worksheet.rows[0][index],12);
});

test('Median–R preserves Camshaft range values, limits and flags across all three machines',async()=>{
 const {run,ids}=await fixture(camshaft.columns.map(numeric),camshaft.rows);
 const options={measurements:ids.slice(0,3),subgroupColumnId:ids[3],rangeRules:[{id:1,k:3},{id:2,k:9}]};
 const median=(await run(options)).result.panels;
 const xbar=(await run(options,'xbar-r')).result.panels;
 const ranges=panels=>panels.map(panel=>panel.stages.flatMap(stage=>stage.points.map(({range,mr,mrSignals})=>[range,mr,mrSignals])));
 assert.deepEqual(ranges(median),ranges(xbar));
 assert.ok(median.every(panel=>panel.stages.every(stage=>stage.points.every(point=>!point.mrSignals.length))));
 assert.notEqual(median[0].stages[0].points[0].value,xbar[0].stages[0].points[0].value);
});

test('Median–R estimates each stage, handles unequal sizes and omits singleton groups from estimation',async()=>{
 const {run,ids}=await fixture([numeric('Reading'),numeric('Batch'),numeric('Stage')],
  [[8,1,1],[10,1,1],[16,2,1],[17,2,1],[18,2,1],[99,3,1],[101,4,2],[105,4,2]]);
 const options={subgroupColumnId:ids[1],stageColumnId:ids[2],historical:{sigma:2},sigmaGuides:[1,2]};
 const [baseline,historical]=(await run({...options,stageHistorical:[{stage:'2',mean:102,startRow:7}]})).result.panels[0].stages;
 close(baseline.i.center,13);
 assert.deepEqual(baseline.points.map(point=>point.value),[9,17,99]);
 assert.ok(baseline.points[0].i.scale>baseline.points[1].i.scale);
 assert.equal(baseline.points[2].i.upper,null);
 assert.deepEqual(baseline.points[2].iSignals,[]);
 close(historical.i.center,102);
 const fixed=first(await run({...options,limitsSize:3}));
 close(fixed.points[0].i.upper,fixed.points[1].i.upper);
 await assert.rejects(run({...options,boxCox:'auto'}),/standard Shewhart limits/);
});
