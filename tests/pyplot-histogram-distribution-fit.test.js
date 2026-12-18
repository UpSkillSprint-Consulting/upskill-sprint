const assert=require('node:assert/strict');
const test=require('node:test');

const bins=[{lower:0,upper:1},{lower:1,upper:2},{lower:2,upper:4}];
const quantiles=fn=>Float64Array.from({length:240},(_,i)=>fn((i+.5)/240));

test('auto compares likelihoods on observations independently of histogram bins',async()=>{
 const {fitHistogramDistribution}=await import('../pyplot/core/histogram-distribution-fit.mjs');
 const weibull=quantiles(p=>2*(-Math.log1p(-p))**(1/3));
 const auto=await fitHistogramDistribution(weibull.slice(),bins,'auto');
 assert.equal(auto.method,'weibull');
 assert.equal(auto.ranking.length,6);
 assert.equal(auto.ranking[0].delta,0);
 assert.deepEqual((await fitHistogramDistribution(weibull.slice(),[{lower:0,upper:4}],'auto')).ranking,auto.ranking);
 const shifted=quantiles(p=>Math.log(p/(1-p)));
 const signed=await fitHistogramDistribution(shifted,bins,'auto');
 assert.deepEqual(signed.ranking.map(candidate=>candidate.method).sort(),['laplace','normal']);
 assert.equal(await fitHistogramDistribution(shifted,bins,'weibull'),null);
 assert.equal(await fitHistogramDistribution(new Float64Array(12).fill(3),bins,'auto'),null);
 assert.equal(await fitHistogramDistribution(new Float64Array([1,2,3,4]),bins,'auto'),null);
});

test('manual Exponential and Gamma fits predict probability in each interval',async()=>{
 const {fitHistogramDistribution}=await import('../pyplot/core/histogram-distribution-fit.mjs');
 const values=quantiles(p=>-2*Math.log1p(-p));
 const mean=values.reduce((a,b)=>a+b,0)/values.length;
 const fit=await fitHistogramDistribution(values,bins,'exponential');
 assert.deepEqual(fit.ranking,[{method:'exponential',delta:0}]);
 for(const [i,{lower,upper}] of bins.entries()){
  assert.ok(Math.abs(fit.probabilities[i]-(Math.exp(-lower/mean)-Math.exp(-upper/mean)))<1e-12);
 }
 const gammaCdf=x=>1-Math.exp(-x)*(1+x);
 const gammaValues=quantiles(p=>{
  let a=0,b=24;
  for(let i=0;i<50;i++){
   const m=(a+b)/2;
   if(gammaCdf(m)<p)a=m;else b=m;
  }
  return (a+b)/2;
 });
 const gamma=await fitHistogramDistribution(gammaValues.slice(),bins,'auto');
 assert.equal(gamma.method,'gamma');
 for(const [i,{lower,upper}] of bins.entries()){
  assert.ok(Math.abs(gamma.probabilities[i]-(gammaCdf(upper)-gammaCdf(lower)))<.002);
 }
});

test('density curves include the true apex and use the histogram count or percent scale',async()=>{
 const {histogramDensityCurve}=await import('../pyplot/core/histogram-distribution-fit.mjs');
 const intervals=Array.from({length:8},(_,i)=>({lower:i,upper:i+1}));
 const peak=curve=>curve.reduce((max,point)=>point[1]>max[1]?point:max);
 const normal={magnitude:1,parameters:[4.2,.5]};
 const counts=histogramDensityCurve('normal',normal,intervals,40);
 const percent=histogramDensityCurve('normal',normal,intervals,100);
 assert.ok(counts.length>256);
 assert.equal(peak(counts)[0],4.2);
 assert.ok(Math.abs(peak(counts)[1]-40/(.5*Math.sqrt(2*Math.PI)))<1e-10);
 assert.ok(Math.abs(peak(percent)[1]/peak(counts)[1]-2.5)<1e-12);
 assert.ok(counts.every(([x,y],i)=>Number.isFinite(y)&&y>=0&&(i===0||x>counts[i-1][0])));
 const weibull=histogramDensityCurve('weibull',{magnitude:1,parameters:[2,Math.log(2)]},intervals,40);
 assert.equal(weibull[0][1],0);
 assert.ok(Math.abs(peak(weibull)[0]-Math.SQRT2)<1e-12);
 const singular=histogramDensityCurve('weibull',{magnitude:1,parameters:[.5,Math.log(2)]},intervals,40);
 assert.ok(singular[0][0]>0&&singular.every(([,y])=>Number.isFinite(y)));
});

test('histogram Y-axis scales use per-group counts and full bin widths',async()=>{
 const {histogramBarHeight,histogramBinWidth}=await import('../pyplot/core/histogram-scale.mjs');
 const {histogramFit}=await import('../pyplot/core/histogram-group-fit.mjs');
 const intervals=[{lower:0,upper:1},{lower:1,upper:3}];
 const heights=scale=>intervals.map((bin,i)=>histogramBarHeight([1,3][i],4,scale,bin));
 assert.deepEqual(heights('count'),[1,3]);
 assert.deepEqual(heights('proportion'),[.25,.75]);
 assert.deepEqual(heights('percent'),[25,75]);
 assert.deepEqual(heights('density'),[.25,.375]);
 assert.equal(heights('density').reduce((sum,value,i)=>sum+value*histogramBinWidth(intervals[i]),0),1);
 const constant={lower:5,upper:5};
 assert.equal(histogramBarHeight(4,4,'density',constant)*histogramBinWidth(constant),1);
 const group={included:40,fit:{method:'normal'},normal:{mean:2,deviation:.5}};
 const maximum=scale=>Math.max(...histogramFit(group,intervals,scale).values);
 assert.ok(Math.abs(maximum('density')-1/(.5*Math.sqrt(2*Math.PI)))<1e-12);
 assert.ok(Math.abs(maximum('proportion')/maximum('density')-1.5)<1e-12);
 assert.ok(Math.abs(maximum('count')/maximum('proportion')-40)<1e-12);
 assert.ok(Math.abs(maximum('percent')/maximum('proportion')-100)<1e-12);
});

test('fit snapshots round trip with exact group inputs and reject inconsistent ranking',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {normalizeHistogramSnapshot}=await import('../pyplot/core/reference-histogram.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Fits',source:{kind:'sample'},
  columns:[{name:'Reading',type:'number'},{name:'Shift',type:'text'}],
  rows:Array.from(quantiles(p=>2*(-Math.log1p(-p))**(1/3)),v=>[v,'Day'])
   .concat([[-1,'Night'],[0,'Night'],[1,'Night'],[2,'Night'],[3,'Night'],[null,'Day']])}});
 const [measure,group]=dataset.columns.map(column=>column.id);
 const base={schemaVersion:1,method:'histogram',methodVersion:1,selection:null,
  source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:measure}};
 const ungrouped=await worker('statisticalComputation',{...base,options:{bins:8,fit:'auto'}});
 assert.deepEqual(normalizeHistogramSnapshot(ungrouped,ungrouped.request),ungrouped);
 const grouped=await worker('statisticalComputation',{...base,options:{bins:8,fit:'auto',grouping:{kind:'category',columnId:group}}});
 assert.equal(grouped.result.groups[0].distributionFit.method,'weibull');
 assert.equal(grouped.result.groups[0].included,240);
 assert.equal(grouped.result.groups[1].distributionFit.ranking.length,2);
 assert.deepEqual(normalizeHistogramSnapshot(grouped,grouped.request),grouped);
 const document={id:'histogram-fit',title:'Shift fit',kind:'reference-histogram',request:grouped.request,
  policy:'manual',snapshot:grouped,graph:{title:'Fits',horizontalLabel:'',verticalLabel:'',grid:true,legend:true,
   presetId:'ocean-analytics',overrides:{}}};
 const results={schemaVersion:15,documents:[document],open:[document.id],active:document.id,
  layout:{navigator:23,results:58,navigatorCollapsed:true,worksheetCollapsed:false}};
 const archive=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const restore=createWorkerService({portableImportsEnabled:true});
 const restored=await restore('workspacePersistence',{action:'importPortable',confirmed:true,blob:archive.blob});
 assert.deepEqual(restored.configuration.results,results);
 const corrupted=structuredClone(grouped);
 corrupted.result.groups[0].distributionFit.ranking[0].delta=1;
 assert.throws(()=>normalizeHistogramSnapshot(corrupted,grouped.request),{code:'INVALID_RESULT_CONFIGURATION'});
 corrupted.result.groups[0].distributionFit.ranking[0].delta=0;
 corrupted.result.groups[0].distributionFit.density.magnitude=0;
 assert.throws(()=>normalizeHistogramSnapshot(corrupted,grouped.request),{code:'INVALID_RESULT_CONFIGURATION'});
 delete corrupted.result.groups[0].distributionFit.density;
 assert.deepEqual(normalizeHistogramSnapshot(corrupted,grouped.request),corrupted);
});
