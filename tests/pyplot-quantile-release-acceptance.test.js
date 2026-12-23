const assert=require('node:assert/strict');
const {test}=require('node:test');

test('QR13 replays a pinned model and its saved scoring artifact after workspace recovery',async()=>{
 const {DatasetRegistry}=await import('../pyplot/core/dataset.mjs');
 const {createStatisticalComputation}=await import('../pyplot/core/statistical-computation.mjs');
 const {serializeWorkspace,deserializeWorkspace}=await import('../pyplot/core/workspace-portable.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {fitMultivariableQuantiles}=await import('../pyplot/core/quantile-multivariable-adapter.mjs');
 const {quantileFittedModelJson}=await import('../pyplot/core/quantile-model-export.mjs');
 const {quantilePythonScript}=await import('../pyplot/core/quantile-python-export.mjs');
 const {readQuantileSavedModel,readQuantileScoringCsv,quantileSavedScoringInput,scoreQuantileSavedInput}=
  await import('../pyplot/core/quantile-saved-model.mjs');
 const registry=new DatasetRegistry();
 const sheet=registry.register({name:'Release recovery sample',source:{kind:'sample'},
  columns:[{name:'Response',type:'number'},{name:'Diameter',type:'number'},{name:'Shift',type:'text'}],
  rows:Array.from({length:48},(_,i)=>{
   const diameter=(i>>1)+1,night=i%2;
   return [10+.4*diameter+night*(2+.1*diameter),diameter,night?'Night':'Day'];
  })});
 const [y,x,g]=sheet.columns.map(column=>column.id);
 const request={schemaVersion:1,method:'regression.quantile.multivariable',methodVersion:1,
  source:{datasetId:sheet.id,version:sheet.version,datasetSchemaVersion:sheet.schemaVersion,columnId:y},
  options:{numeric:[x],factors:[g],quantiles:[.2,.5,.8],terms:{interactions:[[x,g]]},
   validation:{kind:'kfold',folds:3,repeats:2,seed:719}}};
 let fits=0;
 const compute=source=>createStatisticalComputation(source,{runQuantileModel:input=>{
  fits++;
  return fitMultivariableQuantiles(input);
 }});
 const fitted=await compute(registry)(request);
 const quantileDashboard={open:true,columns:2,panels:['fan','actual-predicted'],linkedRows:true,
  panelStyles:{fan:{title:'Recovery comparison',xLabel:'Diameter (mm)'}}};
 const result={id:'acceptance-model',kind:'quantile-model',title:'Release recovery model',policy:'frozen',
  request:fitted.request,graph:defaultGraphOptions(),quantileDashboard};
 const publish=data=>quantileFittedModelJson(data,result.graph,quantileDashboard);
 const before=publish(fitted);
 const script=quantilePythonScript(fitted,result.graph,quantileDashboard);
 const scenarios=readQuantileScoringCsv('New diameter,New shift\n5,Day\n11,Night\n40,Day');
 const score=file=>{
  const restored=readQuantileSavedModel(file);
  const input=quantileSavedScoringInput(restored,scenarios,{[x]:'New diameter',[g]:'New shift'},
   {range:{kind:'central',coverage:.6}});
  return scoreQuantileSavedInput(restored,input).result.scenarios;
 };
 const originalScores=score(before);
 assert.equal(fits,7);
 assert.deepEqual(originalScores.rows.map(({status})=>status),['scored','scored','unavailable']);
 registry.revise(sheet.id,sheet.version,{columns:[{id:x,name:'New worksheet header'}]});
 const {blob}=await serializeWorkspace({mode:'complete',datasetGraph:await registry.captureWorkspaceGraph(),
  configuration:{results:{schemaVersion:49,documents:[result],open:[result.id],active:result.id,
   layout:{navigator:20,results:55,navigatorCollapsed:false,worksheetCollapsed:false}}}});
 const service=createWorkerService();
 for(const [action,code] of [['importPortable','IMPORTS_DISABLED'],['cloudRestore','CLOUD_PERSISTENCE_DISABLED']])
  await assert.rejects(service('workspacePersistence',{action,blob,confirmed:true}),{code});
 const restored=await deserializeWorkspace(blob);
 const reopened=restored.configuration.results.documents[0];
 const source=await new DatasetRegistry().restoreWorkspaceGraph(restored.datasetGraph);
 assert.equal(source.get(sheet.id).version,2);
 assert.equal(reopened.request.source.version,1);
 const replayed=await compute(source)(reopened.request);
 const file=quantileFittedModelJson(replayed,reopened.graph,reopened.quantileDashboard);
 assert.equal(file,before);
 assert.equal(quantilePythonScript(replayed,reopened.graph,reopened.quantileDashboard),script);
 assert.deepEqual(score(file),originalScores);
 assert.equal(fits,14);
});
