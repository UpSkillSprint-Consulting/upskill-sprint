const assert=require('node:assert/strict');
const {test}=require('node:test');
const {unansweredCalls,defectiveRecords}=require('./fixtures/pyplot-p-chart-samples.json');

const number=name=>({name,type:'number'});
const allRules=[{id:1,k:3},{id:2,k:9},{id:3,k:6},{id:4,k:14}];
const stage=data=>data.result.panels[0].stages[0];
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-13,actual+' differs from '+expected);

async function setup(columns,rows){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 const dataset=await worker('register',{input:{name:'Inspection samples',source:{kind:'sample'},columns,rows}});
 const ids=dataset.columns.map(column=>column.id);
 const source={datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:ids[0]};
 const run=options=>worker('statisticalComputation',{schemaVersion:1,method:'p-chart',methodVersion:1,source,options});
 return {worker,createWorkerService,ids,run};
}

function fromSample(sample){
 return setup(sample.names.map(number),sample.defectives.map((count,i)=>[count,sample.sizes[i]]));
}

test('Unanswered Calls matches desktop reference limits, pooled center and both published tests',async()=>{
 const {ids,run}=await fromSample(unansweredCalls),options={exposureColumnId:ids[1],individualRules:allRules.slice(0,2)};
 const data=await run(options),observed=stage(data);
 assert.equal(data.observations.included,21);
 close(observed.i.center,unansweredCalls.center);
 close(observed.points[0].i.lower,unansweredCalls.firstLimits[0]);
 close(observed.points[0].i.upper,unansweredCalls.firstLimits[1]);
 observed.points.forEach((point,index)=>{
  const size=unansweredCalls.sizes[index],center=unansweredCalls.center,sigma=Math.sqrt(center*(1-center)/size);
  assert.equal(point.value,unansweredCalls.defectives[index]/size);
  close(point.i.lower,center-3*sigma);
  close(point.i.upper,center+3*sigma);
  assert.deepEqual(point.iSignals,[]);
 });
 const fixed=stage(await run({...options,limitsSize:255,historical:{mean:.08},individualRules:allRules}));
 assert.deepEqual(fixed.points.map(point=>point.value),observed.points.map(point=>point.value));
 assert.equal(new Set(fixed.points.map(point=>point.i.upper)).size,1);
 close(fixed.points[0].i.lower,.029032882572941898);
 close(fixed.points[0].i.upper,.1309671174270581);
 const guides=await run({...options,last:3,sigmaGuides:[1,2],individualBounds:{lower:.04,upper:.13}});
 assert.deepEqual(stage(guides),observed);
});

test('P Chart rejects center-crossing display bounds in setup and ignores them in older results',async()=>{
 const {ids,run}=await fromSample(unansweredCalls);
 const bounds={lower:.12,upper:.13};
 const source={exposureColumnId:ids[1],individualBounds:bounds};
 const data=await run(source);
 const {pChartDisplayBoundError}=await import('../pyplot/core/c-chart.mjs');
 assert.match(pChartDisplayBoundError(stage(data),bounds),/lower display bound exceeds/);
 assert.match(pChartDisplayBoundError(stage(data),{lower:null,upper:.08}),/upper display bound is below/);
 const {imrFigure}=await import('../pyplot/core/imr-render.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {traces}=imrFigure(data,defaultGraphOptions(),720,420);
 close(traces.find(trace=>trace.name==='LCL').y[0],unansweredCalls.firstLimits[0]);
 close(traces.find(trace=>trace.name==='UCL').y[0],.13);
});

test('Defective Records reproduces the published diagnostic and retains baseline source rows',async()=>{
 const {ids,run}=await fromSample(defectiveRecords);
 const data=await run({exposureColumnId:ids[1]});
 const diagnostic=stage(data).diagnostic;
 assert.equal(diagnostic.baseline,92);
 assert.equal(Number(diagnostic.ratio.toFixed(1)),defectiveRecords.diagnostic.ratio);
 assert.equal(Number(diagnostic.upper.toFixed(1)),defectiveRecords.diagnostic.upper);
 assert.equal(diagnostic.lower,60);
 assert.equal(diagnostic.decision,'over');
 assert.equal(diagnostic.points.filter(point=>point.inFit).length,46);
 const {P_DIAGNOSTIC_PLOT_METHODS,pDiagnosticPlotScore}=await import('../pyplot/core/u-chart-diagnostic.mjs');
 const {modelQuantile}=await import('../pyplot/core/distribution-fit.mjs');
 const quantile=p=>modelQuantile({family:'normal',parameters:{location:0,scale:1}},p);
 const first=diagnostic.points[0],last=diagnostic.points.at(-1),n=diagnostic.baseline;
 assert.deepEqual(P_DIAGNOSTIC_PLOT_METHODS.map(([id])=>pDiagnosticPlotScore(first,n,id)),
  [first.score,quantile(.7/(n+.4)),quantile(1/(n+1)),quantile(.5/n),quantile(1/n)]);
 close(pDiagnosticPlotScore(last,n,'kaplan-meier'),quantile(1-.1/n));
 const omitted=await run({exposureColumnId:ids[1],estimateMode:'omit',estimateRows:'1'});
 assert.equal(stage(omitted).diagnostic.points.some(point=>point.row===1),false);
 assert.equal(stage(omitted).points[0].row,1);
});

test('P Chart validates binomial inputs, clips limits and preserves missing data gaps',async()=>{
 const {ids,run}=await setup([number('Rejected'),number('Inspected'),number('Invalid size'),number('History')],
  [[0,3,3,.1],[3,3,2.5,0],[null,3,3,null],[1,null,5,null]]);
 await assert.rejects(run({exposureSize:2}),/exceeds the subgroup size at worksheet row 2/);
 await assert.rejects(run({exposureColumnId:ids[2]}),/whole numbers/);
 await assert.rejects(run({exposureSize:.5}),/whole-number subgroup size/);
 await assert.rejects(run({exposureSize:5,historical:{mean:1.1}}),/between 0 and 1/);
 const points=stage(await run({exposureColumnId:ids[1],limitsSize:4})).points;
 assert.deepEqual(points.map(point=>point.value),[0,1,null,null]);
 assert.equal(points[0].i.lower,0);
 assert.equal(points[0].i.upper,1);
 assert.equal(points[2].exposure,3);
 assert.equal(points[2].i.upper,null);
 assert.equal(points[3].i.upper,null);
 for(const [mean,flag] of [[0,1],[1,0]]){
  const boundary=stage(await run({exposureColumnId:ids[1],historical:{mean}}));
  assert.deepEqual(boundary.points[flag].iSignals.map(rule=>rule.id),[1]);
 }
});

test('all four rules flag known patterns and runs stop at gaps and stage boundaries',async()=>{
 const rows=[
  [100,'A'], ...Array.from({length:9},()=>[55,'Run']),
  ...[40,41,42,43,44,45].map(value=>[value,'Trend']),
  ...Array.from({length:14},(_,i)=>[i%2?45:55,'Alternating']),
  [55,'Gap'],[55,'Gap'],[null,'Gap'],...Array.from({length:8},()=>[55,'Gap']),
 ];
 const {ids,run}=await setup([number('Rejected'),{name:'Stage',type:'text'}],rows);
 const data=await run({exposureSize:100,stageColumnId:ids[1],historical:{mean:.5},individualRules:allRules});
 const [single,runStage,trend,alternating,gap]=data.result.panels[0].stages;
 for(const [group,rule] of [[single,1],[runStage,2],[trend,3],[alternating,4]]){
  assert.ok(group.points.at(-1).iSignals.some(signal=>signal.id===rule));
  assert.equal(group.points.slice(0,-1).some(point=>point.iSignals.some(signal=>signal.id===rule)),false);
 }
 assert.equal(gap.points.some(point=>point.iSignals.length),false);
});

test('P Chart preserves mixed stage proportions, full precision exports, scale and zoom during replay',async()=>{
 const {ids,run,worker,createWorkerService}=await setup([number('Rejected'),number('Inspected'),{name:'Stage',type:'text'},number('History')],
  [[2,10,'A',.15],[3,20,'A',null],[12,20,'B',.3],[8,30,'B',null],[4,50,'A',null],[40,100,'A',null]]);
 const options={exposureColumnId:ids[1],stageColumnId:ids[2],individualRules:allRules};
 const data=await run({...options,historicalMeanColumnId:ids[3]});
 const centers=result=>result.result.panels[0].stages.map(item=>item.i.center);
 assert.deepEqual(centers(data),[.15,.4,.3]);
 const manual=await run({...options,historical:{mean:.3},stageHistorical:[
  {stage:'A',startRow:1,mean:.15},{stage:'B',startRow:3,estimate:true},
 ]});
 assert.deepEqual(centers(manual),centers(data));
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {P_CHART_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {imrCsv,imrFigure,imrWorksheet}=await import('../pyplot/core/imr-render.mjs');
 const graph=defaultGraphOptions();
 const figure=imrFigure(data,graph,720,420);
 assert.equal(figure.layout.yaxis.title.text,'Percent defective');
 assert.equal(figure.layout.yaxis.tickformat,'.2~%');
 assert.match(imrCsv(data)[0],/"Defective count","Subgroup size","Proportion defective","LCL","UCL","Point sigma","Test 1"/);
 assert.deepEqual(imrWorksheet(data,'points').rows.map(row=>row[4]),[1,2,3,4,5,6]);
 const imr={proportionScale:'proportion',split:'stage',splitPage:1,upperLimitColor:'#552299',
  diagnosticOpen:true,diagnosticStageRow:3,diagnosticPlotMethod:'hazen',
  zoom:[{id:'0/stacked/stage/0/1/pair',axes:{yaxis:[0,.9]}}]};
 const savedGraph={...graph,formatting:{...defaultPlotFormatting(graph.grid),imr}};
 assert.equal(imrFigure(data,savedGraph,720,420).layout.yaxis.title.text,'Proportion defective');
 const layout={navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false};
 const results={schemaVersion:P_CHART_WORKSPACE_VERSION,layout,open:['p'],active:'p',documents:[
  {id:'p',kind:'p-chart',title:'P Chart',request:data.request,graph:savedGraph,policy:'manual'},
 ]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const archive=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 const [saved]=archive.configuration.results.documents;
 for(const [key,value] of Object.entries(imr))assert.deepEqual(saved.graph.formatting.imr[key],value);
 assert.deepEqual(await restored('statisticalComputation',saved.request),data);
});
