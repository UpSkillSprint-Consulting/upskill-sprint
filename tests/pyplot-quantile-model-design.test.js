const assert=require('node:assert/strict');
const {test}=require('node:test');

test('Quantile360 displays two decimal places in the summary while preserving CSV precision',async()=>{
 const {JSDOM}=require('jsdom');
 const {quantileModelReportCsv,renderQuantileModelReport}=await import('../pyplot/core/quantile-model-report.mjs');
 const {quantileScenarioCsv,renderQuantileScenarioResults}=await import('../pyplot/core/quantile-scenario-view.mjs');
 const {window:{document}}=new JSDOM('<main></main>');
 const host=document.querySelector('main');
 const q=.501;
 const metric={q,observations:32,meanLoss:.24349479,baselineLoss:1.3837969,
  improvement:.82403863,strictCoverage:.09375,inclusiveCoverage:.09375,ties:0,successfulFolds:5,baseline:8.531};
 const data={observations:{eligible:32,total:32,excluded:0,primaryReasons:{}},
  request:{source:{columnId:'pressure',version:1},options:{validation:{},scenarios:{}}},
  result:{columns:{pressure:'Pressure',diameter:'Diameter'},metadata:{diameter:{transform:'identity',standardize:true,magnitude:4,center:2.125,scale:.725}},
   terms:[{kind:'intercept'}],fit:{solver:'1.15.1',models:[{q,coefficients:[4],meanLoss:.20440625,solverStatus:7}]},
   inference:{confidence:.95,scope:'pointwise',draws:200,seed:42,
    models:[{intervals:[{lower:3.1234,upper:5.9876}],counts:{successful:200,singular:0,unsolved:0}}]},
   validation:{kind:'kfold',pooled:[metric],folds:[{repeat:1,fold:1,metrics:[metric],membership:{train:[1,2],test:[3],gap:[]},excluded:[]}]},
   scenarios:{modelPin:{datasetId:'sample',version:1},predictors:['diameter'],quantiles:[q],
    rows:[{id:'1',status:'scored',values:{diameter:8.5},predictions:[{q,value:30.72145}]}]}}};
 const add=(parent,tag,text)=>{const node=document.createElement(tag);node.textContent=text;parent.append(node);return node;};
 renderQuantileModelReport(document,data,host);
 renderQuantileScenarioResults(document,data,host,add);
 const cells=label=>Array.from(host.querySelector(`table[aria-label="${label}"] tbody tr`).cells,cell=>cell.textContent);
 assert.deepEqual(cells('Pooled validation metrics'),['0.50','32','0.24','1.38','82.40','9.38','9.38','0','Scored','5']);
 assert.equal(cells('Validation fold metrics').at(-1),'8.53');
 assert.deepEqual(cells('Multivariable quantile regression estimates').slice(0,9),
  ['0.50','Intercept','4.00','0.20','Fitted','7','3.12','5.99','95.00']);
 assert.deepEqual(cells('Scenario predictions').slice(0,3),['1','8.50','30.72']);
 const scenarioQuantile=host.querySelector('table[aria-label="Scenario predictions"] th[title]');
 assert.equal(scenarioQuantile.textContent,'Q(0.50)');
 assert.equal(scenarioQuantile.title,'Q(0.501)');
 assert.match(quantileModelReportCsv(data).join(''),/0\.20440625/);
 assert.match(quantileScenarioCsv(data).join(''),/30\.72145/);
 document.defaultView.close();
});

async function setup(){
 const {DatasetRegistry}=await import('../pyplot/core/dataset.mjs');
 const {prepareQuantileModelDesign}=await import('../pyplot/core/quantile-model-design.mjs');
 const registry=new DatasetRegistry();
 const rows=Array.from({length:14},(_,i)=>{
  const group=i%2?'B':'A',x=(i>>1)+1,indicator=Number(group==='B');
  return [1+2*x+.5*x*x+3*indicator+.3*x*indicator-.2*x*x*indicator,x,group];
 });
 rows.splice(3,0,[41,null,'B']);
 const sheet=registry.register({name:'Quantile design study',source:{kind:'sample'},
  columns:[{name:'Response',type:'number'},{name:'Predictor',type:'number'},{name:'Treatment',type:'text'}],rows});
 const [y,x,g]=sheet.columns.map(column=>column.id);
 const selection={schemaVersion:1,analysisSchemaVersion:1,analysisId:'regression',
  datasetPin:{datasetId:sheet.id,version:sheet.version},
  roles:{response:[y],continuousPredictor:[x],categoricalPredictor:[g]}};
 const request={selection,terms:{continuous:{[x]:{degree:2}},categorical:{[g]:'A'},interactions:[[x,g]]}};
 return {prepare:(request,options)=>prepareQuantileModelDesign(registry,request,options),registry,sheet,request,x,g,y};
}

test('QR05 builds a typed complete-case design with stable worksheet IDs and fits its expanded terms',async()=>{
 const {prepare,request,sheet,x,g}=await setup();
 const {fitMultivariableQuantiles}=await import('../pyplot/core/quantile-multivariable-adapter.mjs');
 const design=await prepare(request);
 assert.deepEqual(design.counts,{total:15,eligible:14,excluded:1,primaryReasons:{MISSING:1}});
 assert.deepEqual(design.datasetPin,{datasetId:sheet.id,version:sheet.version});
 assert.ok(!design.sourceIndices.includes(3));
 assert.equal(new Set(design.rowIds).size,14);
 assert.equal(design.terms.length,6);
 assert.deepEqual(design.terms[2],{kind:'continuous',columnId:x,degree:2});
 assert.deepEqual(design.terms[3],{kind:'indicator',columnId:g,level:'B'});
 assert.deepEqual(design.metadata[g],{levels:['A','B'],reference:'A'});
 const fit=await fitMultivariableQuantiles({design:design.design,response:design.response,quantiles:[.5]});
 assert.ok(fit.models[0].meanLoss<1e-8);
 const expected=[1,2,.5,3,.3,-.2];
 for(const [i,actual] of fit.models[0].coefficients.entries())assert.ok(Math.abs(actual-expected[i])<1e-8);
});

test('QR05 statistical computation pins the worksheet and sends only complete typed columns to the adapter',async()=>{
 const {createStatisticalComputation,normalizeStatisticalRequest}=await import('../pyplot/core/statistical-computation.mjs');
 const {fitMultivariableQuantiles}=await import('../pyplot/core/quantile-multivariable-adapter.mjs');
 const {registry,sheet,request,x,g,y}=await setup();
 const draft={schemaVersion:1,method:'regression.quantile.multivariable',methodVersion:1,
  source:{datasetId:sheet.id,version:sheet.version,datasetSchemaVersion:sheet.schemaVersion,columnId:y},
  options:{numeric:[x],factors:[g],quantiles:[.75,.25,.5],terms:request.terms}};
 const normalized=normalizeStatisticalRequest(draft);
 assert.deepEqual(normalized.options.quantiles,[.25,.5,.75]);
 assert.deepEqual(normalizeStatisticalRequest(normalized),normalized);
 const compute=createStatisticalComputation(registry,{runQuantileModel:async input=>{
  assert.deepEqual(Object.keys(input),['design','response','quantiles']);
  assert.ok(input.design.every(column=>column instanceof Float64Array&&column.length===14));
  return fitMultivariableQuantiles(input);
 }});
 const result=await compute(draft);
 assert.equal(result.result.fit.models.length,3);
 assert.equal(result.result.fit.adapter,'highs-quantile-lp-v1');
 assert.equal(result.observations.excluded,1);
 assert.ok(!Object.hasOwn(result.result,'design'));
 await assert.rejects(compute({...draft,source:{...draft.source,datasetSchemaVersion:sheet.schemaVersion+1}}),
  {code:'INVALID_STATISTICAL_REQUEST'});
});

test('QR05 rejects incompatible roles and invalid term declarations and preserves explicit row selection',async()=>{
 const {prepare,request,x,g}=await setup();
 await assert.rejects(prepare({...request,terms:{...request.terms,interactions:[[x,g],[g,x]]}}),{code:'INVALID_QUANTILE_DESIGN'});
 await assert.rejects(prepare({...request,terms:{...request.terms,categorical:{[g]:'missing'}}}),{code:'INVALID_QUANTILE_DESIGN'});
 await assert.rejects(prepare({...request,selection:{...request.selection,roles:{...request.selection.roles,weight:[x]}}}),
  {code:'INVALID_QUANTILE_DESIGN'});
 const prepared=await prepare({...request,rowSelection:{mode:'range',offset:5,count:10},
  terms:{continuous:{[x]:{transform:'log',standardize:true}},intercept:false}});
 assert.deepEqual([...prepared.sourceIndices],Array.from({length:10},(_,i)=>i+5));
 assert.equal(prepared.design.length,3);
 assert.ok(Math.abs(prepared.design[0].reduce((sum,v)=>sum+v,0))<1e-12);
 assert.equal(prepared.metadata[g].reference,null);
 const controller=new AbortController();
 controller.abort();
 await assert.rejects(prepare(request,{signal:controller.signal}),{code:'ABORTED'});
});

test('QR05 workspace capture retains only the model recipe and validates the pinned worksheet schema',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {deserializeWorkspace}=await import('../pyplot/core/workspace-portable.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const service=createWorkerService();
 const sheet=service('register',{input:{name:'Press readings',source:{kind:'sample'},
  columns:[{name:'Pressure',type:'number'},{name:'Diameter',type:'number'}],
  rows:Array.from({length:8},(_,i)=>[3*i+2,i+1])}});
 const [response,predictor]=sheet.columns;
 const request={schemaVersion:1,method:'regression.quantile.multivariable',methodVersion:1,
  source:{datasetId:sheet.id,version:sheet.version,datasetSchemaVersion:sheet.schemaVersion,columnId:response.id},
  selection:{start:1,end:8},options:{numeric:[predictor.id],quantiles:[.25,.75],
   terms:{continuous:{[predictor.id]:{transform:'sqrt',standardize:true,degree:2}}}}};
 const result={id:'model-1',kind:'quantile-model',title:'Pressure quantiles',policy:'frozen',request,
  graph:defaultGraphOptions()};
 const capture=(saved=result,schemaVersion=43,layout={})=>service('workspacePersistence',{action:'capture',confirmed:true,
  configuration:{results:{schemaVersion,documents:[saved],open:[saved.id],active:saved.id,
   layout:{navigator:20,results:55,navigatorCollapsed:false,worksheetCollapsed:false,...layout}}}});
 const {blob}=await capture();
 const saved=(await deserializeWorkspace(blob)).configuration.results.documents[0];
 assert.deepEqual(saved.request.source,request.source);
 assert.deepEqual(saved.request.selection,request.selection);
 assert.deepEqual(saved.request.options.terms.continuous,request.options.terms.continuous);
 assert.deepEqual(saved.request.options.quantiles,request.options.quantiles);
 assert.deepEqual(Object.keys(saved).sort(),['graph','id','kind','policy','request','title']);
 await assert.rejects(capture(result,42),{code:'INVALID_RESULT_CONFIGURATION'});
 await assert.rejects(capture({...result,request:{...request,source:{...request.source,datasetSchemaVersion:sheet.schemaVersion+1}}}),
  {code:'INVALID_QUANTILE_DESIGN'});
 const inference={method:'pairs-percentile-v1',confidence:.9,draws:849,seed:823,scope:'bonferroni'};
 const withInference={...result,request:{...request,options:{...request.options,inference}}};
 await assert.rejects(capture(withInference),{code:'INVALID_RESULT_CONFIGURATION'});
 const version44=await capture(withInference,44);
 const reopened=(await deserializeWorkspace(version44.blob)).configuration.results;
 assert.equal(reopened.schemaVersion,44);
 assert.deepEqual(reopened.documents[0].request.options.inference,inference);
 const validation={kind:'kfold',folds:3,repeats:2,seed:42};
 const withValidation={...withInference,request:{...withInference.request,
  options:{...withInference.request.options,validation}}};
 await assert.rejects(capture(withValidation,44),{code:'INVALID_RESULT_CONFIGURATION'});
 const version45=await capture(withValidation,45);
 const validationRestore=(await deserializeWorkspace(version45.blob)).configuration.results;
 assert.equal(validationRestore.schemaVersion,45);
 assert.deepEqual(validationRestore.documents[0].request.options.validation,validation);
 const scenarios={grid:{columnId:predictor.id,mode:'count',min:2,max:8,count:7},fixed:{},allowExtrapolation:false,
  range:{kind:'central',coverage:.5}};
 const withScenarios={...withValidation,request:{...withValidation.request,
  options:{...withValidation.request.options,scenarios}}};
 await assert.rejects(capture(withScenarios,45),{code:'INVALID_RESULT_CONFIGURATION'});
 const version46=await capture(withScenarios,46);
 const scenarioRestore=(await deserializeWorkspace(version46.blob)).configuration.results;
 assert.deepEqual(scenarioRestore.documents[0].request.options.scenarios,scenarios);
 assert.equal(scenarioRestore.schemaVersion,46);
 const quantileDashboard={open:true,panels:['fan','interval-coverage'],columns:3,sample:'test',coverage:.5,precision:4,
  bins:4,minimum:2,ols:true,predictor:predictor.id,quantile:.25,reportOpen:true,reportRow:'5',reportStatus:'scored',reportSort:'error'};
 const withDashboard={...withScenarios,quantileDashboard};
 await assert.rejects(capture(withDashboard,46),{code:'INVALID_RESULT_CONFIGURATION'});
 const version47=await capture(withDashboard,47);
 const dashboardRestore=(await deserializeWorkspace(version47.blob)).configuration.results;
 assert.equal(dashboardRestore.schemaVersion,47);
 assert.deepEqual(dashboardRestore.documents[0].quantileDashboard,quantileDashboard);
 const appearance={presetId:'dark-analytics',paletteId:'tableau-inspired',fontSize:14,grid:false};
 const withAppearance={...withDashboard,quantileDashboard:{...quantileDashboard,appearance}};
 await assert.rejects(capture(withAppearance,47),{code:'INVALID_RESULT_CONFIGURATION'});
 const version48=await capture(withAppearance,48);
 const appearanceRestore=(await deserializeWorkspace(version48.blob)).configuration.results;
 assert.equal(appearanceRestore.schemaVersion,48);
 assert.deepEqual(appearanceRestore.documents[0].quantileDashboard.appearance,appearance);
 const panelStyles={fan:{title:'Operating envelope',xMin:1,xMax:13,lineColor:'#123abc'}};
 const presentation={panelStyles,linkedRows:true,linkedZoom:true,selectedRowId:'stable-row-1',zoomRange:[.15,.85]};
 const withPresentation={...withAppearance,quantileDashboard:{...withAppearance.quantileDashboard,...presentation}};
 const quantileTemplates=[{name:'Review layout',view:{columns:3,panels:['fan'],precision:4,panelStyles,linkedZoom:true}}];
 await assert.rejects(capture(withPresentation,48),{code:'INVALID_RESULT_CONFIGURATION'});
 await assert.rejects(capture(withAppearance,48,{quantileTemplates}),{code:'INVALID_RESULT_CONFIGURATION'});
 const version49=await capture(withPresentation,49,{quantileTemplates});
 const presentationRestore=(await deserializeWorkspace(version49.blob)).configuration.results;
 assert.equal(presentationRestore.schemaVersion,49);
 assert.deepEqual(presentationRestore.documents[0].quantileDashboard,withPresentation.quantileDashboard);
 assert.deepEqual(presentationRestore.layout.quantileTemplates,quantileTemplates);
 const panelSizes={fan:{width:960,height:540,locked:true},'coefficient-profile':{width:430,height:360,locked:false}};
 const fanCrossing='rearranged';
 const customTheme={name:'Pressure Review',presetId:'dark-analytics',overrides:{plotColor:'#132539',fontSize:30}};
 const withSizes={...withPresentation,quantileDashboard:{...withPresentation.quantileDashboard,panelSizes,fanCrossing,
  appearance:{customTheme},panelStyles:{fan:{...panelStyles.fan,customTheme}}}};
 const sizedTemplates=quantileTemplates.map(({name,view})=>({name,view:{...view,panelSizes,fanCrossing}}));
 await assert.rejects(capture(withSizes,49),{code:'INVALID_RESULT_CONFIGURATION'});
 await assert.rejects(capture(withPresentation,49,{quantileTemplates:sizedTemplates}),{code:'INVALID_RESULT_CONFIGURATION'});
 const version50=await capture(withSizes,50,{quantileTemplates:sizedTemplates});
 const sizedRestore=(await deserializeWorkspace(version50.blob)).configuration.results;
 assert.deepEqual(sizedRestore.documents[0].quantileDashboard.panelSizes,panelSizes);
 assert.equal(sizedRestore.documents[0].quantileDashboard.fanCrossing,fanCrossing);
 assert.deepEqual(sizedRestore.documents[0].quantileDashboard.appearance.customTheme,customTheme);
 assert.deepEqual(sizedRestore.documents[0].quantileDashboard.panelStyles.fan.customTheme,customTheme);
 assert.deepEqual(sizedRestore.layout.quantileTemplates,sizedTemplates);
});
