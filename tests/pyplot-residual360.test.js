const assert=require('node:assert/strict');
const {test}=require('node:test');

test('Residual360 normalizes independent panel formatting and rejects invalid settings',async()=>{
 const {normalizeResidual360Options}=await import('../pyplot/core/residual360-options.mjs');
 const settings={panels:['probability','cook','acf'],columns:2,lags:12,
  axes:{cook:{x:[1,15],y:[0,null],title:'Influence',yGuide:.25}},guides:false};
 assert.deepEqual(normalizeResidual360Options(settings),settings);
 for(const options of [{panels:[]},{panels:['acf','acf']},{lags:81},{axes:{cook:{y:[3,2]}}},
  {axes:{predictor:{xGuide:Infinity}}}]){
  assert.throws(()=>normalizeResidual360Options(options),{code:'INVALID_RESULT_CONFIGURATION'});
 }
});

test('Residual360 validates the display mode and saved sizes for individual diagnostics',async()=>{
 const {normalizeResidual360Options}=await import('../pyplot/core/residual360-options.mjs');
 const settings={view:'separate',columns:4,separateColumns:2,panelSizes:{histogram:{width:640,height:480,locked:true}}};
 assert.deepEqual(normalizeResidual360Options(settings),settings);
 for(const invalid of [{view:'overlay'},{columns:5},{columns:2.5},{separateColumns:0},{separateColumns:5},
  {panelSizes:{unrecognized:{width:640,height:480}}},
  {panelSizes:{fitted:{width:200,height:480,locked:true}}}]){
  assert.throws(()=>normalizeResidual360Options(invalid),{code:'INVALID_RESULT_CONFIGURATION'});
 }
});

test('Residual360 autocorrelation uses all ordered residuals and handles undefined fits',async()=>{
 const {residualAutocorrelation}=await import('../pyplot/core/residual360.mjs');
 const actual=residualAutocorrelation([1,2,3,4],20);
 assert.deepEqual(actual,[1,.25,-.3,-.45]);
 assert.deepEqual(residualAutocorrelation([3,3,3],4),[]);
 assert.deepEqual(residualAutocorrelation([1,2],4),[]);
});

test('Residual360 uses the fitted rows for all ten panels and preserves worksheet identities',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {computeScatter,normalizeScatterRequest,scatterRequest}=await import('../pyplot/core/scatterplot.mjs');
 const {createPlotlyThemeTemplate}=await import('../pyplot/core/plotly-theme-adapter.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {residualSeries}=await import('../pyplot/core/simple-regression-render.mjs');
 const {RESIDUAL_PANELS}=await import('../pyplot/core/residual360.mjs');
 const worker=createWorkerService();
 const sheet=worker('register',{input:{name:'Residual test',source:{kind:'sample'},columns:[
  {name:'X',type:'number'},{name:'Y',type:'number'},{name:'Group',type:'text'},
 ],rows:[[1,2,'A'],[null,10,'A'],[2,5,'A'],[3,7,'A'],[4,7,'A'],[5,12,'A']]}});
 const request=scatterRequest(sheet,sheet.columns[0].id,sheet.columns[1].id);
 request.options={linearFit:'all',regression:{level:.95,dashboard:'residual360'}};
 const data=await computeScatter({metadata:()=>sheet,statisticalComputation:request=>worker('statisticalComputation',request)},normalizeScatterRequest(request));
 const graph=defaultGraphOptions();
 const template=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
 const series=residualSeries(data,graph,template,null,new Set(),RESIDUAL_PANELS,true);
 assert.equal(new Set(series.map(trace=>trace.xaxis)).size,10);
 const markers=axis=>series.find(trace=>trace.xaxis===axis&&trace.mode==='markers');
 assert.deepEqual(markers('x10').customdata,[1,3,4,5,6]);
 assert.deepEqual(markers('x9').x,[2,5,7,7,12]);
 assert.equal(series.find(trace=>trace.type==='bar').y.reduce((sum,count)=>sum+count,0),5);
 const source=markers('x7');
 assert.ok(source.y.every((value,i)=>value===data.result.regression.cooks[i]));

 const noStandardized={...data,result:{...data.result,regression:{
  ...data.result.regression,standardized:new Float64Array(5).fill(NaN),
 }}};
 const standardized={...graph,formatting:{regressionStyle:{standardized:true}}};
 const available=residualSeries(noStandardized,standardized,template,null,new Set(),RESIDUAL_PANELS,true);
 assert.deepEqual(available.find(trace=>trace.xaxis==='x9'&&trace.mode==='markers').customdata,[1,3,4,5,6]);
 assert.ok(!available.some(trace=>trace.xaxis==='x2'||trace.type==='bar'));

 const acfPanel=RESIDUAL_PANELS.filter(([key])=>key==='acf');
 const acf=residualSeries(data,graph,template,null,new Set(),acfPanel,true);
 assert.ok(acf.length>1&&acf.every(trace=>trace.legendgroup==='0'));
 assert.equal(acf.filter(trace=>trace.showlegend).length,1);
 assert.ok(acf.find(trace=>trace.showlegend).name);

 const histogram=RESIDUAL_PANELS.filter(([key])=>key==='histogram');
 const chart={...graph,formatting:{regressionStyle:{dashboard:{axes:{histogram:{x:[-10,10]}}}}}};
 const marks=residualSeries(data,chart,template,null,new Set(),histogram,true);
 const fit=marks.find(trace=>trace.mode==='lines');
 assert.deepEqual([fit.x[0],fit.x.at(-1)],[-10,10]);
 assert.equal(fit.y.indexOf(Math.max(...fit.y)),fit.x.indexOf(0));
 assert.deepEqual(marks.find(trace=>trace.type==='bar').y,series.find(trace=>trace.type==='bar').y);
});
