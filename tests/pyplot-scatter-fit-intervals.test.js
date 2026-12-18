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
