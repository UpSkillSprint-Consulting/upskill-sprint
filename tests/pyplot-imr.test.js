const assert=require('node:assert/strict');
const {test}=require('node:test');

async function fixture(values){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 const dataset=await worker('register',{input:{name:'I-MR reference',source:{kind:'sample'},
  columns:[{name:'Reading',type:'number'},{name:'Stream',type:'text'},{name:'Stage',type:'text'},{name:'Stamp',type:'text'}],
  rows:values.map((value,index)=>Array.isArray(value)?[...value,'Sample '+(index+1)]:[value,'A','Before','Sample '+(index+1)])}});
 const [columnId,group,stage,stamp]=dataset.columns.map(column=>column.id);
 const source={datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId};
 const run=(options={})=>worker('statisticalComputation',{schemaVersion:1,method:'i-mr',methodVersion:1,source,options});
 return {worker,run,group,stage,stamp,createWorkerService};
}
const close=(actual,expected,tolerance=1e-9)=>assert.ok(Math.abs(actual-expected)<tolerance,actual+' should equal '+expected);
const resultStage=data=>data.result.panels[0].stages[0];

test('I-MR uses the published span-two constants and preserves initial undefined range',async()=>{
 const {run}=await fixture([10,12,11,13,12]);
 const stage=resultStage(await run());
 const d2=2/Math.sqrt(Math.PI),d3=Math.sqrt(2-4/Math.PI);
 close(stage.sigma,1.5/d2);
 close(stage.i.center,11.6);
 close(stage.i.lower,11.6-3*1.5/d2);
 close(stage.mr.center,1.5);
 close(stage.mr.upper,1.5+3*d3*1.5/d2);
 assert.equal(stage.mr.lower,0);
 assert.deepEqual(stage.points.map(point=>point.range),[null,2,1,2,1]);
 const median=resultStage(await run({method:'median',span:3}));
 close(median.sigma,2/1.588);
 assert.deepEqual(median.points.map(point=>point.range),[null,null,2,2,2]);
});

// Source: Minitab I-MR worked example and downloadable DetergentpH.MWX worksheet.
test('published detergent pH example matches the displayed limits and one signal at row 8',async()=>{
 const {run}=await fixture([6.05,5.99,6.11,6.13,5.87,6.05,6.23,6.49,6.15,5.89,5.87,5.99,6.07,
  6.17,5.86,6.07,6.01,5.87,5.66,5.58,5.62,5.89,6.02,5.93,6.05]);
 const result=resultStage(await run({individualRules:[{id:1,k:3},{id:2,k:9}],rangeRules:[{id:1,k:3},{id:2,k:9}]}));
 assert.deepEqual(Object.values(result.i).filter((_,i)=>i!==1).map(value=>value.toFixed(3)),['5.985','5.579','6.390']);
 assert.deepEqual([result.mr.center,result.mr.lower,result.mr.upper].map(value=>value.toFixed(4)),['0.1525','0.0000','0.4981']);
 assert.deepEqual(result.points.filter(point=>point.iSignals.length).map(point=>point.row),[8]);
 assert.ok(result.points.every(point=>point.mrSignals.length===0));
});

test('filters, estimation-only exclusions, stages and groups preserve the rows that formed each range',async()=>{
 const {run,group,stage,stamp}=await fixture([
  [10,'A','Before'],[80,'B','Before'],[12,'A','Before'],[11,'A','Before'],[84,'B','Before'],
  [17,'A','After'],[18,'A','After'],[19,'A','After'],[100,'A','After'],
 ]);
 const {imrSourceRows}=await import('../pyplot/core/imr-render.mjs');
 const data=await run({groupColumnId:group,stageColumnId:stage,stampColumnIds:[stamp],estimateMode:'omit',estimateRows:'9'});
 const [before,after]=data.result.panels[0].stages;
 assert.deepEqual(before.points.map(point=>point.range),[null,2,1]);
 assert.deepEqual(after.points.map(point=>point.range),[null,1,1,81]);
 assert.deepEqual(imrSourceRows(after,3,'mr',2),[8,9]);
 assert.deepEqual(imrSourceRows(before,1,'mr',2),[1,3]);
 assert.equal(after.estimationCount,3);
 assert.equal(after.estimatedRanges,2);
 assert.equal(after.points[3].iSignals[0].id,1);
 assert.equal(data.result.panels[1].stages[0].points[1].range,4);
 const gap=await run({groupColumnId:group,stageColumnId:stage,rowMode:'exclude',rows:'3',leaveGaps:true});
 assert.deepEqual(resultStage(gap).points.map(point=>point.range),[null,null,null]);
 const compressed=await run({groupColumnId:group,stageColumnId:stage,rowMode:'exclude',rows:'3'});
 assert.deepEqual(resultStage(compressed).points.map(point=>point.range),[null,1]);
 const staged=await run({stageColumnId:stage,stageStart:'first',stageValues:['After'],stageHistorical:[{stage:'After',mean:18,sigma:2}]});
 assert.equal(staged.result.panels[0].stages[1].i.center,18);
 assert.equal(staged.result.panels[0].stages[1].sigma,2);
});

test('all eight I rules flag the intended endpoint and reset across gaps',async()=>{
 const {imrSignals,IMR_RULE_DEFAULTS}=await import('../pyplot/core/imr.mjs');
 const limits={center:0,scale:1,lower:-3,upper:3};
 const examples=[[4],Array(9).fill(.5),[1,2,3,4,5,6],
  Array.from({length:14},(_,i)=>i%2?1:-1),[2.2,.2,2.3],[1.2,1.3,.2,1.4,1.5],
  Array(15).fill(.1),Array.from({length:8},(_,i)=>i%2?1.5:-1.5)];
 for(const [index,values] of examples.entries()){
  const id=index+1,rule={id,k:IMR_RULE_DEFAULTS[index]};
  assert.deepEqual(imrSignals(values,limits,[rule]).at(-1),[{id,start:0,end:values.length-1}]);
  if(index>0){
   const broken=[...values];broken[broken.length-2]=null;
   assert.deepEqual(imrSignals(broken,limits,[rule]).at(-1),[]);
  }
 }
 assert.deepEqual(imrSignals([1,2,2,1],limits,[{id:4,k:4}]).at(-1),[]);
});

test('Nelson screening, historical sigma, extended limits and Box-Cox use separate analysis controls',async()=>{
 const {run}=await fixture([9,10,9,10,9,10,40,10,9,10,9,10,9,10]);
 const first=resultStage(await run());
 const nelson=resultStage(await run({nelson:true}));
 assert.equal(nelson.nelsonOmitted,2);
 assert.ok(nelson.sigma<first.sigma);
 const historic=resultStage(await run({historical:{mean:10,sigma:2}}));
 close(historic.i.upper,16);close(historic.mr.center,4/Math.sqrt(Math.PI));
 const extrema=resultStage(await run({extended:'min-max',historical:{mean:10,sigma:2}}));
 assert.ok(extrema.i.upper>historic.i.upper);
 assert.equal(extrema.mr.upper,historic.mr.upper);
 const bw=resultStage(await run({extended:'between-within',historical:{sigma:2}}));
 assert.ok(bw.i.upper>bw.i.center+6);
 const logged=resultStage(await run({boxCox:'manual',lambda:0}));
 close(logged.points[0].value,Math.log(9));
 await assert.rejects(()=>run({boxCox:'auto',historical:{sigma:2}}),{code:'INVALID_IMR_OPTIONS'});
 const auto=resultStage(await run({boxCox:'auto',roundLambda:false}));
 assert.ok(Number.isFinite(auto.lambda));
});

test('automatic Box-Cox rounds only when the estimated interval admits the rounded value',async()=>{
 const values=[2,4,6,7,14,20];
 const small=await fixture(values);
 const large=await fixture(Array.from({length:100},()=>[...values,null]).flat());
 const settings={boxCox:'auto'};
 assert.equal(resultStage(await small.run(settings)).lambda,0);
 const exact=resultStage(await large.run({...settings,roundLambda:false})).lambda;
 close(exact,.1457,.0001);
 assert.equal(resultStage(await large.run(settings)).lambda,exact);
 const fit=resultStage(await small.run(settings)).boxCoxFit;
 assert.ok(fit.lower<=fit.lambda&&fit.lambda<=fit.upper);
 assert.equal(fit.estimate,exact);
 const narrow=resultStage(await large.run(settings)).boxCoxFit;
 assert.ok(narrow.lower>0&&narrow.upper<.5);
});

test('extended limits use the documented defaults and combined Individuals guide sigma',async()=>{
 const {run}=await fixture([8,9,14,15,21,22,17,19,11,12,30,33]);
 const {imrFigure,imrWorksheet}=await import('../pyplot/core/imr-render.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const within=51/11/(2/Math.sqrt(Math.PI));
 const center=211/12;
 const subgroupMeans=[8.5,14.5,21.5,18,11.5,31.5];
 const betweenMS=subgroupMeans.reduce((sum,value)=>sum+2*(value-center)**2,0)/5;
 const between=Math.sqrt((betweenMS-8.5/6)/2);
 const combined=Math.hypot(within,between);
 const normalScore=3.2051549218;
 const cases=[
  ['between-within',center-normalScore*within-1.5*between,center+normalScore*within+1.5*between],
  ['min-max',11.5-normalScore*within,71/3+normalScore*within],
 ];
 for(const [extended,lower,upper] of cases){
  const data=await run({extended,sigmaGuides:[1],individualRules:[{id:1,k:3},{id:3,k:5}]});
  assert.equal(data.request.options.extremeCount,3);
  close(data.request.options.alphaBetween,.1336144,1e-7);
  const stage=resultStage(data);
  close(stage.i.lower,lower,.001);
  close(stage.i.upper,upper,.001);
  close(stage.i.scale,combined);
  close(stage.sigma,within);
  close(stage.mr.scale,within*Math.sqrt(2-4/Math.PI));
  assert.ok(stage.points.every(point=>point.iSignals.every(({id})=>id===1)));
  assert.deepEqual(data.request.options.individualRules,[{id:1,k:3},{id:3,k:5}]);
  const figure=imrFigure(data,defaultGraphOptions(),900,540);
  assert.ok(figure.layout.shapes.some(shape=>shape.yref==='y'&&Math.abs(shape.y0-(center+combined))<1e-9));
  const stored=imrWorksheet(data,'stages');
  close(stored.rows[0][stored.columns.findIndex(column=>column.name==='Individuals guide sigma')],combined);
 }
 const original=resultStage(await run({extended:'between-within',historical:{mean:16.75,sigma:2}}));
 const shifted=resultStage(await run({extended:'between-within',historical:{mean:100,sigma:2}}));
 close(shifted.i.upper-original.i.upper,83.25);
 close(shifted.i.lower-original.i.lower,83.25);
 close(shifted.i.scale,original.i.scale);
});

test('repeated labels can receive distinct historical parameters and Box-Cox lambdas',async()=>{
 const {run,stage}=await fixture([[8,'A','1'],[9,'A','1'],[10,'A','2'],[11,'A','2'],[12,'A','1'],[13,'A','1']]);
 const data=await run({stageColumnId:stage,stageHistorical:[
  {stage:'1',mean:10,sigma:1},{stage:'1',startRow:5,mean:12,sigma:2},
 ]});
 const stages=data.result.panels[0].stages;
 assert.deepEqual(stages.map(s=>[s.label,s.startRow,s.i.center]),[['1',1,10],['2',3,10.5],['1',5,12]]);
 assert.equal(stages[0].sigma,1);
 close(stages[1].sigma,Math.sqrt(Math.PI)/2);
 assert.equal(stages[2].sigma,2);
 const transformed=await run({stageColumnId:stage,boxCox:'manual',lambda:1,stageLambda:[
  {stage:'1',lambda:0},{stage:'1',startRow:5,lambda:.5},
 ]});
 assert.deepEqual(transformed.result.panels[0].stages.map(s=>s.lambda),[0,1,.5]);
 for(const options of [
  {stageHistorical:[{stage:'1',startRow:2,mean:10}]},
  {boxCox:'auto',stageLambda:[{stage:'unknown',lambda:1}]},
 ]){
  await assert.rejects(()=>run({stageColumnId:stage,...options}),/No chart stage matches/);
 }
});

test('date stage markers and overrides accept worksheet dates and legacy encoded dates',async()=>{
 const {parseIsoDate}=await import('../pyplot/core/temporal.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService(),before=parseIsoDate('2026-11-08'),after=parseIsoDate('2026-11-09');
 const dataset=await worker('register',{input:{name:'Dated measurements',source:{kind:'sample'},
  columns:[{name:'Reading',type:'number'},{name:'Start',type:'date'}],rows:[[8,before],[9,before],[12,after],[13,after]]}});
 const [columnId,stageColumnId]=dataset.columns.map(column=>column.id);
 const source={datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId};
 const run=options=>worker('statisticalComputation',{schemaVersion:1,method:'i-mr',methodVersion:1,source,options});
 const options={stageColumnId,stageStart:'first',stageValues:['2026-11-09'],
  stageHistorical:[{stage:'2026-11-09',startRow:3,mean:20,sigma:1}]};
 const data=await run(options);
 assert.deepEqual(data.result.panels[0].stages.map(stage=>[stage.label,stage.startRow,stage.i.center]),
  [['2026-11-08',1,8.5],['2026-11-09',3,20]]);
 const old=await run({...options,stageValues:[String(after)],stageHistorical:[{...options.stageHistorical[0],stage:String(after)}]});
 assert.deepEqual(old.result,data.result);
 await assert.rejects(()=>run({...options,stageValues:['2026-11-10']}),/missing from the selected worksheet rows/);
});

test('extended limits report a standard fallback or unavailable limits for an empty baseline',async()=>{
 const {run}=await fixture([8,10,12]);
 const {imrWorksheet}=await import('../pyplot/core/imr-render.mjs');
 for(const extended of ['between-within','min-max']){
  const options={extended,estimateMode:'omit',estimateRows:'1:3'};
  const data=await run({...options,historical:{mean:10,sigma:1}});
  const stage=resultStage(data);
  assert.equal(stage.extendedFallback,'standard');
  assert.deepEqual([stage.i.lower,stage.i.upper],[7,13]);
  assert.ok(data.warnings.includes('IMR_EXTENDED_LIMIT_FALLBACK'));
  const output=imrWorksheet(data,'stages');
  assert.equal(output.rows[0][output.columns.findIndex(column=>column.name==='Individuals limit status')],'Standard limits fallback');
  const unavailable=await run(options);
  assert.equal(resultStage(unavailable).extendedFallback,'unavailable');
  assert.equal(resultStage(unavailable).i.upper,null);
 }
});

test('I-MR worker capture restores calculations and formatting and stores complete worksheet rows',async()=>{
 const {worker,run,stage,stamp,createWorkerService}=await fixture([10,12,11,29,12,13]);
 const data=await run({stageColumnId:stage,stampColumnIds:[stamp],last:3,sigmaGuides:[1,2],
  historical:{sigma:1},stageHistorical:[{stage:'Before',startRow:1,mean:11}],
  extended:'between-within',individualBounds:{upper:20},individualRules:[{id:1,k:3},{id:2,k:3}]});
 const minMax=await run({extended:'min-max',extremeCount:2,alphaWithin:.03});
 const transformed=await run({stageColumnId:stage,boxCox:'auto-stage',roundLambda:true});
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {IMR_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {imrCsv,imrWorksheet,imrFigure}=await import('../pyplot/core/imr-render.mjs');
 const graph={...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),
  chartSize:{width:900,height:540,locked:true},axisBounds:{secondary:[0,35]},
  imr:{layout:'side',limitColor:'#ac3048',target:11,rangeLabel:'Range (mm)',shade:true}}};
 const savedAnalyses=[['imr',data],['imr-min-max',minMax],['imr-auto-box-cox',transformed]];
 const results={schemaVersion:IMR_WORKSPACE_VERSION,open:savedAnalyses.map(([id])=>id),active:'imr',
  layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:savedAnalyses.map(([id,analysis])=>({id,kind:'i-mr',title:'I-MR Chart',request:analysis.request,policy:'manual',graph}))};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const archive=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 for(const [id,analysis] of savedAnalyses){
  const persisted=archive.configuration.results.documents.find(item=>item.id===id);
  assert.deepEqual(await restored('statisticalComputation',persisted.request),analysis);
 }
 const saved=archive.configuration.results.documents[0];
 const reopened=await restored('statisticalComputation',saved.request);
 assert.deepEqual(saved.graph.formatting.chartSize,{width:900,height:540,locked:true});
 assert.equal(saved.graph.formatting.imr.limitColor,'#ac3048');
 const figure=imrFigure(reopened,saved.graph,900,540);
 assert.equal(figure.layout.xaxis2.matches,'x');
 assert.deepEqual(figure.layout.yaxis2.range,[0,35]);
 assert.equal(figure.traces.find(trace=>trace.meta==='i').x.length,3);
 assert.match(imrCsv(reopened,true).join(''),/I test 1/);
 assert.equal(imrWorksheet(reopened,'points').rows.length,6);
 assert.equal(imrWorksheet(reopened,'stages').rows.length,1);
 const registered=await restored('register',{input:imrWorksheet(reopened,'points'),registrationKey:'test_imr_worksheet_output'});
 assert.equal(registered.rowCount,6);
});
