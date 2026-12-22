const assert=require('node:assert/strict');
const {test}=require('node:test');

test('QR12 fitted model JSON preserves scoring precision, provenance and formatting without observation data',async()=>{
 const {DatasetRegistry}=await import('../pyplot/core/dataset.mjs');
 const {createStatisticalComputation}=await import('../pyplot/core/statistical-computation.mjs');
 const {fitMultivariableQuantiles}=await import('../pyplot/core/quantile-multivariable-adapter.mjs');
 const {quantileFittedModelJson}=await import('../pyplot/core/quantile-model-export.mjs');
 const {scoreQuantileScenarios}=await import('../pyplot/core/quantile-scenarios.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const registry=new DatasetRegistry();
 const sheet=registry.register({name:'Scoring export test',source:{kind:'sample'},
  columns:[{name:'Output',type:'number'},{name:'Input',type:'number'},{name:'Shift',type:'text'}],
  rows:Array.from({length:36},(_,i)=>{
   const x=(i>>1)+1,night=i%2;
   return [1.125+Math.sqrt(x)*(2.5+.125*night),x,night?'Night':'Day'];
  })});
 const [y,x,g]=sheet.columns.map(column=>column.id);
 const graph=defaultGraphOptions();
 const dashboard={columns:2,panelStyles:{fan:{title:'Operating envelope'}},selectedRowId:'private-row',
  reportRow:'5',linkedZoom:true,zoomRange:[.2,.8]};
 let fits=0;
 const compute=createStatisticalComputation(registry,{runQuantileModel:input=>{
  fits++;
  return fitMultivariableQuantiles(input);
 }});
 const data=await compute({schemaVersion:1,method:'regression.quantile.multivariable',methodVersion:1,
  source:{datasetId:sheet.id,version:sheet.version,datasetSchemaVersion:sheet.schemaVersion,columnId:y},
  selection:{start:2,end:34},options:{numeric:[x],factors:[g],quantiles:[.25,.5,.75],
   terms:{continuous:{[x]:{transform:'sqrt',standardize:true}},interactions:[[x,g]]}}});
 const text=quantileFittedModelJson(data,graph,dashboard);
 assert.equal(quantileFittedModelJson(data,graph,dashboard),text);
 assert.doesNotMatch(text,/"(?:rowIds|sourceIndices|diagnostics|actual|observed|selectedRowId|reportRow)"|private-row/);
 const file=JSON.parse(text);
 assert.equal(file.schemaVersion,1);
 assert.deepEqual(file.source,data.request.source);
 assert.deepEqual(file.recipe.selection,data.request.selection);
 assert.deepEqual(file.recipe.options,data.request.options);
 assert.deepEqual(file.model.quantiles,data.result.fit.models);
 assert.equal(file.engine.solverVersion,data.result.fit.solver);
 assert.deepEqual(file.presentation.dashboard.panelStyles,dashboard.panelStyles);
 const {datasetId,version}=file.source;
 const scoring={modelPin:{datasetId,version},mapping:{[x]:'Pressure',[g]:'Shift'},coverage:.5,
  rows:[{id:'new-row',values:{Pressure:7.5,Shift:'Night'}}]};
 const {columns,terms,metadata,numericDomain,quantiles}=file.model;
 const recovered={datasetPin:scoring.modelPin,columns,terms,metadata,numericDomain,fit:{models:quantiles}};
 assert.deepEqual(scoreQuantileScenarios(recovered,scoring),scoreQuantileScenarios(data.result,scoring));
 assert.equal(fits,1);
});
