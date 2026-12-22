const assert=require('node:assert/strict');
const {test}=require('node:test');

function sample(){
 return {result:{
  datasetPin:{datasetId:'study',version:3},columns:{speed:'Speed'},
  terms:[{kind:'intercept'},{kind:'continuous',columnId:'speed',degree:1}],
  fit:{models:[{q:.1,coefficients:[1,2]},{q:.5,reason:'Solver unavailable'},{q:.9,coefficients:[3,2.5]}]},
  inference:{method:'pairs-percentile-v1',confidence:.95,scope:'pointwise',
   models:[{q:.1,intervals:[{lower:.8,upper:1.1},{lower:1.8,upper:2.2}]},
    {q:.5,intervals:null,reason:'Solver unavailable'},{q:.9,intervals:null,reason:'Too few draws'}]},
  validation:{kind:'kfold',pooled:[
   {q:.1,observations:10,successfulFolds:2,strictCoverage:.1,inclusiveCoverage:.2,meanLoss:.5,baselineLoss:1},
   {q:.5,observations:0,successfulFolds:0,reason:'Missing fold estimates'},
  ]},
  scenarios:{rows:[{status:'scored',id:'1',crossings:[{from:.1,to:.9}],
   predictions:[{q:.1,value:20},{q:.5,value:null,reason:'Solver unavailable'},{q:.9,value:18}],
   range:{kind:'central',coverage:.8,lower:null,upper:null,reason:'The fitted quantiles cross within this range.'}}]},
 }};
}

test('QR09 projects fitted coefficients and independent interval gaps without changing Results',async()=>{
 const {buildQuantileDashboard}=await import('../pyplot/core/quantile-dashboard.mjs');
 const data=sample(),before=structuredClone(data);
 const dashboard=buildQuantileDashboard(data,{forestQuantile:.1});
 assert.deepEqual(dashboard.datasetPin,{datasetId:'study',version:3});
 const [coefficient,intercept,forest,scenario,calibration,loss]=dashboard.panels;
 assert.equal(coefficient.term,'Speed');
 assert.deepEqual(coefficient.points[0],{q:.1,estimate:2,interval:{lower:1.8,upper:2.2},reason:null,intervalReason:null});
 assert.equal(coefficient.points[1].estimate,null);
 assert.equal(coefficient.points[2].estimate,2.5);
 assert.equal(coefficient.points[2].intervalReason,'Too few draws');
 assert.equal(intercept.points[0].estimate,1);
 assert.equal(forest.points.length,2);
 assert.deepEqual(scenario.points.map(point=>point.prediction),[20,null,18]);
 assert.deepEqual(scenario.crossing,[{from:.1,to:.9}]);
 assert.equal(calibration.points[0].strictCoverage,.1);
 assert.equal(calibration.points[0].inclusiveCoverage,.2);
 assert.equal(loss.points[0].baselineLoss,1);
 assert.equal(loss.points[1].meanLoss,null);
 assert.deepEqual(data,before);
});

test('QR09 leaves optional panels unavailable and validates explicit panel selections',async()=>{
 const {buildQuantileDashboard}=await import('../pyplot/core/quantile-dashboard.mjs');
 const data=sample();
 delete data.result.scenarios;
 delete data.result.validation;
 delete data.result.inference;
 data.result.terms.shift();
 for(const model of data.result.fit.models)model.coefficients?.shift();
 const {panels}=buildQuantileDashboard(data);
 assert.equal(panels[0].uncertainty,null);
 assert.match(panels[1].reason,/no intercept/);
 assert.match(panels[3].reason,/prediction scenario/);
 assert.match(panels[4].reason,/validation/);
 assert.throws(()=>buildQuantileDashboard(data,{termIndex:1}),{code:'INVALID_QUANTILE_DASHBOARD'});
 assert.throws(()=>buildQuantileDashboard(data,{scenarioId:'missing'}),{code:'INVALID_QUANTILE_DASHBOARD'});
});
