const assert=require('node:assert/strict');
const {test}=require('node:test');
const fixture=require('./fixtures/pyplot-reference/quantile-regression-v1.json');

test('linear quantile regression attains independent HiGHS and R pinball objectives',async()=>{
 const {fitQuantileRegression,normalizeQuantileRegression}=await import('../pyplot/core/quantile-regression.mjs');
 for(const sample of fixture.cases){
  const x=Float64Array.from(sample.rows,row=>row[0]),y=Float64Array.from(sample.rows,row=>row[1]);
  const config=normalizeQuantileRegression({quantiles:sample.models.map(model=>model.q)});
  const result=await fitQuantileRegression({x,y},config,async()=>{});
  for(const [i,model] of result.models.entries()){
   const ref=sample.models[i];
   assert.ok(!model.reason,sample.name+' τ '+ref.q+' '+model.reason);
   assert.ok(Math.abs(model.meanLoss-ref.meanLoss)<1e-8,sample.name+' τ '+ref.q);
   assert.ok(Math.abs(model.meanLoss-ref.rMeanLoss)<1e-8,sample.name+' R τ '+ref.q);
   assert.ok(model.meanLoss<=model.baselineLoss+1e-10);
   const loss=sample.rows.reduce((sum,[x,y])=>{
    const residual=y-(model.intercept+x*model.slope);
    return sum+Math.max(model.q*residual,(model.q-1)*residual);
   },0)/x.length;
   assert.ok(Math.abs(loss-model.meanLoss)<1e-8);
  }
 }
});

test('quantile regression validates its options and reports degenerate or cancelled fits',async()=>{
 const {fitQuantileRegression,normalizeQuantileRegression,parseRegressionQuantiles}=await import('../pyplot/core/quantile-regression.mjs');
 const config=parseRegressionQuantiles('.75, .25 .5');
 assert.deepEqual(config.quantiles,[.25,.5,.75]);
 for(const options of [{version:2},{quantiles:[0,.5]},{quantiles:[.5,1]},{quantiles:[.5,.5]}, {seed:42}]){
  assert.throws(()=>normalizeQuantileRegression(options),{code:'INVALID_STATISTICAL_REQUEST'});
 }
 assert.throws(()=>parseRegressionQuantiles('0x1'),{code:'INVALID_STATISTICAL_REQUEST'});
 const run=(x,y)=>fitQuantileRegression({x,y},config,async()=>{});
 assert.ok((await run([1],[3])).models.every(model=>model.reason));
 assert.ok((await run([1,1,1],[1,2,3])).models.every(model=>model.reason));
 const exact=(await run([-1,0,1,2],[-1,1,3,5])).models;
 for(const model of exact){
  assert.ok(Math.abs(model.slope-2)<1e-9);
  assert.ok(Math.abs(model.intercept-1)<1e-9);
  assert.ok(model.meanLoss<1e-9);
 }
 assert.equal((await run([1,2,3],[0,0,0])).models[0].pseudoR1,null);
 const subnormal=(await run([1e-320,2e-320,3e-320],[1e-320,2e-320,3e-320])).models;
 assert.ok(subnormal.every(model=>Math.abs(model.slope-1)<1e-9));
 await assert.rejects(fitQuantileRegression({x:[1,2,3],y:[3,5,2]},config,async()=>{
  throw Object.assign(new Error('cancelled'),{code:'ABORTED'});
 }),{code:'ABORTED'});
});

test('the shared worker and workspace preserve eligible pairs, versioned fit settings and model CSV',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {computeScatter,normalizeScatterRequest,scatterRequest}=await import('../pyplot/core/scatterplot.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {normalizeResultWorkspace,QUANTILE_REGRESSION_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {quantileRegressionCsv}=await import('../pyplot/core/quantile-regression-report.mjs');
 const worker=createWorkerService();
 const sheet=worker('register',{input:{name:'Quantile test',source:{kind:'sample'},columns:[
  {name:'X',type:'number'},{name:'Y',type:'number'},
 ],rows:[[1,2],[null,4],[2,5],[3,5],[4,9],[5,12]]}});
 const paired=scatterRequest(sheet,sheet.columns[0].id,sheet.columns[1].id);
 const request=normalizeScatterRequest({...paired,options:{quantileRegression:{quantiles:[.5,.9]}}});
 assert.throws(()=>normalizeScatterRequest({...request,options:{...request.options,linearFit:'all'}}),
  {code:'INVALID_STATISTICAL_REQUEST'});
 const api={metadata:()=>sheet,statisticalComputation:request=>worker('statisticalComputation',request)};
 const data=await computeScatter(api,request);
 assert.equal(data.observations.included,5);
 assert.deepEqual([...data.result.alignment.sourceIndices],[0,2,3,4,5]);
 const saved={schemaVersion:QUANTILE_REGRESSION_WORKSPACE_VERSION,documents:[
  {id:'quantile-1',title:'Quantile Regression Plot',kind:'scatterplot',request,policy:'manual',graph:defaultGraphOptions()},
 ],open:['quantile-1'],active:'quantile-1',layout:{navigator:20,results:50,navigatorCollapsed:false,worksheetCollapsed:false}};
 const restored=normalizeResultWorkspace(saved);
 assert.deepEqual(restored.documents[0].request,request);
 assert.throws(()=>normalizeResultWorkspace({...saved,schemaVersion:40}),{code:'INVALID_RESULT_CONFIGURATION'});
 const recomputed=await computeScatter(api,restored.documents[0].request);
 assert.deepEqual(recomputed.result.quantileRegression,data.result.quantileRegression);
 assert.equal(quantileRegressionCsv(data).length,3);
});
