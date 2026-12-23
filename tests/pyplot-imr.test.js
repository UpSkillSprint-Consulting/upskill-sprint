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

test('I-MR worker capture restores calculations and formatting and stores complete worksheet rows',async()=>{
 const {worker,run,stage,stamp,createWorkerService}=await fixture([10,12,11,29,12,13]);
 const data=await run({stageColumnId:stage,stampColumnIds:[stamp],last:3,sigmaGuides:[1,2],
  historical:{sigma:1},individualBounds:{upper:20},individualRules:[{id:1,k:3},{id:2,k:3}]});
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {IMR_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {imrCsv,imrWorksheet,imrFigure}=await import('../pyplot/core/imr-render.mjs');
 const graph={...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),
  chartSize:{width:900,height:540,locked:true},axisBounds:{secondary:[0,35]},
  imr:{layout:'side',limitColor:'#ac3048',target:11,rangeLabel:'Range (mm)',shade:true}}};
 const results={schemaVersion:IMR_WORKSPACE_VERSION,open:['imr'],active:'imr',
  layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'imr',kind:'i-mr',title:'I-MR Chart',request:data.request,policy:'manual',graph}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const archive=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 const saved=archive.configuration.results.documents[0];
 const reopened=await restored('statisticalComputation',saved.request);
 assert.deepEqual(reopened,data);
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
