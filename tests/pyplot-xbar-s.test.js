const assert=require('node:assert/strict');
const {test}=require('node:test');
const canWeight=require('./fixtures/pyplot-can-weight.json');

const compare=(actual,expected,tolerance=1e-11)=>assert.ok(Math.abs(actual-expected)<=tolerance,
 `${actual} differs from ${expected}`);

async function fixture(columns,rows){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 const dataset=await worker('register',{input:{name:'Can Weight',source:{kind:'sample'},columns,rows}});
 const ids=dataset.columns.map(column=>column.id);
 const run=options=>worker('statisticalComputation',{schemaVersion:1,method:'xbar-s',methodVersion:1,
  source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:options.measurements[0]},options});
 return {worker,ids,run,createWorkerService};
}

test('Xbar–S matches desktop Can Weight limits with all four estimation combinations and both layouts',async()=>{
 const long=await fixture(canWeight.columns.map(name=>({name,type:'number'})),canWeight.rows);
 const groups=Map.groupBy(canWeight.rows,row=>row[0]);
 const wide=await fixture(Array.from({length:10},(_,i)=>({name:'Can '+(i+1),type:'number'})),
  [...groups.values()].map(group=>group.map(row=>row[1])));
 const rules={individualRules:[{id:1,k:3},{id:2,k:9},{id:7,k:15}],rangeRules:[{id:1,k:3},{id:2,k:9}]};
 for(const [name,estimator,unbias] of [['sbar','sbar',true],['pooled','pooled',true],['sbarBiased','sbar',false],['pooledBiased','pooled',false]]){
  const expected=canWeight[name];
  for(const result of [
   await long.run({...rules,measurements:[long.ids[1]],subgroupColumnId:long.ids[0],estimator,unbias}),
   await long.run({...rules,measurements:[long.ids[1]],subgroupSize:10,estimator,unbias}),
   await wide.run({...rules,layout:'wide',measurements:wide.ids,estimator,unbias}),
  ]){
   assert.equal(result.observations.included,150);
   const [stage]=result.result.panels[0].stages;
   assert.equal(stage.points.length,15);
   compare(stage.sigma,expected[8][0]);
   for(const [i,point] of stage.points.entries()){
    assert.equal(point.n,10);
    [point.value,point.range,point.i.center,point.mr.center,point.i.lower,point.i.upper,point.mr.lower,point.mr.upper]
     .forEach((value,series)=>compare(value,expected[series][i]));
   }
   if(name==='sbar'){
    assert.deepEqual(stage.points.filter(point=>point.iSignals.length).map(point=>point.position),[3]);
    assert.ok(stage.points.every(point=>!point.mrSignals.length));
   }
  }
 }
});

test('Can Weight Box-Cox matches Minitab 22.21 at the search boundary in the full sample and two stages',async()=>{
 const {run,ids}=await fixture([...canWeight.columns.map(name=>({name,type:'number'})),{name:'Stage',type:'text'}],
  canWeight.rows.map(row=>[...row,row[0]<=7?'First seven subgroups':'Last eight subgroups']));
 const options={measurements:[ids[1]],subgroupColumnId:ids[0],stageColumnId:ids[2]};
 for(const boxCox of ['auto','auto-stage']){
  const {result}=await run({...options,boxCox});
  const {stages}=result.panels[0];
  assert.deepEqual(stages.map(stage=>stage.startRow),[1,71]);
  for(const stage of stages)assert.deepEqual(stage.boxCoxFit,{estimate:5,lambda:5,lower:null,upper:null});
 }
});

test('Xbar–S keeps varying-size S limits, staged overrides, drill-down, storage and replay',async()=>{
 const {ids,run,worker,createWorkerService}=await fixture([
  {name:'Reading',type:'number'},{name:'Batch',type:'number'},{name:'Stage',type:'text'}
 ],[[8,1,'A'],[10,1,'A'],[12,2,'A'],[14,2,'A'],[16,2,'A'],[17,3,'A'],
  [21,4,'B'],[22,4,'B'],[23,4,'B'],[24,4,'B'],[23,5,'B'],[25,5,'B'],
  [30,6,'A'],[32,6,'A'],[34,6,'A']]);
 const options={measurements:[ids[0]],subgroupColumnId:ids[1],stageColumnId:ids[2],
  stageHistorical:[{stage:'A',startRow:13,sigma:3}],sigmaGuides:[1,2]};
 const standard=await run(options);
 const [first]=standard.result.panels[0].stages;
 assert.deepEqual(first.points.map(point=>point.n),[2,3,1]);
 assert.equal(first.points[2].range,null);
 assert.equal(first.points[2].mr.upper,null);
 assert.notEqual(first.points[0].mr.upper,first.points[1].mr.upper);
 const fixed=await run({...options,limitsSize:3});
 assert.deepEqual(fixed.result.panels[0].stages[0].subgroupSizeWarning,{min:1,max:3});
 for(const method of ['between-within','min-max']){
  const data=await run({...options,extended:method});
  const extended=data.result.panels[0].stages[0];
  assert.notEqual(extended.i.upper,first.i.upper);
  assert.deepEqual(extended.points.map(point=>point.mr),first.points.map(point=>point.mr));
 }
 const data=await run({...options,extended:'min-max'});
 const stages=data.result.panels[0].stages;
 assert.deepEqual(stages.map(stage=>[stage.label,stage.startRow]),[['A',1],['B',7],['A',13]]);
 assert.equal(stages.at(-1).sigma,3);
 const {imrFigure,imrSourceRows,imrWorksheet,imrCsv}=await import('../pyplot/core/imr-render.mjs');
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {normalizeImrStyle}=await import('../pyplot/core/imr-style.mjs');
 const {XBAR_S_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const graph={...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),imr:{layout:'separate',
  meanSize:{width:720,height:480,locked:true},rangeSize:{width:600,height:480,locked:false},
  referenceXs:[3,5],referenceYs:[19,25],split:'off',splitCount:2,splitPage:0,zoom:[
   {id:'0/separate/off/0/0/i',axes:{xaxis:[1,4]}},{id:'0/separate/off/0/0/mr',axes:{yaxis:[0,3]}},
  ]}}};
 assert.equal(imrFigure(data,graph,600,480,null,'mr').traces.find(trace=>trace.meta==='mr').name,'Subgroup standard deviation');
 const figure=imrFigure(data,graph,600,480,null,'i');
 assert.deepEqual(figure.layout.shapes.filter(line=>line.yref==='y domain'&&[3,5].includes(line.x0)).map(line=>line.x0),[3,5]);
 assert.equal(figure.layout.shapes.filter(line=>line.yref==='y'&&line.line.dash==='dot').length,2);
 const view=(split,splitPage)=>imrFigure(data,{...graph,formatting:{...graph.formatting,
  imr:{...graph.formatting.imr,split,splitPage}}},600,480,null,'i');
 const positions=figure=>figure.traces.filter(trace=>trace.name==='Subgroup mean').flatMap(trace=>trace.x);
 const stagePage=view('stage',2);
 assert.deepEqual(positions(stagePage),[6]);
 assert.deepEqual(stagePage.traces.find(trace=>trace.name==='CL').y,[32,32]);
 assert.deepEqual(positions(view('count',1)),[3,4]);
 assert.deepEqual(view('count',1).traces.filter(trace=>trace.name==='Subgroup mean').map(trace=>trace.customdata[0].slice(0,2)),[[0,2],[1,0]]);
 assert.notEqual(view('count',0).layout.uirevision,view('count',1).layout.uirevision);
 assert.deepEqual(imrSourceRows(stages[1],0,'mr',2),[7,8,9,10]);
 assert.ok(imrWorksheet(data,'points').columns.some(column=>column.name==='Subgroup standard deviation'));
 assert.ok(imrCsv(data)[0].includes('"S test 1"'));
 const results={schemaVersion:XBAR_S_WORKSPACE_VERSION,open:['xs'],active:'xs',
  layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'xs',kind:'xbar-s',title:'Xbar–S Chart',request:data.request,policy:'manual',graph}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const archive=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 const [saved]=archive.configuration.results.documents;
 assert.deepEqual(saved.graph.formatting.imr,normalizeImrStyle(graph.formatting.imr));
 assert.deepEqual(await restored('statisticalComputation',saved.request),data);
});

test('Xbar–S matches desktop Minitab for unequal subgroups and both bias corrections',async()=>{
 const readings=[[8,10],[14,15,16],[23,24,25,26]];
 const {run,ids}=await fixture([{name:'Reading',type:'number'},{name:'Batch',type:'number'}],
  readings.flatMap((group,index)=>group.map(value=>[value,index+1])));
 const expected=[
  ['sbar',true,1.369659540975042,[3.569764734910102,3.1173191615546285,2.8595058234024515]],
  ['pooled',true,1.276615297284584,[3.327262091022316,2.9055522260122806,2.6652527636402157]],
  ['sbar',false,1.2350693370363002,[4.034393411963689,3.1718675285184847,2.7987252633687674]],
  ['pooled',false,1.224744871391589,[4.000668215385641,3.145352549686327,2.7753295381538785]]
 ];
 for(const [estimator,unbias,sigma,upperLimits] of expected){
  const result=await run({measurements:[ids[0]],subgroupColumnId:ids[1],estimator,unbias});
  const [stage]=result.result.panels[0].stages;
  compare(stage.sigma,sigma);
  for(const [index,point] of stage.points.entries()){
   compare(point.i.lower,161/9-3*sigma/Math.sqrt(index+2));
   compare(point.i.upper,161/9+3*sigma/Math.sqrt(index+2));
   assert.equal(point.mr.lower,0);
   compare(point.mr.upper,upperLimits[index]);
  }
 }
 const common={measurements:[ids[0]],subgroupColumnId:ids[1],historical:{sigma:2},
  alphaWithin:.05,alphaBetween:.05,extremeCount:2};
 const center=161/9;
 const betweenSS=2*(9-center)**2+3*(15-center)**2+4*(24.5-center)**2;
 const between=Math.sqrt((betweenSS/2-9/6)/((9-29/9)/2));
 for(const mode of ['between-within','min-max']){
  const {result}=await run({...common,extended:mode});
  const [stage]=result.panels[0].stages;
  const z=1.959963984540054;
  for(const [index,point] of stage.points.entries()){
   const within=z*2/Math.sqrt(index+2);
   const expected=mode==='between-within'?
    [center-within-z*between,center+within+z*between]:[63/5-within,143/7+within];
   compare(point.i.lower,expected[0],2e-5);
   compare(point.i.upper,expected[1],2e-5);
  }
 }
});

test('Xbar–S shares the verified subgroup Box-Cox interval and manual stage overrides',async()=>{
 const groups=[[1,2],[3,6],[10,20],[40,80],[8,16],[1000000]];
 const {run,ids}=await fixture([{name:'Value',type:'number'},{name:'Batch',type:'number'},{name:'Stage',type:'text'}],
  groups.flatMap((values,index)=>values.map(value=>[value,index+1,index<3?'Before':'After'])));
 const config={measurements:[ids[0]],subgroupColumnId:ids[1],boxCox:'auto'};
 const [stage]=(await run(config)).result.panels[0].stages;
 assert.equal(stage.lambda,.5);
 compare(stage.boxCoxFit.lower,.04,.005);
 compare(stage.boxCoxFit.upper,.81,.005);
 const transformed=await run({...config,stageColumnId:ids[2],boxCox:'auto-stage',
  stageLambda:[{stage:'After',startRow:7,lambda:0}]});
 assert.equal(transformed.result.panels[0].stages[1].lambda,0);
 await assert.rejects(run({...config,historical:{sigma:3}}),/either Box-Cox or historical/);
});
