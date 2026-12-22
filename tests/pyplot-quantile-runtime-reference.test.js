const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {test}=require('node:test');
const reference=require('./fixtures/pyplot-reference/quantile-runtime-v1.json');

test('QR04 uses the reviewed HiGHS distribution bytes',()=>{
 const assets={
  'highs.mjs':'f2bdfd071d19c3745756a087026589e9240f329e38315a86f626823ae78a4036',
  'highs.wasm':'f13134e3e335e7bad984ff12abeb41e86e0eeeb1752ae8a85322cc6839df8acd',
 };
 for(const [file,expected] of Object.entries(assets)){
  const bytes=readFileSync(join(__dirname,'../vendor/highs-1.15.4',file));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),expected,file);
 }
});

function syntheticCases({dataSeed,splitSeed,rows,training}){
 const input=[];
 let state=dataSeed;
 for(let i=0;i<rows;i++){
  state=(state*48271)%2147483647;
  const x=((i*137)%997-498)/64,noise=(state%513-256)/128;
  input.push([x,8+x*1.75+(.625+.1875*Math.abs(x))*noise]);
 }
 const order=Array.from({length:rows},(_,i)=>i);
 state=splitSeed;
 for(let i=rows-1;i>0;i--){
  state=(state*48271)%2147483647;
  const swap=state%(i+1);
  [order[i],order[swap]]=[order[swap],order[i]];
 }
 const ascending=(a,b)=>a-b;
 return {input,train:order.slice(0,training).sort(ascending),holdout:order.slice(training).sort(ascending)};
}

test('QR04 worker matches a versioned external reference with isolated training and holdout rows',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {scatterRequest,normalizeScatterRequest}=await import('../pyplot/core/scatterplot.mjs');
 const {input,train,holdout}=syntheticCases(reference);
 assert.equal(train.length,336);
 assert.equal(holdout.length,144);
 assert.equal(new Set([...train,...holdout]).size,input.length);
 const bytes=Buffer.alloc(input.length*20);
 input.forEach(([x,y],i)=>{bytes.writeDoubleLE(x,i*16);bytes.writeDoubleLE(y,i*16+8);});
 [...train,...holdout].forEach((row,i)=>bytes.writeUInt32LE(row,input.length*16+i*4));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),reference.inputSha256);

 const dispatch=createWorkerService();
 const dataset=dispatch('register',{input:{name:'QR04 training rows only',source:{kind:'sample'},
  columns:[{name:'Predictor',type:'number'},{name:'Response',type:'number'}],rows:train.map(row=>input[row])}});
 const base=scatterRequest(dataset,dataset.columns[0].id,dataset.columns[1].id);
 const request=normalizeScatterRequest({...base,options:{quantileRegression:{quantiles:reference.models.map(model=>model.q)}}});
 assert.throws(()=>normalizeScatterRequest({...request,options:{quantileRegression:{...request.options.quantileRegression,engine:'python'}}}),
  {code:'INVALID_STATISTICAL_REQUEST'});
 const output=await dispatch('statisticalComputation',request);
 assert.equal(output.observations.included,train.length);
 assert.equal(output.result.quantileRegression.models.length,reference.models.length);
 for(const [i,model] of output.result.quantileRegression.models.entries()){
  const expected=reference.models[i];
  assert.equal(model.q,expected.q);
  assert.ok(Math.abs(model.meanLoss-expected.trainLoss)<1e-8,'training τ '+model.q);
  const tested=holdout.reduce((loss,row)=>{
   const [x,y]=input[row],residual=y-(model.intercept+x*model.slope);
   return loss+Math.max(model.q*residual,(model.q-1)*residual);
  },0)/holdout.length;
  assert.ok(Math.abs(tested-expected.holdoutLoss)<1e-8,'holdout τ '+model.q);
 }
 await dispatch.closePersistence();
});

test('QR04 sparse multivariable adapter matches HiGHS objectives on an independently generated design',async()=>{
 const {fitMultivariableQuantiles}=await import('../pyplot/core/quantile-multivariable-adapter.mjs');
 const {input,train,holdout}=syntheticCases(reference);
 const featureRows=input.map(([x,y],i)=>{
  const treatment=i%3===1?1:0,signal=((i*19)%41-20)/8;
  return {x:[1,x,x*x,treatment,x*treatment,signal],y:y+.2*x*x+2*treatment-x*treatment+.3*signal};
 });
 const design=Array.from({length:6},(_,col)=>Float64Array.from(train,row=>featureRows[row].x[col]));
 const response=Float64Array.from(train,row=>featureRows[row].y);
 const request={design,response,quantiles:reference.multivariable.map(model=>model.q)};
 const result=await fitMultivariableQuantiles(request);
 assert.deepEqual(await fitMultivariableQuantiles(request),result);
 assert.equal(result.solver,'1.15.1');
 for(const [i,model] of result.models.entries()){
  const expected=reference.multivariable[i];
  assert.equal(model.q,expected.q);
  assert.ok(Math.abs(model.meanLoss-expected.trainingLoss)<1e-8,'multivariable training τ '+model.q);
  const loss=holdout.reduce((sum,row)=>{
   const {x,y}=featureRows[row];
   const residual=y-x.reduce((value,term,j)=>value+term*model.coefficients[j],0);
   return sum+Math.max(model.q*residual,(model.q-1)*residual);
  },0)/holdout.length;
  assert.ok(Math.abs(loss-expected.holdoutLoss)<1e-8,'multivariable holdout τ '+model.q);
 }
 const scaled=await fitMultivariableQuantiles({...request,design:design.map((col,i)=>
  Float64Array.from(col,x=>i===1?x*1e10:i===2?x*1e-10:x))});
 assert.ok(scaled.models.every((model,i)=>Math.abs(model.meanLoss-result.models[i].meanLoss)<1e-8));
 await assert.rejects(fitMultivariableQuantiles({...request,design:[...design,design[1]]}),{code:'QUANTILE_RANK_DEFICIENT'});
 await assert.rejects(fitMultivariableQuantiles({...request,weights:response}),{code:'INVALID_STATISTICAL_REQUEST'});
 await assert.rejects(fitMultivariableQuantiles({...request,response:new Float64Array(2001)}),{code:'STATISTICAL_RESOURCE_LIMIT'});
});

test('QR04 multivariable adapter admits a nonunique optimum without assuming specific coefficients',async()=>{
 const {fitMultivariableQuantiles}=await import('../pyplot/core/quantile-multivariable-adapter.mjs');
 const response=Float64Array.from([0,2,1,3,3,5,4,6]);
 const design=[new Float64Array(8).fill(1),Float64Array.from([0,0,1,1,0,0,1,1]),
  Float64Array.from([0,0,0,0,1,1,1,1])];
 const result=await fitMultivariableQuantiles({response,design,quantiles:[.5]});
 assert.equal(result.terms,3);
 assert.ok(Math.abs(result.models[0].meanLoss-.5)<1e-9);
});
