const assert=require('node:assert/strict');
const {test}=require('node:test');
const transcription=require('./fixtures/pyplot-transcription-errors.json');
const medication=require('./fixtures/pyplot-medication-errors.json');

const rules=[{id:1,k:3},{id:2,k:9},{id:3,k:6},{id:4,k:14}];
const number=name=>({name,type:'number'});
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-12,`${actual} differs from ${expected}`);

async function fixture(columns,rows){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 const dataset=await worker('register',{input:{name:'Defect observations',source:{kind:'sample'},columns,rows}});
 const ids=dataset.columns.map(column=>column.id);
 const source={datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:ids[0]};
 const run=options=>worker('statisticalComputation',{schemaVersion:1,method:'u-chart',methodVersion:1,source,options});
 return {worker,ids,run,createWorkerService};
}

const sample=()=>fixture([number('Errors'),number('Number of Pages')],transcription.errors.map((count,i)=>[count,transcription.pages[i]]));
const phase=data=>data.result.panels[0].stages[0];
const flags=(stage,rule)=>stage.points.filter(point=>point.iSignals.some(test=>test.id===rule)).map(point=>point.row);

test('stage preview preserves duplicate overrides for validation and clears stale column rates',async()=>{
 const {JSDOM}=require('jsdom');
 const {createUChartStageSettings}=await import('../pyplot/core/u-chart-stage-settings.mjs');
 const {window}=new JSDOM();
 const {document}=window;
 const settings=createUChartStageSettings(document,document.body,()=>{});
 settings.state(true,false,false);
 settings.replace([{stage:'Before',startRow:'01',mean:.2},{stage:'Before',startRow:1,mean:.4}]);
 const panels=[{stages:[{label:'Before',startRow:1,historicalMean:true,i:{center:.16}},
  {label:'After',startRow:3,historicalMean:false,i:{center:.3}}]}];
 settings.load(panels);
 assert.deepEqual(settings.options(),[{stage:'Before',startRow:1,mean:.2},{stage:'Before',startRow:1,mean:.4}]);
 assert.equal(document.querySelectorAll('tbody tr').length,3);
 settings.state(true,true,false);
 assert.equal(document.querySelectorAll('tbody tr:not([hidden])').length,3);
 assert.match(document.querySelector('tbody').textContent,/0\.16/);
 settings.invalidate();
 assert.equal(document.querySelectorAll('tbody tr:not([hidden])').length,0);
 assert.doesNotMatch(document.querySelector('tbody').textContent,/0\.16/);
 window.close();
});

test('missing counts preserve known exposure but contribute no rate, limit or signal',async()=>{
 const {ids,run}=await fixture([number('Errors'),number('Pages')],[[1,10],[2,20],[null,30],[3,null],[5,50]]);
 for(const limitsSize of [null,25]){
  const data=await run({exposureColumnId:ids[1],limitsSize});
  close(phase(data).i.center,.1);
  const [, ,missingCount,missingExposure]=phase(data).points;
  assert.equal(missingCount.exposure,30);
  assert.equal(missingExposure.exposure,null);
  for(const point of [missingCount,missingExposure]){
   assert.equal(point.value,null);
   assert.equal(point.i.lower,null);
   assert.equal(point.i.upper,null);
   assert.deepEqual(point.iSignals,[]);
  }
 }
});

test('rare defect diagnostics mark an unrepresentable upper reference limit as unavailable',async()=>{
 const {uChartDiagnostic}=await import('../pyplot/core/u-chart-diagnostic.mjs');
 const points=Array.from({length:4000},(_,i)=>({row:i+1,estimate:true,exposure:10,raw:i===0?1:0,value:i===0?.1:0}));
 const diagnostic=uChartDiagnostic(points);
 assert.equal(diagnostic.upper,null);
 assert.equal(diagnostic.lower,60);
 assert.equal(diagnostic.decision,'unavailable');
});

test('Transcription Errors matches the published Minitab rate and signals with subgroup-specific limits',async()=>{
 const {ids,run}=await sample();
 const data=await run({exposureColumnId:ids[1],individualRules:rules.slice(0,2)});
 assert.equal(data.observations.included,25);
 const stage=phase(data);
 const expected=transcription.errors.reduce((a,b)=>a+b,0)/transcription.pages.reduce((a,b)=>a+b,0);
 close(stage.i.center,expected);
 assert.equal(stage.i.center.toFixed(3),'0.238');
 for(const [index,point] of stage.points.entries()){
  const exposure=transcription.pages[index],sigma=Math.sqrt(expected/exposure);
  close(point.value,transcription.errors[index]/exposure);
  close(point.i.scale,sigma);
  close(point.i.lower,Math.max(0,expected-3*sigma));
  close(point.i.upper,expected+3*sigma);
 }
 assert.deepEqual(flags(stage,1),transcription.test1);
 assert.deepEqual(flags(stage,2),[]);
 const {imrCsv,imrWorksheet}=await import('../pyplot/core/imr-render.mjs');
 assert.match(imrCsv(data)[0],/"Defect count","Subgroup size","Defects per unit","LCL","UCL","Point sigma","Test 1"/);
 assert.deepEqual(imrWorksheet(data,'signals').rows.map(item=>item[4]),transcription.test1);
 const visualOnly=await run({exposureColumnId:ids[1],individualRules:rules.slice(0,2),
  sigmaGuides:[1,2],individualBounds:{lower:.01,upper:.42},last:5});
 assert.deepEqual(phase(visualOnly),stage);
 const fixed=await run({exposureColumnId:ids[1],limitsSize:28,individualRules:rules.slice(0,2)});
 assert.deepEqual(phase(fixed).points.map(point=>point.value),stage.points.map(point=>point.value));
 assert.equal(new Set(phase(fixed).points.map(point=>point.i.upper)).size,1);
 assert.ok(fixed.warnings.includes('U_CHART_FIXED_SIZE_VARIATION'));
});

test('U Chart handles stages, multiple measurements, and missing exposure without renumbering rows',async()=>{
 const {ids,run}=await fixture([number('Errors'),number('Pages'),{name:'Stage',type:'text'},number('Other errors'),number('Historical rates')],
  [[0,20,'Before',1,.15],[8,40,'Before',3,.2],[5,20,'After',1,.35],[6,null,'After',2,null],[7,30,'Before',8,null]]);
 const options={exposureColumnId:ids[1],stageColumnId:ids[2],measurements:[ids[0],ids[3]],estimateMode:'omit',estimateRows:'2'};
 const result=await run(options);
 assert.equal(result.result.panels.length,2);
 assert.deepEqual(result.result.panels[0].stages.map(stage=>stage.startRow),[1,3,5]);
 assert.equal(phase(result).i.center,0);
 assert.equal(phase(result).points[1].i.upper,0);
 assert.deepEqual(flags(phase(result),1),[2]);
 assert.equal(result.result.panels[0].stages[1].points[1].row,4);
 assert.equal(result.result.panels[0].stages[1].points[1].value,null);
 assert.ok(result.warnings.includes('U_CHART_MISSING_EXPOSURE'));
 const manual=await run({...options,stageHistorical:[{stage:'Before',startRow:5,mean:.25}]});
 assert.deepEqual(manual.result.panels[0].stages.map(stage=>stage.i.center),[0,.25,.25]);
 const historic=await run({...options,historicalMeanColumnId:ids[4]});
 assert.deepEqual(historic.result.panels[0].stages.map(stage=>stage.i.center),[.15,.2,.35]);
 const fixed=await run({exposureSize:10.5});
 close(phase(fixed).points[2].value,5/10.5);
 await assert.rejects(run({}),/choose an exposure column/i);
 await assert.rejects(run({exposureSize:0}),/positive subgroup size/);
 await assert.rejects(run({exposureSize:2,exposureColumnId:ids[1]}),/choose an exposure column/i);
});

test('U Chart replays its worksheet source, options, limit styling, split and zoom',async()=>{
 const {worker,ids,run,createWorkerService}=await sample();
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {U_CHART_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {imrFigure,imrSourceRows}=await import('../pyplot/core/imr-render.mjs');
 const data=await run({exposureColumnId:ids[1],limitsSize:30,sigmaGuides:[1,2],individualRules:rules});
 const graph={...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),imr:{
  split:'count',splitCount:5,splitPage:1,upperLimitColor:'#552299',upperLimitDash:'dot',upperLimitWidth:2,
  zoom:[{id:'0/stacked/count/5/1/pair',axes:{xaxis:[6,9],yaxis:[.05,.8]}}],
 }}};
 const view=imrFigure(data,graph,720,440);
 assert.deepEqual(view.traces.find(trace=>trace.name==='Defects per unit').x,[6,7,8,9,10]);
 assert.deepEqual(view.traces.find(trace=>trace.name==='UCL').line,{color:'#552299',dash:'dot',width:2,shape:'hv'});
 assert.equal(view.layout.yaxis2,undefined);
 assert.deepEqual(imrSourceRows(phase(data),5,'i'),[6]);
 const results={schemaVersion:U_CHART_WORKSPACE_VERSION,layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  open:['u'],active:'u',documents:[{id:'u',kind:'u-chart',title:'Transcription Errors',request:data.request,graph,policy:'manual'}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const archive=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 const [saved]=archive.configuration.results.documents;
 assert.equal(saved.graph.formatting.imr.splitPage,1);
 assert.equal(saved.graph.formatting.imr.upperLimitColor,'#552299');
 assert.deepEqual(saved.graph.formatting.imr.zoom,graph.formatting.imr.zoom);
 assert.deepEqual(await restored('statisticalComputation',saved.request),data);
 const legacy=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{
  results:{...results,schemaVersion:57},
 }});
 const legacyWorker=createWorkerService({portableImportsEnabled:true});
 const legacyArchive=await legacyWorker('workspacePersistence',{action:'importPortable',confirmed:true,blob:legacy.blob});
 assert.deepEqual(await legacyWorker('statisticalComputation',legacyArchive.configuration.results.documents[0].request),data);
});

test('blank worksheet rates estimate individual stages and an explicit estimate overrides a global rate',async()=>{
 const {ids,run,worker,createWorkerService}=await fixture(
  [number('Errors'),number('Pages'),{name:'Stage',type:'text'},number('Rate')],
  [[2,10,'A',.16],[3,20,'A',null],[8,20,'B',.34],[6,30,'B',null],[7,30,'A',null],[10,20,'A',null]]);
 const options={exposureColumnId:ids[1],stageColumnId:ids[2]};
 const stages=data=>data.result.panels[0].stages.map(stage=>[stage.label,stage.startRow,stage.i.center,stage.historicalMean]);
 const mixed=await run({...options,historicalMeanColumnId:ids[3]});
 assert.deepEqual(stages(mixed),[['A',1,.16,true],['B',3,.28,false],['A',5,.34,true]]);
 const request={...options,historical:{mean:.21},stageHistorical:[
  {stage:'A',startRow:1,mean:.16},{stage:'B',startRow:3,estimate:true},{stage:'A',startRow:5,mean:.34},
 ]};
 const data=await run(request);
 assert.deepEqual(stages(data),stages(mixed));
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {U_CHART_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const graph=defaultGraphOptions();
 const results={schemaVersion:U_CHART_WORKSPACE_VERSION,layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  open:['u'],active:'u',documents:[{id:'u',kind:'u-chart',title:'Mixed stage rates',request:data.request,graph,policy:'manual'}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const archive=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 const [saved]=archive.configuration.results.documents;
 assert.deepEqual(await restored('statisticalComputation',saved.request),data);
});

test('U Chart Diagnostic reproduces Minitab Medication Errors and uses the selected baseline',async()=>{
 const {ids,run}=await fixture([number('Errors'),number('Patients')],
  medication.errors.map((count,i)=>[count,medication.patients[i]]));
 const request={exposureColumnId:ids[1]};
 const diagnostic=phase(await run(request)).diagnostic;
 assert.equal(diagnostic.baseline,32);
 assert.equal(Number(diagnostic.ratio.toFixed(1)),medication.ratioPercent);
 assert.equal(Number(diagnostic.upper.toFixed(1)),medication.upperPercent);
 assert.equal(diagnostic.lower,60);
 assert.equal(diagnostic.decision,'over');
 assert.equal(diagnostic.points.filter(point=>point.inFit).length,16);
 assert.deepEqual(diagnostic.points.map(point=>point.row).sort((a,b)=>a-b),Array.from({length:32},(_,index)=>index+1));
 const selected=phase(await run({...request,estimateMode:'omit',estimateRows:'1'})).diagnostic;
 assert.equal(selected.baseline,31);
 assert.equal(selected.points.some(point=>point.row===1),false);
 const tied=await fixture([number('Errors'),number('Exposure')],Array.from({length:12},(_,index)=>[100+(index%3),100]));
 const under=phase(await tied.run({exposureColumnId:tied.ids[1]})).diagnostic;
 assert.equal(under.decision,'under');
 assert.equal(new Set(under.points.slice(0,4).map(point=>point.score)).size,1);
 const short=await run({...request,estimateMode:'include',estimateRows:'1:3'});
 assert.equal(phase(short).diagnostic,null);
});
