const assert=require('node:assert/strict');
const {test}=require('node:test');

async function bootstrapQuantileCoefficients(...args){
 const {fitQuantileBootstrap}=await import('../pyplot/core/quantile-bootstrap.mjs');
 return (await fitQuantileBootstrap(...args)).inference;
}

test('QR06 bootstrap gives reproducible pointwise percentile intervals for an analytical median case',async()=>{
 const input={design:[new Float64Array(24).fill(1)],response:Float64Array.from({length:24},(_,i)=>i<12?2:8),quantiles:[.5]};
 const settings={draws:199,confidence:.95,seed:314159};
 const progress=[];
 const result=await bootstrapQuantileCoefficients(input,settings,{onProgress:event=>progress.push(event)});
 // More than 2.5% of binomial resamples have a strict majority at either endpoint.
 assert.deepEqual(result.models,[{q:.5,counts:{successful:199,singular:0,unsolved:0},intervals:[{lower:2,upper:8}]}]);
 assert.equal(result.scope,'pointwise');
 assert.equal(result.coding,'original-design');
 assert.equal(result.seed,314159);
 assert.deepEqual(await bootstrapQuantileCoefficients(input,settings),result);
 assert.deepEqual(progress.map(event=>event.completed),Array.from({length:199},(_,i)=>i+1));
 assert.ok(progress.every(event=>event.total===199));
});

test('QR06 bootstrap counts singular resamples and withholds an interval when a rare factor is lost',async()=>{
 const input={design:[new Float64Array(12).fill(1),Float64Array.from({length:12},(_,i)=>Number(i===11))],
  response:Float64Array.from({length:12},(_,i)=>i+2),quantiles:[.5]};
 const result=await bootstrapQuantileCoefficients(input,{seed:99});
 const [{counts,intervals,reason}]=result.models;
 assert.ok(counts.singular>40);
 assert.equal(counts.successful+counts.singular+counts.unsolved,199);
 assert.equal(intervals,null);
 assert.match(reason,/Too few successful/);
});

test('QR06 bootstrap rejects insufficient tail resolution and excessive work and honors cancellation',async()=>{
 const input={design:[new Float64Array(10).fill(1)],response:new Float64Array(10),quantiles:[.5]};
 await assert.rejects(bootstrapQuantileCoefficients(input,{confidence:.99}),{code:'INVALID_STATISTICAL_REQUEST'});
 const large={design:[new Float64Array(2000).fill(1),Float64Array.from({length:2000},(_,i)=>i)],
  response:new Float64Array(2000),quantiles:[.2,.5,.8]};
 await assert.rejects(bootstrapQuantileCoefficients(large),{code:'STATISTICAL_RESOURCE_LIMIT'});
 const controller=new AbortController();
 let completed=0;
 await assert.rejects(bootstrapQuantileCoefficients(input,{},{
  signal:controller.signal,onProgress:event=>{completed=event.completed;controller.abort();},
 }),{code:'ABORTED'});
 assert.equal(completed,1);
});

test('QR06 Bonferroni intervals adjust for every term and quantile with the same resamples',async()=>{
 const x=Float64Array.from({length:32},(_,i)=>i-16);
 const input={design:[new Float64Array(x.length).fill(1),x],
  response:Float64Array.from(x,value=>2+2*value+Math.sin(value)*3),quantiles:[.2,.8]};
 const options={draws:699,seed:42};
 await assert.rejects(bootstrapQuantileCoefficients(input,{scope:'bonferroni'}),/at least 640 resamples/);
 const pointwise=await bootstrapQuantileCoefficients(input,options);
 const adjusted=await bootstrapQuantileCoefficients(input,{...options,scope:'bonferroni'});
 assert.equal(adjusted.familySize,4);
 for(const [i,model] of adjusted.models.entries()){
  assert.deepEqual(model.counts,pointwise.models[i].counts);
  assert.ok(model.intervals.every(({lower,upper},j)=>
   lower<=pointwise.models[i].intervals[j].lower&&upper>=pointwise.models[i].intervals[j].upper));
 }
 assert.ok(adjusted.models.some((model,i)=>model.intervals.some((interval,j)=>
  interval.upper-interval.lower>pointwise.models[i].intervals[j].upper-pointwise.models[i].intervals[j].lower)));
});

test('QR06 percentile endpoints match an independent two-coefficient vertex search',async()=>{
 const x=Float64Array.from({length:11},(_,i)=>i-5);
 const y=Float64Array.from(x,value=>3+.7*value+Math.cos(value*1.7)+.08*value**2);
 const q=.37,draws=199,seed=2718;
 // Enumerate lines through pairs of observations and minimize check loss directly.
 function vertexFit(rows){
  let bestLoss=Infinity,best;
  for(const i of rows)for(const j of rows){
   if(j<=i)continue;
   const slope=(y[j]-y[i])/(x[j]-x[i]),intercept=y[i]-slope*x[i];
   const loss=rows.reduce((sum,k)=>{
    const residual=y[k]-intercept-slope*x[k];
    return sum+(residual<0?(q-1)*residual:q*residual);
   },0);
   if(loss<bestLoss){best=[intercept,slope];bestLoss=loss;}
  }
  return best;
 }
 let state=seed;
 function rowIndex(){
  state=(state+1831565813)>>>0;
  let value=Math.imul(state^(state>>>15),state|1);
  value^=value+Math.imul(value^(value>>>7),value|61);
  return Math.floor(((value^(value>>>14))>>>0)*x.length/4294967296);
 }
 const reference=Array.from({length:draws},()=>vertexFit(Array.from(x,rowIndex)));
 assert.ok(reference.every(Boolean));
 const [{intervals}]=(await bootstrapQuantileCoefficients({
  design:[new Float64Array(x.length).fill(1),x],response:y,quantiles:[q],
 },{draws,seed})).models;
 for(const [j,interval] of intervals.entries()){
  const ordered=reference.map(estimates=>estimates[j]).sort((a,b)=>a-b);
  for(const [bound,p] of [['lower',.025],['upper',.975]]){
   const k=(draws-1)*p,index=Math.floor(k);
   const expected=ordered[index]+(k-index)*(ordered[index+1]-ordered[index]);
   assert.ok(Math.abs(interval[bound]-expected)<1e-8);
  }
 }
});
