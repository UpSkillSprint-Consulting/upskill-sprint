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

test('The corrected fan extends the range across crossings without changing the original estimates',async()=>{
 const {buildQuantileDashboard}=await import('../pyplot/core/quantile-dashboard.mjs');
 const {quantilePanelFigure}=await import('../pyplot/core/quantile-dashboard-traces.mjs');
 const data=sample();
 delete data.result.validation;
 const quantiles=[.1,.25,.5,.75,.9],values=[11,12,13,14];
 const predictions=[
  [39.46,39.47,41.03,44.76,48.70],
  [44.015,43.628,45.15,49.04,52.98],
  [48.56,47.786,49.27,53.31,57.26],
  [null,51.94,53.4,57.59,61.54],
 ];
 data.request={options:{scenarios:{grid:{columnId:'speed'}}}};
 Object.assign(data.result,{
  fit:{models:quantiles.map(q=>({q,coefficients:[1,2]}))},numericDomain:{speed:{min:11,max:14}},
  rowIds:[],sourceIndices:[],diagnostics:{values:{speed:[]},actual:[]},
  metadata:{speed:{}},scenarios:{rows:values.map((x,i)=>({id:String(i),status:'scored',crossings:[],
   values:{speed:x},predictions:predictions[i].map((value,j)=>({q:quantiles[j],value}))}))},
 });
 const before=structuredClone(data);
 const fan=settings=>buildQuantileDashboard(data,settings).panels.find(panel=>panel.id==='fan');
 const original=fan({});
 assert.equal(original.points[1].reason,'Quantiles cross within the range.');
 assert.equal(original.points[1].lower,null);
 const corrected=fan({fanCrossing:'rearranged'});
 assert.deepEqual(corrected.points[1].predictions,[43.628,44.015,45.15,49.04,52.98]);
 assert.equal(corrected.points[1].lower,43.628);
 assert.equal(corrected.points[1].upper,52.98);
 assert.equal(corrected.points[3].lower,null);
 const band=quantilePanelFigure(corrected).traces.find(trace=>trace.fill==='tonexty');
 assert.deepEqual(band.x,[11,12,13]);
 assert.match(band.name,/corrected/);
 assert.deepEqual(fan({fanCrossing:'original'}),original);
 assert.deepEqual(data,before);
 assert.throws(()=>fan({fanCrossing:'unknown'}),{code:'INVALID_QUANTILE_DASHBOARD'});
});

test('QR09 builds all fifteen figures from a single fit with ranges, held-out observations and an OLS overlay',async()=>{
 const {DatasetRegistry}=await import('../pyplot/core/dataset.mjs');
 const {createStatisticalComputation}=await import('../pyplot/core/statistical-computation.mjs');
 const {fitMultivariableQuantiles}=await import('../pyplot/core/quantile-multivariable-adapter.mjs');
 const {buildQuantileDashboard}=await import('../pyplot/core/quantile-dashboard.mjs');
 const {quantilePanelFigure}=await import('../pyplot/core/quantile-dashboard-traces.mjs');
 const {dashboardObservationsCsv}=await import('../pyplot/core/quantile-dashboard-reports.mjs');
 const {QUANTILE_PANELS}=await import('../pyplot/core/quantile-dashboard-options.mjs');
 const registry=new DatasetRegistry();
 const sheet=registry.register({name:'Dashboard test',source:{kind:'sample'},
  columns:[{name:'Speed',type:'number'},{name:'Power',type:'number'}],
  rows:Array.from({length:36},(_,i)=>[(i>>1)+1,2*((i>>1)+1)+(i%2?.3:-.3)])});
 const [x,y]=sheet.columns.map(column=>column.id);
 let calls=0;
 const compute=createStatisticalComputation(registry,{runQuantileModel:input=>{
  calls++;return fitMultivariableQuantiles(input);
 }});
 const data=await compute({schemaVersion:1,method:'regression.quantile.multivariable',methodVersion:1,
  source:{datasetId:sheet.id,version:sheet.version,datasetSchemaVersion:sheet.schemaVersion,columnId:y},
  options:{numeric:[x],quantiles:[.1,.5,.9],validation:{kind:'kfold',folds:3},
   scenarios:{grid:{columnId:x,mode:'count',min:1,max:18,count:9},range:{kind:'central',coverage:.8}}}});
 const {panels}=buildQuantileDashboard(data,{sample:'test',coverage:.8,minimum:1,ols:true});
 assert.equal(panels.length,15);
 assert.deepEqual(new Set(panels.map(panel=>panel.id)),new Set(Object.keys(QUANTILE_PANELS)));
 for(const panel of panels)assert.ok(quantilePanelFigure(panel).traces?.length,panel.id);
 // A vertical axis that shows the response carries the name of its column.
 for(const id of ['fan','prediction-intervals','observation-ranges'])
  assert.equal(quantilePanelFigure(panels.find(panel=>panel.id===id),'Yield strength').yaxis.title.text,'Yield strength');
 const actual=panels.find(panel=>panel.id==='actual-predicted');
 assert.equal(actual.observationCount,36);
 assert.ok(actual.points.every(point=>point.fold>=1));
 const fan=buildQuantileDashboard(data,{ols:true}).panels.find(panel=>panel.id==='fan');
 assert.equal(fan.ols.ok,true);
 assert.ok(quantilePanelFigure(fan).traces.some(trace=>trace.name==='OLS mean fit'));
 assert.ok(quantilePanelFigure(fan).traces.some(trace=>trace.name==='OLS 95% mean CI'));
 const csv=(await dashboardObservationsCsv(data,{sample:'test',coverage:.8})).join('');
 assert.equal(csv.trimEnd().split('\r\n').length,109);
 assert.match(csv,/Row ID.*Residual.*Range width.*Nominal range coverage/);
 assert.equal(calls,4);
});
