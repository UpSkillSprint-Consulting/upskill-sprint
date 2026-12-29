const {test}=require('node:test');
const assert=require('node:assert/strict');

const near=(actual,expected,tolerance=1e-6)=>assert.ok(Math.abs(actual-expected)<tolerance,`${actual} differs from ${expected}`);
const goal=(mode,lower,target,upper,overrides={})=>({mode,lower,target,upper,weight:1,importance:1,...overrides});
const surfaceRows=()=>[-1,0,1].flatMap(x=>[-1,0,1].flatMap(y=>[-.06,.06].map(error=>
 [x,y,10-(x-.35)**2-(y+.4)**2+error,6+x+error])));

async function experiment(rows,columns,parentKind='doe-factorial'){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const api=createWorkerService();
 const sheet=api('register',{input:{name:'Optimization sample',source:{kind:'manual'},columns:columns.map(name=>({name,type:'number'})),rows}});
 const ids=sheet.columns.map(column=>column.id),source={datasetId:sheet.id,version:1,datasetSchemaVersion:sheet.schemaVersion};
 const models=ids.slice(2).map((response,i)=>({id:'fit-'+(i+1),title:'Saved '+columns[2+i],method:parentKind,methodVersion:1,response,
  options:{columnIds:[response,...ids.slice(0,2)],factors:ids.slice(0,2).map(id=>({id,levels:[-1,1]})),family:'response-surface',confidence:95,order:2}}));
 const run=options=>api('statisticalComputation',{schemaVersion:1,methodVersion:1,method:'doe-optimizer',
  source:{...source,columnId:options.models?.[0].response??models[0].response},options:{models:[models[0]],...options}});
 return {api,ids,sheet,source,models,run};
}

test('Individual and composite desirability handle all four goals and independent shape/importance controls',async()=>{
 const {desirability,desirabilityScore}=await import('../pyplot/core/doe-optimizer-search.mjs');
 const g=[goal('maximize',0,10,null),goal('minimize',null,0,10,{importance:3,weight:2})];
 near(desirability(5,g[0]),.5);near(desirability(5,g[1]),.25);
 near(desirabilityScore([5,5],g).composite,(.5*.25**3)**.25);
 near(desirability(7,goal('target',0,5,10,{targetHigh:5})),.6);
 near(desirability(7,goal('band',0,5,10,{targetHigh:8})),1);
 near(desirability(9,goal('band',0,5,10,{targetHigh:8})),.5);
 assert.equal(desirabilityScore([0,5],g).composite,0);
});

test('The optimizer recovers interior, constrained boundary, conflicting and infeasible goals from pinned surface fits',async()=>{
 const {run,models,api,source}=await experiment(surfaceRows(),['Heat','Rate','Quality','Cost']);
 const interior=await run({goals:[goal('maximize',0,11,null)]});
 near(interior.result.selected.settings[0],.35,.002);
 near(interior.result.selected.settings[1],-.4,.002);
 near(interior.result.selected.predictions[0].estimate,10,1e-4);
 assert.ok(interior.result.selected.predictions[0].prediction[1]>interior.result.selected.predictions[0].confidence[1]);
 const boundary=await run({models:[models[1]],goals:[goal('maximize',4,8,null)],rules:[{}, {fixed:0}],
  constraints:[{weights:[1,1],max:.7}]});
 near(boundary.result.selected.settings[0],.7,.002);
 assert.ok(boundary.result.selected.settings[0]<=.700000001);
 const tradeoff=await run({models,goals:[goal('maximize',8,10.5,null),goal('minimize',null,4,8,{importance:3})],sensitivity:0});
 assert.ok(tradeoff.result.selected.settings[0]<.35);
 assert.ok(tradeoff.result.selected.individual.every(value=>value>0));
 assert.ok(tradeoff.result.sensitivity.values.some(row=>row.point));
 const settings=[.5,-.5];
 const direct=await api('statisticalComputation',{schemaVersion:1,method:models[0].method,methodVersion:1,source:{...source,columnId:models[0].response},
  options:{...models[0].options,prediction:settings}});
 const manual=await run({goals:[goal('maximize',0,11,null)],scenario:settings});
 assert.deepEqual(manual.result.selected.predictions[0].confidence,direct.result.scenario.confidence);
 near(manual.result.selected.predictions[0].estimate,direct.result.scenario.estimate);
 const outside=await run({goals:[goal('maximize',0,11,null)],scenario:[2,0]});
 assert.equal(outside.result.selected,null);assert.equal(outside.result.scenarioOutside,true);
 const impossible=await run({models,goals:[goal('maximize',11,13,null),goal('minimize',null,3,4)]});
 assert.equal(impossible.result.allUnacceptable,true);
 assert.equal(impossible.result.selected.composite,0);
 const empty=await run({goals:[goal('maximize',0,11,null)],constraints:[{weights:[1,1],max:-3}]});
 assert.equal(empty.result.search.feasible,0);
 assert.equal(empty.result.selected,null);
});

test('Reports and independent confirmation retain the exact scenario, readings and saved fit requests',async()=>{
 const {api,models,run}=await experiment(surfaceRows(),['Heat','Rate','Quality','Cost']);
 const {optimizerReportHtml,optimizerCsv,optimizerConfirmationWorksheet,readOptimizerConfirmation}=await import('../pyplot/core/doe-optimizer-report.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {OPTIMIZER_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const inputs={models,goals:[goal('maximize',5,11,null),goal('minimize',null,4,10)],scenario:[0,0],sensitivity:1,seed:52};
 const initial=await run(inputs),worksheet=optimizerConfirmationWorksheet(initial);
 assert.deepEqual(worksheet.rows.map(row=>row.slice(3,5)),[[null,null],[null,null],[null,null]]);
 for(const [i,row] of worksheet.rows.entries()){row[3]=9+i/10;row[4]=6+i/5;}
 const sheet=api('register',{input:worksheet}),read={metadata:args=>api('metadata',args),range:args=>api('range',args)};
 const observations=await readOptimizerConfirmation(read,initial,{datasetId:sheet.id,version:1});
 const compared=await run({...inputs,confirmation:observations});
 near(compared.result.confirmation.rows[0].observed,9.1);
 assert.equal(compared.result.confirmation.matched,true);
 assert.deepEqual(compared.result.selected,initial.result.selected);
 const switched=await run({...inputs,confirmation:observations,scenario:[.2,0]});
 assert.equal(switched.result.confirmation.matched,false);
 await assert.rejects(readOptimizerConfirmation(read,switched,{datasetId:sheet.id,version:1}),/different scenario/);
 assert.match(optimizerCsv(compared).join(''),/Independent confirmation observations/);
 const report=optimizerReportHtml(compared,'javascript:untrusted');
 assert.match(report,/Independent confirmation/);
 assert.doesNotMatch(report,/javascript:/);
 const doc={id:'optimizer',kind:'doe-optimizer',title:'Tradeoff',request:compared.request,policy:'frozen',graph:{...defaultGraphOptions(),title:'Saved optimizer'}};
 const saved=await api('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:{
  schemaVersion:OPTIMIZER_WORKSPACE_VERSION,documents:[doc],active:'optimizer',open:['optimizer'],
  layout:{navigator:24,results:60,navigatorCollapsed:false,worksheetCollapsed:false},
 }}});
 const reopened=createWorkerService({portableImportsEnabled:true});
 const recovered=await reopened('workspacePersistence',{action:'importPortable',confirmed:true,blob:saved.blob});
 const next=recovered.configuration.results.documents[0];
 assert.equal(next.graph.title,'Saved optimizer');
 assert.deepEqual(next.request.options.models,compared.request.options.models);
 assert.deepEqual(await reopened('statisticalComputation',next.request),compared);
});

test('A constrained mixture keeps the total and the fixed factor during optimization and sensitivity',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const api=createWorkerService(),settings=[[1,0,0],[0,1,0],[0,0,1],[.5,.5,0],[0,.5,.5],[.5,0,.5]];
 const sheet=api('register',{input:{name:'Mixture',source:{kind:'manual'},columns:['A','B','C','Flavor'].map(name=>({name,type:'number'})),
  rows:settings.flatMap(point=>[-.05,.05].map(error=>[...point,10*point[0]+20*point[1]+30*point[2]+error]))}});
 const [a,b,c,response]=sheet.columns.map(column=>column.id),components=[a,b,c].map((id,i)=>({id,name:['A','B','C'][i],low:0,high:1}));
 const model={id:'blend-fit',title:'Flavor',method:'doe-mixture',methodVersion:1,response,options:{
  columnIds:[response,a,b,c],components,model:'linear',confidence:95}};
 const result=(await api('statisticalComputation',{schemaVersion:1,methodVersion:1,method:'doe-optimizer',
  source:{datasetId:sheet.id,version:1,datasetSchemaVersion:sheet.schemaVersion,columnId:response},
  options:{models:[model],goals:[goal('maximize',0,33,null)],rules:[{fixed:.2},{},{high:.5}],sensitivity:2}})).result;
 result.selected.settings.forEach((value,i)=>near(value,[.2,.3,.5][i],1e-4));
 assert.equal(result.sensitivity.balance,1);
 assert.ok(result.sensitivity.values.filter(row=>row.point).every(row=>Math.abs(row.settings.reduce((a,b)=>a+b,0)-1)<1e-8&&row.settings[0]===.2));
});

test('Binary and dispersion optimizer predictions match the pinned fits and aggregate independent readings',async()=>{
 const settings=[[-1,-1],[1,-1],[-1,1],[1,1]];
 const rows=settings.map((point,i)=>[...point,[2,5,9,16][i],1+i,20]);
 const {run,models,api,source,ids}=await experiment(rows,['Heat','Rate','Events','SD','Count']);
 const choices=models.slice(0,2).map((model,i)=>({...model,options:{...model.options,family:'two-level',
  columnIds:[model.response,...ids.slice(0,2),ids[4]],responseMode:i?'sd':'events',responseOptions:{[i?'count':'trials']:ids[4]}}}));
 const options={models:choices,scenario:[1,1],goals:[goal('maximize',0,1,null),goal('minimize',null,1,7)]};
 const data=await run(options);
 for(const [i,model] of choices.entries()){
  const direct=await api('statisticalComputation',{schemaVersion:1,method:model.method,methodVersion:1,
   source:{...source,columnId:model.response},options:{...model.options,prediction:options.scenario}});
  const prediction=data.result.selected.predictions[i];
  near(prediction.estimate,direct.result.scenario.estimate);
  assert.deepEqual(prediction.confidence,direct.result.scenario.confidence);
  assert.equal(prediction.prediction??null,null);
 }
 const {optimizerConfirmationWorksheet,readOptimizerConfirmation}=await import('../pyplot/core/doe-optimizer-report.mjs');
 const input=optimizerConfirmationWorksheet(data);
 input.rows[0].splice(3,4,7,10,3,5);input.rows[1].splice(3,4,6,10,4,7);
 const sheet=api('register',{input});
 const confirmation=await readOptimizerConfirmation({metadata:args=>api('metadata',args),range:args=>api('range',args)},
  data,{datasetId:sheet.id,version:1});
 const verified=await run({...options,confirmation});
 const [binary,dispersion]=verified.result.confirmation.rows;
 near(binary.observed,.65);assert.equal(binary.trials,20);
 assert.ok(binary.interval[0]<.65&&binary.interval[1]>.65);
 near(dispersion.observed,Math.sqrt((3**2*4+4**2*6)/10));
 assert.deepEqual(dispersion.interval,[null,null]);
});

test('Regular factorial optimization includes the observed all-factor center and excludes mixed center settings',async()=>{
 const corners=[-1,1].flatMap(x=>[-1,1].flatMap(y=>[-.1,.1].map(error=>[x,y,7+x+y+error])));
 const centers=[-.1,.1].map(error=>[0,0,12+error]);
 const {models,run}=await experiment([...corners,...centers],['Heat','Rate','Yield']);
 const model={...models[0],options:{...models[0].options,family:'two-level'}};
 const options={models:[model],goals:[goal('maximize',8,12,null)]};
 const result=(await run(options)).result;
 assert.deepEqual(result.selected.settings,[0,0]);
 near(result.selected.predictions[0].estimate,12);
 assert.equal(result.search.tried,9);
 assert.equal(result.search.feasible,5);
 assert.equal((await run({...options,scenario:[0,1]})).result.scenarioOutside,true);
});

test('Mixed-factor optimization uses observed pseudo-centers for search, held values and manual scenarios',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {factorialWorksheet}=await import('../pyplot/core/doe-design.mjs');
 const sheet=factorialWorksheet({version:1,name:'Pseudo-center test',response:'Quality',factors:[
  {name:'Heat',type:'continuous',low:-1,high:1},{name:'Catalyst',type:'categorical',low:'Off',high:'On'}],
  generators:[],blocks:'one',replicates:2,centersPerBlock:2,randomize:false,seed:42});
 for(const row of sheet.rows)row[8]=(row[6]===0?20:5)+(row[7]==='On'?2:0);
 sheet.columns.push({name:'Yield',type:'number'});
 for(const row of sheet.rows)row.push(row[6]===0&&row[7]==='Off'?null:row[8]);
 const api=createWorkerService(),dataset=api('register',{input:sheet});
 const ids=dataset.columns.map(column=>column.id);
 const models=ids.slice(8).map((response,i)=>({id:'pseudo-'+i,title:'Pseudo-center fit '+i,method:'doe-factorial',methodVersion:1,
  response,options:{columnIds:[response,ids[6],ids[7],ids[3],ids[0]],blockColumnId:ids[3],runColumnId:ids[0],
   factors:[{id:ids[6],levels:[-1,1]},{id:ids[7],levels:['Off','On']}],order:2}}));
 const source={datasetId:dataset.id,version:1,datasetSchemaVersion:dataset.schemaVersion,columnId:ids[8]};
 const run=options=>api('statisticalComputation',{schemaVersion:1,methodVersion:1,method:'doe-optimizer',
  source,options:{models,goals:models.map(()=>goal('maximize',0,30,null)),...options}});
 const fit=await run();
 assert.deepEqual(fit.result.selected.settings,[0,'On']);
 near(fit.result.selected.predictions[0].estimate,22);
 assert.equal((await run({scenario:[0,'Off']})).result.scenarioOutside,true);
 assert.equal((await run({scenario:[0,'On'],rules:[{fixed:0},{}]})).result.scenarioOutside,false);
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {OPTIMIZER_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const archive=await api('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:{
  schemaVersion:OPTIMIZER_WORKSPACE_VERSION,documents:[{id:'pseudo',kind:'doe-optimizer',title:'Pseudo-center',request:fit.request,
   policy:'frozen',graph:defaultGraphOptions()}],open:['pseudo'],active:'pseudo',
  layout:{navigator:23,results:58,navigatorCollapsed:false,worksheetCollapsed:false}
 }}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const opened=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob:archive.blob});
 assert.deepEqual(await restored('statisticalComputation',opened.configuration.results.documents[0].request),fit);
});
