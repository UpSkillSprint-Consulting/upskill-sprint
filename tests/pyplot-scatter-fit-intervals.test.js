const assert=require('node:assert/strict');
const {test}=require('node:test');

test('linear fit uses pointwise Student t intervals and supports each display mode',async()=>{
 const {fitScatterLines}=await import('../pyplot/core/scatter-linear-fit.mjs');
 const data={x:[1,2,3,4,5],y:[2,1,4,3,5]};
 const compute=async mode=>(await fitScatterLines(data,null,async()=>{},mode))[0];
 const {intervals}=await compute('both');
 const middle=intervals.x.indexOf(3);
 const t=3.182446305284263; // two-sided 95%, df = 3
 const check=(value,expected)=>assert.ok(Math.abs(value-expected)<1e-10);
 check(intervals.confidence.lower[middle],3-t*Math.sqrt(1.2/5));
 check(intervals.prediction.upper[middle],3+t*Math.sqrt(1.2*(1+1/5)));
 check(intervals.confidence.upper[0],1.4+t*Math.sqrt(1.2*(1/5+4/10)));
 assert.deepEqual((await compute('confidence')).intervals,{x:intervals.x,confidence:intervals.confidence});
 assert.deepEqual((await compute('prediction')).intervals,{x:intervals.x,prediction:intervals.prediction});
 assert.equal((await compute()).intervals,undefined);
 const [short]=await fitScatterLines({x:[1,2],y:[1,2]},null,async()=>{},'both');
 assert.equal(short.ok,true);
 assert.match(short.intervalReason,/three eligible pairs/);
 for(const [n,expected] of [[57,2.004044783289146],[102,1.9839715184496334]]){
  const x=Array.from({length:n},(_,i)=>i);
  const y=x.map(i=>i%3);
  const [fitted]=await fitScatterLines({x,y},null,async()=>{},'prediction');
  const residualError=Math.sqrt(y.reduce((s,value,i)=>s+(value-fitted.slope*x[i]-fitted.intercept)**2,0)/(n-2));
  const spread=(fitted.intervals.prediction.upper[0]-fitted.intervals.prediction.lower[0])/2;
  const leverage=1/n+(n-1)**2/4/(n*(n*n-1)/12);
  assert.ok(Math.abs(spread/(residualError*Math.sqrt(1+leverage))-expected)<1e-6);
 }
});

test('scatter regression display settings round trip and reject incompatible fit methods',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {scatterRequest,normalizeScatterRequest}=await import('../pyplot/core/scatterplot.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Regression reference',source:{kind:'sample'},
  columns:[{name:'X',type:'number'},{name:'Y',type:'number'},{name:'Group',type:'text'}],
  rows:[[1,2,'A'],[2,1,'A'],[3,4,'A'],[4,3,'A'],[5,5,'A'],[1,3,'B'],[2,2,'B'],[3,5,'B']]}});
 const base=scatterRequest(dataset,...dataset.columns.map(column=>column.id));
 const request=normalizeScatterRequest({...base,options:{...base.options,
  linearFit:'category',fitIntervals:'both',fitEquation:true,fitRSquared:true}});
 const result=await worker('statisticalComputation',request);
 assert.deepEqual(result.result.fits.map(fit=>[fit.label,fit.n,Boolean(fit.intervals?.prediction)]),[['A',5,true],['B',3,true]]);
 const document={id:'regression',title:'Regression',kind:'scatterplot',request,policy:'manual',
  graph:{title:'',horizontalLabel:'',verticalLabel:'',grid:true,legend:true,presetId:'ocean-analytics',overrides:{}}};
 const results={schemaVersion:16,documents:[document],open:[document.id],active:document.id,
  layout:{navigator:23,results:58,navigatorCollapsed:true,worksheetCollapsed:false}};
 const saved=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const target=createWorkerService({portableImportsEnabled:true});
 const replay=await target('workspacePersistence',{action:'importPortable',confirmed:true,blob:saved.blob});
 assert.deepEqual(replay.configuration.results,results);
 assert.throws(()=>normalizeScatterRequest({...base,options:{fitIntervals:'both'}}),{code:'INVALID_STATISTICAL_REQUEST'});
 assert.throws(()=>normalizeScatterRequest({...base,options:{fitEquation:true}}),{code:'INVALID_STATISTICAL_REQUEST'});
});

test('simple regression computes OLS, inference and influence from the pinned rows',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {scatterRequest,normalizeScatterRequest}=await import('../pyplot/core/scatterplot.mjs');
 const {regressionResidualCsv}=await import('../pyplot/core/simple-regression-render.mjs');
 const {regressionReport,regressionSummaryText}=await import('../pyplot/core/simple-regression-report.mjs');
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {SIMPLE_REGRESSION_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'OLS reference',source:{kind:'sample'},
  columns:[{name:'Predictor',type:'number'},{name:'Response',type:'number'},{name:'Group',type:'text'}],
  rows:[[1,2,'A'],[2,4,'A'],[3,null,'A'],[3,5,'A'],[4,4,'A'],[5,5,'A'],
   [1,7,'B'],[2,5,'B'],[3,6,'B'],[4,2,'B'],[5,1,'B'],[1,4,'Constant X'],[1,6,'Constant X']]}});
 const metadata={xColumn:dataset.columns[0],yColumn:dataset.columns[1]};
 const base=scatterRequest(dataset,...dataset.columns.map(column=>column.id));
 const configuration={...base.options,regression:{level:.9},linearFit:'category',fitIntervals:'both'};
 const request=normalizeScatterRequest({...base,options:configuration});
 const result=await worker('statisticalComputation',request);
 const [a,b,constant]=result.result.fits;
 const near=(actual,expected,tolerance=1e-8)=>assert.ok(Math.abs(actual-expected)<tolerance,actual+' vs '+expected);
 assert.equal(a.n,5);
 near(a.slope,.6);near(a.intercept,2.2);near(a.rSquared,.6);near(a.ols.adjustedR2,7/15);
 near(a.ols.residualSS,2.4);near(a.ols.modelSS,3.6);near(a.ols.residualSE,Math.sqrt(.8));
 near(a.ols.f,4.5);near(a.ols.p,.1240270627);
 near(a.ols.conditionNumber,(60+Math.sqrt(3400))/(2*Math.sqrt(50)));
 near(a.ols.diagnostics.durbinWatson,2.0166666667);
 assert.equal(a.ols.df,3);
 near(a.ols.coefficients[1].lower,.6-2.3533634348*Math.sqrt(.08));
 const middle=a.intervals.x.findIndex(x=>Math.abs(x-3)<1e-8);
 near(a.intervals.confidence.lower[middle],4-2.3533634348*Math.sqrt(.8/5));
 near(a.intervals.prediction.lower[middle],4-2.3533634348*Math.sqrt(.8*1.2));
 assert.ok(b.slope<0);
 assert.match(constant.reason,/distinct X/);
 const rows=result.result.regression;
 near(rows.leverage[0],.6);near(rows.residual[0],-.8);near(rows.standardized[0],-Math.SQRT2);
 near(rows.cooks[0],1.5);
 const csv=(await regressionResidualCsv({...result,...metadata})).join('');
 const observation=csv.split('\r\n').find(row=>row.startsWith('4,"A",3,5,')).split(',');
 near(Number(observation[4]),4);near(Number(observation[5]),1);
 assert.match(regressionSummaryText({...result,...metadata}),/90% coefficient confidence intervals/);
 const report=regressionReport({...result,...metadata});
 assert.equal(report.models[0].fit.find(([label])=>label==='R²')[1],'0.6');
 assert.equal(report.models[0].coefficients.rows.length,2);
 assert.equal(report.models[0].diagnostics.length,8);
 assert.match(report.models[2].warning,/distinct X/);
 const pooled=await worker('statisticalComputation',{...base,options:{...configuration,linearFit:'all'}});
 assert.equal(pooled.result.fits.length,1);
 assert.equal(pooled.result.fits[0].n,12);
 assert.ok(Number.isFinite(pooled.result.fits[0].ols.diagnostics.omnibus));
 for(const fitIntervals of ['confidence','prediction',undefined]){
  const options={...configuration};delete options.fitIntervals;
  if(fitIntervals)options.fitIntervals=fitIntervals;
  const mode=await worker('statisticalComputation',{...base,options});
  assert.deepEqual(Object.keys(mode.result.fits[0].intervals??{}),fitIntervals?['x',fitIntervals]:[]);
 }
 assert.throws(()=>normalizeScatterRequest({...base,options:{...configuration,regression:{level:1}}}),{code:'INVALID_STATISTICAL_REQUEST'});
 assert.throws(()=>normalizeScatterRequest({...base,options:{...configuration,dateX:true}}),{code:'INVALID_STATISTICAL_REQUEST'});
 const graph={...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),regressionStyle:{
  lineColor:'#2467ab',confidenceOpacity:.3,predictionOpacity:.15,standardized:true,bins:12,
 }}};
 const documents=[{id:'ols',title:'Linear Regression',kind:'scatterplot',request,policy:'manual',graph,showDataSummary:true}];
 const results={schemaVersion:SIMPLE_REGRESSION_WORKSPACE_VERSION,documents,open:['ols'],active:'ols',
  layout:{navigator:24,results:58,navigatorCollapsed:false,worksheetCollapsed:false}};
 const stored=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const reader=createWorkerService({portableImportsEnabled:true});
 const reopened=await reader('workspacePersistence',{action:'importPortable',confirmed:true,blob:stored.blob});
 assert.deepEqual(reopened.configuration.results,results);
 assert.deepEqual(await reader('statisticalComputation',request),result);
});
