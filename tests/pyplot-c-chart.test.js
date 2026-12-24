const assert=require('node:assert/strict');
const {test}=require('node:test');
const wallpaper=require('./fixtures/pyplot-wallpaper-defects.json');
const allTests=[{id:1,k:3},{id:2,k:9},{id:3,k:6},{id:4,k:14}];
const number=name=>({name,type:'number'});
const close=(value,reference)=>assert.ok(Math.abs(value-reference)<1e-11,`${value} differs from ${reference}`);

async function fixture(columns,rows){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 const dataset=await worker('register',{input:{name:'Defect observations',source:{kind:'sample'},columns,rows}});
 const ids=dataset.columns.map(column=>column.id);
 const source={datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:ids[0]};
 const run=options=>worker('statisticalComputation',{schemaVersion:1,method:'c-chart',methodVersion:1,source,options});
 return {ids,run,worker,createWorkerService};
}
const stages=data=>data.result.panels[0].stages;
const flags=(stage,id)=>stage.points.filter(point=>point.iSignals.some(test=>test.id===id)).map(point=>point.row);

test('Wallpaper Defects reproduces all Minitab 22.21 points, limits, and tests',async()=>{
 const {ids,run}=await fixture([number('Defects'),number('Feet')],
  wallpaper.counts.map(count=>[count,wallpaper.exposureFeet]));
 const data=await run({exposureColumnId:ids[1],individualRules:allTests.slice(0,2)});
 assert.equal(data.observations.included,25);
 const [stage]=stages(data);
 assert.deepEqual(stage.points.map(point=>point.value),wallpaper.counts);
 close(stage.i.center,wallpaper.center);close(stage.i.lower,wallpaper.lower);close(stage.i.upper,wallpaper.upper);
 assert.deepEqual(flags(stage,1),wallpaper.test1);
 assert.deepEqual(flags(stage,2),wallpaper.test2);
 const {imrCsv,imrWorksheet}=await import('../pyplot/core/imr-render.mjs');
 assert.match(imrCsv(data)[0],/"Defects plotted","Test 1","Test 2"/);
 const stored=imrWorksheet(data,'signals');
 assert.equal(stored.rows.length,2);
 assert.deepEqual(stored.rows.map(row=>row[4]),[12,13]);
 const displayOnly=await run({individualBounds:{upper:40},sigmaGuides:[1,2],individualRules:allTests.slice(0,2),last:5});
 assert.deepEqual(stages(displayOnly),stages(data));
});

test('C Chart matches Minitab for all four tests, ties, and a zero historical baseline',async()=>{
 const pattern=[4,5,5,6,7,8,4,5,6,7,8,9,10,9,10,9,10,9,10,9,10,9,10,9,10,9,10];
 const {run}=await fixture([number('Defects')],pattern.map(count=>[count]));
 const [stage]=stages(await run({historical:{mean:3},individualRules:allTests}));
 const rows=(from,to)=>Array.from({length:to-from+1},(_,index)=>from+index);
 assert.deepEqual(allTests.map(({id})=>flags(stage,id)),[rows(12,27),rows(9,27),[13],[26,27]]);
 const zero=await fixture([number('Defects')],[0,0,0,1,2,3,4,5,6,7,8,9,10].map(count=>[count]));
 const [zeroStage]=stages(await zero.run({estimateMode:'include',estimateRows:'1:3',individualRules:allTests.slice(0,3)}));
 assert.deepEqual(zeroStage.i,{center:0,scale:0,lower:0,upper:0});
 assert.deepEqual(allTests.slice(0,3).map(({id})=>flags(zeroStage,id)),[rows(4,13),[12,13],rows(9,13)]);
 const [gaps]=stages(await run({historical:{mean:3},individualRules:[{id:3,k:6}],rowMode:'exclude',rows:'10',leaveGaps:true}));
 assert.equal(gaps.points[9].value,null);
 assert.deepEqual(flags(gaps,3),[]);
});

test('C Chart keeps repeated stages, custom K, worksheet history, and filtered baseline row numbers',async()=>{
 const {ids,run}=await fixture([number('Defects'),{name:'Stage',type:'text'},number('Historical')],
  [[1,'A',4],[0,'A',9],[1,'A',16],[0,'B',null],[2,'B',null],[0,'B',null],[5,'A',null],[6,'A',null]]);
 const common={stageColumnId:ids[1],individualRules:[{id:1,k:2}]};
 const result=await run({...common,historical:{mean:1},stageHistorical:[{stage:'B',mean:4},{stage:'A',startRow:7,mean:9}]});
 assert.deepEqual(stages(result).map(stage=>[stage.label,stage.startRow,stage.i.center,stage.i.lower,stage.i.upper]),
  [['A',1,1,0,3],['B',4,4,0,8],['A',7,9,3,15]]);
 assert.deepEqual(stages(await run({...common,historicalMeanColumnId:ids[2]})).map(stage=>stage.i.center),[4,9,16]);
 const shown=await run({...common,stageStart:'first',stageValues:['B'],rowMode:'exclude',rows:'1',
  estimateMode:'include',estimateRows:'2:5'});
 assert.deepEqual(stages(shown).map(stage=>[stage.startRow,stage.estimationCount,stage.i.center]),[[1,2,.5],[4,2,1]]);
 assert.deepEqual(stages(shown)[0].points.map(point=>point.row),[2,3]);
 assert.equal(stages(shown)[1].points.at(-1).estimate,false);
});

test('C Chart validates integer counts, exposure, history sources, and rule ranges',async()=>{
 const testData=await fixture([number('Defects'),number('Feet')],[[0,100],[1,100],[4,110]]);
 await assert.rejects(testData.run({exposureColumnId:testData.ids[1]}),/exposure differs.*row 3/i);
 await assert.rejects(testData.run({individualRules:[{id:5,k:2}]}),/only|supports Tests 1 through 4/);
 await assert.rejects(testData.run({individualRules:[{id:4,k:8}]}),/12 to 14/);
 await assert.rejects(testData.run({historical:{mean:-1}}),/zero or positive/);
 for(const count of [-1,1.5]){
  const {run}=await fixture([number('Defects')],[[1],[count]]);
  await assert.rejects(run({}),/whole numbers.*row 2/);
 }
});

test('C Chart workspace replay preserves split page, zoom and full-precision stage results',async()=>{
 const {worker,createWorkerService,run}=await fixture([number('Defects')],wallpaper.counts.map(count=>[count]));
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {C_CHART_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {imrFigure,imrSourceRows}=await import('../pyplot/core/imr-render.mjs');
 const data=await run({});
 const base=defaultGraphOptions(),graph={...base,formatting:{...defaultPlotFormatting(true),imr:{split:'count',splitCount:5,splitPage:2,
  zoom:[{id:'0/stacked/count/5/2/pair',axes:{xaxis:[11,14],yaxis:[20,61]}}]}}};
 const view=imrFigure(data,graph,720,440);
 assert.deepEqual(view.traces.find(trace=>trace.name==='Defects').x,[11,12,13,14,15]);
 assert.equal(view.layout.yaxis2,undefined);
 assert.deepEqual(imrSourceRows(stages(data)[0],11,'i'),[12]);
 const results={schemaVersion:C_CHART_WORKSPACE_VERSION,layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  open:['c'],active:'c',documents:[{id:'c',kind:'c-chart',title:'Wallpaper C Chart',request:data.request,graph,policy:'manual'}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const archive=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 const [saved]=archive.configuration.results.documents;
 assert.equal(saved.graph.formatting.imr.splitPage,2);
 assert.deepEqual(saved.graph.formatting.imr.zoom,graph.formatting.imr.zoom);
 assert.deepEqual(await restored('statisticalComputation',saved.request),data);
});
