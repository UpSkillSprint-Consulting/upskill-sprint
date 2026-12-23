const assert=require('node:assert/strict');
const {test}=require('node:test');
const {spawnSync}=require('node:child_process');
const {mkdtemp,rm,writeFile}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');

test('QR12 restores a saved fit, maps CSV rows and reproduces its predictions in Python',async t=>{
 const {DatasetRegistry}=await import('../pyplot/core/dataset.mjs');
 const {createStatisticalComputation}=await import('../pyplot/core/statistical-computation.mjs');
 const {fitMultivariableQuantiles}=await import('../pyplot/core/quantile-multivariable-adapter.mjs');
 const {quantileFittedModelJson}=await import('../pyplot/core/quantile-model-export.mjs');
 const {scoreQuantileScenarios}=await import('../pyplot/core/quantile-scenarios.mjs');
 const {readQuantileSavedModel,readQuantileScoringCsv,readQuantileScoringInputJson,quantileSavedScoringInput,scoreQuantileSavedInput}=
  await import('../pyplot/core/quantile-saved-model.mjs');
 const {quantilePythonScript}=await import('../pyplot/core/quantile-python-export.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const nightShift='Night \u{1f319}';
 const registry=new DatasetRegistry();
 const sheet=registry.register({name:'Scoring export test',source:{kind:'sample'},
  columns:[{name:'Output',type:'number'},{name:'Input',type:'number'},{name:'Shift',type:'text'}],
  rows:Array.from({length:36},(_,i)=>{
   const x=(i>>1)+1,night=i%2;
   return [1.125+Math.sqrt(x)*(2.5+.125*night),x,night?nightShift:'Day'];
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
 const request={schemaVersion:1,method:'regression.quantile.multivariable',methodVersion:1,
  source:{datasetId:sheet.id,version:sheet.version,datasetSchemaVersion:sheet.schemaVersion,columnId:y},
  selection:{start:2,end:34},options:{numeric:[x],factors:[g],quantiles:[.25,.5,.75],
   terms:{continuous:{[x]:{transform:'sqrt',standardize:true}},interactions:[[x,g]]}}};
 const data=await compute(request);
 const otherFit=await compute({...request,options:{...request.options,terms:{
  continuous:{[x]:{transform:'sqrt',standardize:true,degree:2}},intercept:false,
 }}});
 const other=readQuantileSavedModel(quantileFittedModelJson(otherFit,graph,dashboard));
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
  rows:[{id:'new-row',values:{Pressure:7.5,Shift:nightShift}}]};
 const recovered=readQuantileSavedModel(text);
 assert.match(recovered.modelId,/^sha256:[a-f0-9]{64}$/);
 assert.equal(readQuantileSavedModel(quantileFittedModelJson(data,graph,{columns:1})).modelId,recovered.modelId);
 assert.deepEqual(other.datasetPin,recovered.datasetPin);
 assert.notEqual(other.modelId,recovered.modelId);
 assert.deepEqual(scoreQuantileScenarios(recovered,{...scoring,modelId:recovered.modelId}),scoreQuantileScenarios(data.result,scoring));
 const [intercept,continuous,indicator,interaction]=file.model.terms;
 const modelWithTerms=terms=>({...file,model:{...file.model,terms}});
 const changedCoefficient=structuredClone(file);
 changedCoefficient.model.quantiles[0].coefficients[0]+=1;
 assert.notEqual(readQuantileSavedModel(JSON.stringify(changedCoefficient)).modelId,recovered.modelId);
 const reordered=JSON.stringify(modelWithTerms(file.model.terms.map(term=>Object.fromEntries(Object.entries(term).reverse()))));
 assert.equal(readQuantileSavedModel(reordered).modelId,recovered.modelId);
 for(const changed of [
  {...file,schemaVersion:2},
  {...file,engine:{...file.engine,solverVersion:'0'}},
  modelWithTerms([intercept,intercept,indicator,interaction]),
  modelWithTerms([intercept,indicator,continuous,interaction]),
  modelWithTerms([intercept,{...continuous,degree:2},indicator,interaction]),
  modelWithTerms([intercept,continuous,{...indicator,level:file.model.metadata[g].reference},interaction]),
  modelWithTerms([intercept,continuous,indicator,{...interaction,left:interaction.right,right:interaction.left}]),
  {...file,model:{...file.model,metadata:{...file.model.metadata,[g]:{...file.model.metadata[g],reference:indicator.level}}}},
  {...file,model:{...file.model,terms:[{kind:'interaction',left:{kind:'intercept'},right:{kind:'intercept'}}]}},
  {...file,model:{...file.model,quantiles:file.model.quantiles.map(point=>({...point,coefficients:[null]}))}},
 ]) assert.throws(()=>readQuantileSavedModel(JSON.stringify(changed)),{code:'INVALID_SAVED_QUANTILE_MODEL'});
 const csv=readQuantileScoringCsv(`Pressure,Shift,Extra\r\n7.5,${nightShift},skip\r\n20,Day,skip\r\n8,Swing,skip\r\n,Day,skip`);
 assert.throws(()=>readQuantileScoringCsv('Pressure,Pressure\n1,2'),{code:'INVALID_QUANTILE_SCENARIO'});
 assert.throws(()=>quantileSavedScoringInput(recovered,csv,{[x]:'Pressure',[g]:'Pressure'},{}),
  {code:'INVALID_QUANTILE_SCENARIO'});
 const input=quantileSavedScoringInput(recovered,csv,scoring.mapping,{range:{kind:'central',coverage:.5}});
 const otherInput=quantileSavedScoringInput(other,csv,scoring.mapping,{});
 assert.equal(input.modelId,recovered.modelId);
 assert.throws(()=>scoreQuantileSavedInput(recovered,otherInput),/does not match this fitted model/);
 assert.throws(()=>scoreQuantileSavedInput(recovered,scoring),/Export new scoring input/);
 assert.throws(()=>scoreQuantileSavedInput(other,input),/does not match this fitted model/);
 const replay=readQuantileScoringInputJson('\uFEFF'+JSON.stringify(input));
 assert.deepEqual(replay,input);
 assert.throws(()=>readQuantileScoringInputJson('{'),/valid scoring-input JSON/);
 assert.throws(()=>readQuantileScoringInputJson(JSON.stringify({...input,modelId:undefined})),/no valid fitted-model identity/);
 assert.throws(()=>readQuantileScoringInputJson(JSON.stringify({...input,rows:Array(1001).fill(input.rows[0])})),/1 to 1000 scenario rows/);
 assert.throws(()=>readQuantileScoringInputJson(JSON.stringify({...input,rows:[{id:'x',values:{Pressure:{toString:1}}}]})),/must contain typed/);
 assert.throws(()=>scoreQuantileSavedInput(other,replay),/does not match this fitted model/);
 const browserResult=scoreQuantileSavedInput(recovered,replay).result.scenarios;
 assert.deepEqual(browserResult.rows.map(row=>row.status),['scored','unavailable','unavailable','unavailable']);
 assert.deepEqual(browserResult.rows.slice(1).map(row=>row.reason),['Numeric predictors exceed the fitted data range.',
  'Unseen categorical level','A fitted predictor is missing.']);
 assert.equal(fits,2);
 const python=process.env.PYPLOT_REFERENCE_PYTHON??(process.platform==='win32'?null:'python3');
 await t.test('Python replay agrees on mapped values, ranges and unavailable rows', {skip:!python},async()=>{
  const directory=await mkdtemp(join(tmpdir(),'pyplot-qr12-'));
  try{
   const script=join(directory,'score.py'),fixture=join(directory,'input.json');
   const source=quantilePythonScript(data,graph,dashboard);
   await writeFile(script,source);
   for(const settings of [{range:{kind:'central',coverage:.5}}, {range:{kind:'upper',coverage:.75},allowExtrapolation:true}]){
    const mapped=quantileSavedScoringInput(recovered,csv,scoring.mapping,settings);
    await writeFile(fixture,JSON.stringify(mapped));
    const output=spawnSync(python,[script,fixture],{encoding:'utf8',timeout:10000});
    assert.equal(output.status,0,output.error?.message??output.stderr);
    assert.deepEqual(JSON.parse(output.stdout),scoreQuantileScenarios(recovered,mapped));
   }
   for(const rejected of [scoring,otherInput]){
    await writeFile(fixture,JSON.stringify(rejected));
    const output=spawnSync(python,[script,fixture],{encoding:'utf8',timeout:10000});
    assert.equal(output.status,2,output.error?.message??output.stderr);
    assert.match(output.stderr,/does not match this fitted model/);
    assert.equal(output.stdout,'');
   }
   await writeFile(fixture,JSON.stringify(input));
   const fittedJson=source.match(/^FITTED_JSON = (.*)$/m)[1];
   const altered=JSON.parse(JSON.parse(fittedJson));
   altered.model.terms[1]={kind:'intercept'};
   await writeFile(script,source.replace(fittedJson,()=>JSON.stringify(JSON.stringify(altered))));
   const changed=spawnSync(python,[script,fixture],{encoding:'utf8',timeout:10000});
   assert.equal(changed.status,1,changed.error?.message??changed.stderr);
   assert.match(changed.stderr,/embedded fitted model does not match its identity/);
  }finally{await rm(directory,{recursive:true,force:true});}
 });
});
