const assert=require('node:assert/strict');
const {test}=require('node:test');

async function fittedModel(){
 const {DatasetRegistry}=await import('../pyplot/core/dataset.mjs');
 const {createStatisticalComputation}=await import('../pyplot/core/statistical-computation.mjs');
 const {fitMultivariableQuantiles}=await import('../pyplot/core/quantile-multivariable-adapter.mjs');
 const registry=new DatasetRegistry();
 const sheet=registry.register({name:'Scenario training data',source:{kind:'sample'},
  columns:[{name:'Pressure',type:'number'},{name:'Setting',type:'number'},{name:'Shift',type:'text'}],
  rows:Array.from({length:24},(_,i)=>{
   const setting=(i>>1)+1,shift=i%2?'Night':'Day';
   return [1+2*setting+Number(shift==='Night')*3,setting,shift];
  })});
 const [response,setting,shift]=sheet.columns.map(column=>column.id);
 const compute=createStatisticalComputation(registry,{runQuantileModel:fitMultivariableQuantiles});
 const {result}=await compute({schemaVersion:1,method:'regression.quantile.multivariable',methodVersion:1,
  source:{datasetId:sheet.id,version:sheet.version,datasetSchemaVersion:sheet.schemaVersion,columnId:response},
  options:{numeric:[setting],factors:[shift],quantiles:[.1,.5,.9],terms:{continuous:{[setting]:{standardize:true}}}}});
 const mapping={[setting]:'Machine setting',[shift]:'Work shift'};
 return {result,setting,shift,mapping};
}

test('QR08 scores mapped scenarios using the fitted scale and retains the pinned model revision',async()=>{
 const {scoreQuantileScenarios}=await import('../pyplot/core/quantile-scenarios.mjs');
 const {result,setting,mapping}=await fittedModel();
 const input={modelPin:result.datasetPin,mapping,coverage:.8,
  rows:[{id:'s1',values:{'Machine setting':9,'Work shift':'Night'}}]};
 assert.deepEqual(result.numericDomain[setting],{min:1,max:12});
 const scored=scoreQuantileScenarios(result,input);
 const [row]=scored.rows;
 assert.deepEqual(scored.modelPin,result.datasetPin);
 assert.deepEqual(row.predictions.map(({q})=>q),[.1,.5,.9]);
 assert.ok(row.predictions.every(({value})=>Math.abs(value-22)<1e-8));
 assert.equal(row.range.lowerQuantile,.1);
 assert.equal(row.range.upperQuantile,.9);
 assert.equal(scored.rangeKind,'conditional-quantile-range');
 assert.throws(()=>scoreQuantileScenarios(result,{...input,modelPin:{...input.modelPin,version:2}}),
  {code:'INVALID_QUANTILE_SCENARIO'});
 assert.throws(()=>scoreQuantileScenarios(result,{...input,mapping:{[setting]:'Machine setting'}}),
  {code:'INVALID_QUANTILE_SCENARIO'});
});

test('QR08 extrapolation is explicit and missing, unseen and numerically invalid rows stay visible',async()=>{
 const {scoreQuantileScenarios}=await import('../pyplot/core/quantile-scenarios.mjs');
 const {result,setting,mapping}=await fittedModel();
 const input={modelPin:result.datasetPin,mapping,
  rows:[{id:'outside',values:{'Machine setting':24,'Work shift':'Day'}},
   {id:'unseen',values:{'Machine setting':5,'Work shift':'Swing'}},
   {id:'missing',values:{'Machine setting':5}},
   {id:'mistyped',values:{'Machine setting':'5','Work shift':'Day'}}]};
 const [outside,unseen,missing,mistyped]=scoreQuantileScenarios(result,input).rows;
 assert.equal(outside.status,'unavailable');
 assert.deepEqual(outside.extrapolation,[{columnId:setting,value:24,min:1,max:12}]);
 assert.equal(unseen.reason,'Unseen categorical level');
 assert.match(missing.reason,/missing/);
 assert.match(mistyped.reason,/finite number/);
 const scored=scoreQuantileScenarios(result,{...input,allowExtrapolation:true}).rows[0];
 assert.equal(scored.status,'scored');
 assert.ok(Math.abs(scored.predictions[1].value-49)<1e-8);
 assert.deepEqual(scored.extrapolation,outside.extrapolation);
});

test('QR08 preserves crossing predictions and withholds ranges for crossings or missing endpoints',async()=>{
 const {scoreQuantileScenarios}=await import('../pyplot/core/quantile-scenarios.mjs');
 const {result,mapping}=await fittedModel();
 const input={modelPin:result.datasetPin,mapping,coverage:.8,
  rows:[{id:'crossing',values:{'Machine setting':5,'Work shift':'Day'}}]};
 const coefficients=intercept=>[intercept,...Array(result.terms.length-1).fill(0)];
 result.fit.models=[
  {q:.1,coefficients:coefficients(4)},{q:.5,coefficients:coefficients(2)},{q:.9,coefficients:coefficients(5)},
 ];
 const [row]=scoreQuantileScenarios(result,input).rows;
 assert.deepEqual(row.predictions.map(point=>point.value),[4,2,5]);
 assert.deepEqual(row.crossings,[{from:.1,to:.5}]);
 assert.match(row.range.reason,/cross/);
 assert.equal(row.range.lower,null);
 assert.match(scoreQuantileScenarios(result,{...input,coverage:.9}).rows[0].range.reason,/endpoint/);
});

test('QR08 generates bounded observed, counted, stepped and custom grids with typed held values',async()=>{
 const {scoreQuantileGrid}=await import('../pyplot/core/quantile-scenarios.mjs');
 const {result,setting,shift}=await fittedModel();
 const settings={fixed:{[shift]:{mode:'custom',value:'Night'}},range:{kind:'upper',coverage:.9}};
 const grid=(mode,fields)=>scoreQuantileGrid(result,{...settings,grid:{columnId:setting,mode,...fields}});
 const values=output=>output.rows.map(row=>row.values[setting]);
 assert.deepEqual(values(grid('observed')),Array.from({length:12},(_,i)=>i+1));
 assert.deepEqual(values(grid('count',{min:2,max:10,count:3})),[2,6,10]);
 assert.deepEqual(values(grid('step',{min:1,max:11,step:4})),[1,5,9]);
 const custom=grid('custom',{values:[9,1,13]});
 assert.deepEqual(values(custom),[9,1,13]);
 assert.ok(Math.abs(custom.rows[0].range.upper-22)<1e-8);
 assert.equal(custom.rows[0].range.lower,null);
 assert.equal(custom.rows[0].range.upperQuantile,.9);
 assert.equal(custom.rows[2].status,'unavailable');
 assert.throws(()=>grid('step',{min:1,max:1200,step:1}),{code:'INVALID_QUANTILE_SCENARIO'});
 const single=scoreQuantileGrid(result,{fixed:{[setting]:{mode:'mean'}}});
 assert.equal(single.rows[0].values[setting],6.5);
 assert.equal(single.rows[0].values[shift],'Day');
});
