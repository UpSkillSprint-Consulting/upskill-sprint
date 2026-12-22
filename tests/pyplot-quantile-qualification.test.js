const assert=require('node:assert/strict');
const {test}=require('node:test');
const rReference=require('./fixtures/pyplot-reference/quantile-qr11-r-v1.json');

test('QR11 matches an independent R vertex enumeration on a six-term design across both tails',async()=>{
 const {fitMultivariableQuantiles}=await import('../pyplot/core/quantile-multivariable-adapter.mjs');
 const rows=Array.from({length:rReference.rows},(_,i)=>{
  const x=(i*17%29-14)/4,z=(i*11%19-9)/5,group=Number(i%3===0);
  const y=5+.9*x-.4*z+.07*x**2+.8*group-.2*x*group+
   Math.sin(1.87*(i+1))*(1+.2*Math.abs(z));
  return {terms:[1,x,z,x*x,group,x*group],y};
 });
 const quantiles=rReference.models.map(({q})=>q);
 for(const ordered of [rows,[...rows].reverse()]){
  const result=await fitMultivariableQuantiles({
   design:Array.from({length:rReference.terms},(_,column)=>Float64Array.from(ordered,row=>row.terms[column])),
   response:Float64Array.from(ordered,row=>row.y),quantiles,
  });
  for(const [i,model] of result.models.entries()){
   const expected=rReference.models[i];
   assert.equal(model.q,expected.q);
   assert.equal(model.coefficients?.length,rReference.terms);
   const loss=rows.reduce((sum,{y,terms})=>{
    const residual=y-terms.reduce((value,term,j)=>value+term*model.coefficients[j],0);
    return sum+Math.max(model.q*residual,(model.q-1)*residual);
   },0)/rows.length;
   assert.ok(Math.abs(model.meanLoss-expected.meanLoss)<1e-8,'solver objective at '+model.q);
   assert.ok(Math.abs(loss-expected.meanLoss)<1e-8,'recomputed objective at '+model.q);
  }
 }
});

test('QR11 independent factorial reference agrees across fitting, grouped validation, scenarios and reports',async()=>{
 const {DatasetRegistry}=await import('../pyplot/core/dataset.mjs');
 const {createStatisticalComputation}=await import('../pyplot/core/statistical-computation.mjs');
 const {fitMultivariableQuantiles}=await import('../pyplot/core/quantile-multivariable-adapter.mjs');
 const {buildQuantileDashboard}=await import('../pyplot/core/quantile-dashboard.mjs');
 const {dashboardObservationsCsv}=await import('../pyplot/core/quantile-dashboard-reports.mjs');
 const levels=['Day','Night'];
 const response=(setting,shift)=>10+2*setting+(shift==='Night'?4-setting:0);
 const rows=['Lot A','Lot B','Lot C'].flatMap(lot=>[1,2,4,5].flatMap(setting=>levels.flatMap(shift=>
  [-4,-2,0,3,6].map(error=>[response(setting,shift)+error,setting,shift,lot]))));
 const incomplete=[123,null,'Night','Lot C'];
 const registry=new DatasetRegistry();
 const sheet=registry.register({name:'Balanced capability trial',source:{kind:'sample'},
  columns:[{name:'Strength',type:'number'},{name:'Setting',type:'number'},
   {name:'Shift',type:'text'},{name:'Lot',type:'text'}],rows:[...rows,incomplete]});
 const [y,x,shift,lot]=sheet.columns.map(column=>column.id);
 let fits=0;
 const compute=createStatisticalComputation(registry,{runQuantileModel:input=>{
  fits++;
  return fitMultivariableQuantiles(input);
 }});
 const data=await compute({schemaVersion:1,method:'regression.quantile.multivariable',methodVersion:1,
  source:{datasetId:sheet.id,version:sheet.version,datasetSchemaVersion:sheet.schemaVersion,columnId:y},
  options:{numeric:[x],factors:[shift],terms:{continuous:{[x]:{standardize:true}},interactions:[[x,shift]]},
   quantiles:[.15,.5,.85],validation:{kind:'group-kfold',columnId:lot,folds:3},
   scenarios:{grid:{columnId:x,mode:'custom',values:[2,4,6]},fixed:{[shift]:{mode:'custom',value:'Night'}},
    range:{kind:'central',coverage:.7}}}});
 const {fit,validation,scenarios}=data.result;
 const near=(actual,expected,label)=>assert.ok(Math.abs(actual-expected)<1e-8,label+': '+actual);
 // Each Shift × Setting cell has the same five errors. The three independently
 // derived minimizers are -4, 0 and 6, with mean pinball losses .69, 1.5 and .81.
 const losses=[.69,1.5,.81];
 assert.equal(data.observations.excluded,1);
 fit.models.forEach((model,i)=>near(model.meanLoss,losses[i],'fitted loss at '+model.q));
 validation.pooled.forEach((metric,i)=>{
  assert.equal(metric.observations,rows.length);
  near(metric.meanLoss,losses[i],'held-out loss at '+metric.q);
 });
 const allHoldoutRows=[];
 for(const {membership} of validation.folds){
  const heldLots=new Set(membership.test.map(row=>rows[row-1][3]));
  assert.equal(heldLots.size,1);
  assert.equal(membership.test.length,40);
  assert.ok(membership.train.every(row=>!heldLots.has(rows[row-1][3])));
  allHoldoutRows.push(...membership.test);
 }
 assert.deepEqual(allHoldoutRows.sort((a,b)=>a-b),rows.map((_,i)=>i+1));
 for(const [i,expected] of [16,18].entries()){
  const scored=scenarios.rows[i];
  assert.equal(scored.status,'scored');
  scored.predictions.forEach(({value},j)=>near(value,expected+[-4,0,6][j],'scenario quantile'));
  near(scored.range.lower,expected-4,'lower conditional quantile');
  near(scored.range.upper,expected+6,'upper conditional quantile');
 }
 assert.equal(scenarios.rows[2].status,'unavailable');
 assert.ok(scenarios.rows[2].extrapolation.some(({columnId,value})=>columnId===x&&value===6));
 const settings={sample:'test',quantile:.5,coverage:.7};
 const {panels}=buildQuantileDashboard(data,settings);
 const actual=panels.find(panel=>panel.id==='actual-predicted');
 assert.equal(actual.observationCount,rows.length);
 for(const point of actual.points){
  const [observed,setting,level]=rows[point.row-1];
  near(point.actual,observed,'source observation');
  near(point.estimate,response(setting,level),'held-out median prediction');
 }
 const csv=(await dashboardObservationsCsv(data,settings)).join('');
 assert.equal(csv.trimEnd().split('\r\n').length,1+3*rows.length);
 assert.equal(fits,4);
});

test('QR11 historical result retains worksheet names and row IDs after rename and column removal',async()=>{
 const {DatasetRegistry}=await import('../pyplot/core/dataset.mjs');
 const {createStatisticalComputation}=await import('../pyplot/core/statistical-computation.mjs');
 const {fitMultivariableQuantiles}=await import('../pyplot/core/quantile-multivariable-adapter.mjs');
 const {dashboardSummaryCsv,dashboardObservationsCsv}=await import('../pyplot/core/quantile-dashboard-reports.mjs');
 const registry=new DatasetRegistry();
 const sheet=registry.register({name:'Revision and export trial',source:{kind:'sample'},
  columns:[{name:'=1+1',type:'number'},{name:'Pressure',type:'number'}],
  rows:Array.from({length:12},(_,i)=>[1+3*i,i])});
 const [y,x]=sheet.columns.map(column=>column.id);
 const source={datasetId:sheet.id,version:sheet.version,datasetSchemaVersion:sheet.schemaVersion,columnId:y};
 const request={schemaVersion:1,method:'regression.quantile.multivariable',methodVersion:1,
  source,options:{numeric:[x],quantiles:[.25,.5,.75]}};
 const compute=createStatisticalComputation(registry,{runQuantileModel:fitMultivariableQuantiles});
 const original=await compute(request);
 const renamed=registry.revise(sheet.id,sheet.version,{columns:[{id:x,name:'Pressure (kPa)'}]});
 const removed=await registry.reviseStructure(sheet.id,renamed.version,
  {axis:'column',action:'delete',index:1,identity:x});
 await assert.rejects(compute({...request,source:{...source,version:removed.version,datasetSchemaVersion:removed.schemaVersion}}),
  {code:'INVALID_QUANTILE_DESIGN'});
 const replay=await compute(request);
 assert.deepEqual(replay.result.rowIds,original.result.rowIds);
 assert.deepEqual(replay.result.fit,original.result.fit);
 assert.equal(replay.result.columns[x],'Pressure');
 assert.match(dashboardSummaryCsv(replay,'audit').join(''),/"Response","'=1\+1"/);
 await assert.rejects(dashboardObservationsCsv(replay,{sample:'fitted',coverage:.5},()=>false),
  /active result changed/);
});
