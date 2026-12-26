const assert=require('node:assert/strict');
const {test}=require('node:test');
const sample=require('./fixtures/pyplot-radon-time.json');
const numeric=name=>({name,type:'number'});
const close=(actual,expected,tolerance=1e-9)=>assert.ok(Math.abs(actual-expected)<tolerance,actual+' != '+expected);
const first=results=>results.result.panels[0].stages[0];

async function fixture(columns,rows){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 const dataset=await worker('register',{input:{name:'Run Chart reference',source:{kind:'sample'},columns,rows}});
 const ids=dataset.columns.map(column=>column.id);
 const run=(options={})=>worker('statisticalComputation',{schemaVersion:1,method:'run-chart',methodVersion:1,
  source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:ids[0]},options});
 return {run,ids,worker,createWorkerService};
}

test('Radon Time matches the Minitab Run Chart reference in both subgroup layouts',async()=>{
 const long=await fixture(sample.columns.map(numeric),sample.rows);
 const groups=[...Map.groupBy(sample.rows,row=>row[1]).values()].map(group=>group.map(row=>row[0]));
 const wide=await fixture(['Reading 1','Reading 2'].map(numeric),groups);
 const byDay=await long.run({subgroupColumnId:long.ids[1]});
 const fixed=await long.run({subgroupSize:2});
 const across=await wide.run({layout:'wide',measurements:wide.ids});
 for(const result of [byDay,fixed,across]){
  const stage=first(result);
  assert.deepEqual(stage.points.map(point=>point.value),[39,36,28.5,27.5,28,35.5,43.5,36.5,41.5,39,42,39,31.5,35.5,33,35,44,39.5,40.5,42]);
  assert.equal(stage.i.center,37.75);
  assert.ok(stage.points.every(point=>point.i.lower===null&&point.i.upper===null));
  const {medianRuns,directionRuns}=stage.randomness;
  assert.deepEqual([medianRuns.observed,medianRuns.expected,medianRuns.longest],[7,11,5]);
  close(medianRuns.lower,.033,.0005);
  close(medianRuns.upper,.967,.0005);
  assert.deepEqual([directionRuns.observed,directionRuns.expected,directionRuns.longest],[12,13,4]);
  close(directionRuns.lower,.289,.001);
  close(directionRuns.lower+directionRuns.upper,1);
 }
 const {imrCsv,imrSourceRows}=await import('../pyplot/core/imr-render.mjs');
 assert.deepEqual(imrSourceRows(first(byDay),2,'i',2),[5,6]);
 assert.deepEqual(imrSourceRows(first(across),2,'i',2),[3]);
 assert.equal(imrCsv(byDay,true).length,5);
 assert.match(imrCsv(byDay,true)[1],/Clustering.*Detected/);
 assert.equal(imrCsv(byDay).length,21);
});

test('Run Chart handles stages, uneven subgroup sizes, ties, gaps and unavailable tests',async()=>{
 const long=await fixture([numeric('Reading'),numeric('Batch'),numeric('Stage')],
  [[1,1,1],[9,1,1],[100,1,1],[9,2,1],[null,3,1],[9,4,1],[13,5,1],[33,6,2],[33,7,2]]);
 const options={subgroupColumnId:long.ids[1],stageColumnId:long.ids[2],statistic:'median'};
 const [stage,constant]=(await long.run(options)).result.panels[0].stages;
 assert.deepEqual(stage.points.map(point=>point.value),[9,9,null,9,13]);
 assert.equal(stage.i.center,9);
 assert.equal(stage.randomness.ties,2);
 assert.deepEqual(stage.randomness.observedPositions,[1,2,4,5]);
 assert.equal(stage.randomness.medianRuns.observed,2);
 assert.equal(constant.randomness.medianRuns.lower,null);
 assert.equal(constant.randomness.directionRuns.upper,null);
 close(first(await long.run({...options,statistic:'mean'})).points[0].value,110/3);
 assert.equal(first(await long.run()).points[0].n,1);
 await assert.rejects(long.run({...options,alpha:1}),/significance/);
 await assert.rejects(long.run({...options,historical:{mean:3}}),/median of the selected sequence/);
});

test('Run Chart workspace replay preserves parameters, stage charts, saved zoom and guides',async()=>{
 const {run,ids,worker,createWorkerService}=await fixture([numeric('Reading'),numeric('Stage')],[[1,1],[2,1],[1,2],[3,2]]);
 const data=await run({stageColumnId:ids[1],alpha:.1,statistic:'median',showSubgroupObservations:false});
 const {RUN_CHART_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {imrFigure}=await import('../pyplot/core/imr-render.mjs');
 const graph={...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),
  imr:{split:'stage',splitPage:1,centerDash:'dash',referenceYs:[2],zoom:[{id:'0/stacked/stage/0/1/pair',axes:{xaxis:[3,4]}}]}}};
 const results={schemaVersion:RUN_CHART_WORKSPACE_VERSION,open:['run'],active:'run',
  layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'run',kind:'run-chart',title:'Run Chart',request:data.request,policy:'manual',graph}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const archive=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 const [saved]=archive.configuration.results.documents;
 const replay=await restored('statisticalComputation',saved.request);
 assert.deepEqual(replay,data);
 assert.deepEqual(saved.graph.formatting.imr.zoom,graph.formatting.imr.zoom);
 const chart=imrFigure(replay,saved.graph,720,480);
 assert.equal(chart.layout.yaxis2,undefined);
 assert.deepEqual(chart.traces.find(trace=>trace.name==='Subgroup median').x,[3,4]);
 assert.deepEqual(chart.traces.find(trace=>trace.name==='Median').line.dash,'dash');
});
