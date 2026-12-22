const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {test}=require('node:test');
const reference=require('./fixtures/pyplot-reference/quantile-runtime-v1.json');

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
