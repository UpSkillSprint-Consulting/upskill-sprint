const assert=require('node:assert/strict');
const {test}=require('node:test');

const recipe={version:1,name:'Packaging seal reference',response:'Seal strength',factors:[
 {name:'Temperature',type:'continuous',low:150,high:170},
 {name:'Dwell time',type:'continuous',low:2,high:4},
 {name:'Pressure',type:'continuous',low:30,high:50},
],replicates:2,centersPerBlock:4,blocks:'one',seed:42,randomize:false,generators:[]};
const near=(value,expected)=>assert.ok(Math.abs(value-expected)<1e-9,expected+' expected; got '+value);

function specification(dataset){
 const factors=recipe.factors.map(({low,high},i)=>({id:dataset.columns[i+6].id,levels:[low,high]}));
 const response=dataset.columns[9].id,blockColumnId=dataset.columns[3].id,runColumnId=dataset.columns[0].id;
 return {schemaVersion:1,method:'doe-factorial',methodVersion:1,
  source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:response},
  options:{columnIds:[response,...factors.map(item=>item.id),blockColumnId,runColumnId],factors,blockColumnId,runColumnId,order:2}};
}

async function reference(){
 const design=await import('../pyplot/core/doe-design.mjs');
 const input=design.factorialWorksheet(recipe),{runs}=design.factorialSchedule(recipe);
 const response=runs.map(({codes:[a,b,c],replicate,point,order})=>point==='Center'?[54,55,55,56][order-17]:
  50+3*a-2*b+1.5*c+2*a*b+.75*a*c-.5*b*c+(replicate===1?-1:1));
 for(const [i,row] of input.rows.entries())row[row.length-1]=response[i];
 return {input,design};
}

test('DOE creates 20 deterministic runs, including replicated corners and four centers',async()=>{
 const {design}=await reference(),{runs}=design.factorialSchedule(recipe);
 assert.equal(runs.length,20);
 assert.equal(runs.filter(run=>run.point==='Center').length,4);
 assert.deepEqual(runs[0].settings,[150,2,30]);
 assert.deepEqual(runs[1].settings,[170,2,30]);
 assert.deepEqual(runs[19].settings,[160,3,40]);
 assert.equal(new Set(runs.map(row=>row.id)).size,20);
 const randomized={...recipe,blocks:'replicate',centersPerBlock:2,randomize:true};
 const first=design.factorialSchedule(randomized).runs;
 assert.deepEqual(first,design.factorialSchedule(randomized).runs);
 assert.notDeepEqual(first.map(run=>run.id),design.factorialSchedule({...randomized,seed:11}).runs.map(run=>run.id));
 assert.deepEqual(first.map(run=>run.block),[...Array(10).fill(1),...Array(10).fill(2)]);
});

test('Regular fractional generators report signed aliases and reject invalid designs',async()=>{
 const {design}=await reference();
 const fraction={...recipe,generators:[{mask:3,sign:-1}],centersPerBlock:0};
 const {runs,recipe:normalized}=design.factorialSchedule(fraction);
 assert.equal(runs.length,8);
 assert.ok(runs.every(({codes:[a,b,c]})=>-a*b===c));
 const aliases=design.factorialAliases(normalized);
 assert.equal(aliases.resolution,3);
 assert.deepEqual(aliases.terms.find(term=>term.term==='A').aliases,[{term:'BC',sign:-1}]);
 assert.throws(()=>design.factorialSchedule({...fraction,generators:[{mask:1,sign:1}]}),/at least two base factors/);
 assert.throws(()=>design.factorialSchedule({...recipe,factors:recipe.factors.map(({name})=>({name,type:'categorical',low:'A',high:'B'}))}),/at least one continuous factor/);
});

test('Adjusts factorial effects, curvature and pure error for the packaging reference',async()=>{
 const {input}=await reference(),{createWorkerService}=await import('../pyplot/core/worker-service.mjs'),run=createWorkerService();
 const dataset=run('register',{input}),request=specification(dataset);
 const {result}=await run('statisticalComputation',request);
 assert.equal(result.used,20);
 assert.equal(result.error.df,12);
 near(result.error.ss,18);
 assert.equal(result.pure.df,11);
 near(result.pure.ss,18);
 assert.equal(result.lof.df,1);
 near(result.lof.ss,0);
 const estimates=new Map(result.coefficients.map(item=>[item.term,item]));
 for(const [term,effect] of Object.entries({A:6,B:-4,C:3,AB:4,AC:1.5,BC:-1}))near(estimates.get(term).effect,effect);
 near(estimates.get('intercept').estimate,50);near(estimates.get('curvature').estimate,5);
 // Minitab 22.21 Coded Coefficients and Model Summary at the desktop display precision.
 assert.equal(estimates.get('AC').p.toFixed(3),'0.031');
 assert.equal(estimates.get('BC').p.toFixed(3),'0.128');
 assert.equal((100*result.rSquared).toFixed(2),'95.70');
 assert.equal((100*result.adjustedRSquared).toFixed(2),'93.20');
 assert.equal((100*result.predictedRSquared).toFixed(2),'87.08');
 const curvature=result.anova.find(term=>term.key==='curvature');
 near(curvature.ss,80);near(curvature.f,80/1.5);assert.ok(curvature.p<.0001);
 near(result.residuals[0].residual,-1);
 assert.deepEqual(dataset.source.doe,recipe);
 const {normalizeResultWorkspace,FACTORIAL_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const saved={schemaVersion:FACTORIAL_WORKSPACE_VERSION,documents:[{id:'doe-1',kind:'doe-factorial',title:'Packaging',request,policy:'manual',
  graph:defaultGraphOptions()}],open:['doe-1'],active:'doe-1',layout:{navigator:23,results:58,navigatorCollapsed:false,worksheetCollapsed:false}};
 const restored=normalizeResultWorkspace(structuredClone(saved));
 const archive=await run('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:restored}});
 const replay=createWorkerService({portableImportsEnabled:true});
 const opened=await replay('workspacePersistence',{action:'importPortable',confirmed:true,blob:archive.blob});
 assert.deepEqual(await replay('statisticalComputation',opened.configuration.results.documents[0].request),
  await run('statisticalComputation',request));
 assert.deepEqual(await run('statisticalComputation',restored.documents[0].request),await run('statisticalComputation',request));
});

test('Generated experiment refuses reassigned runs while response edits remain valid',async()=>{
 const {input}=await reference(),{createWorkerService}=await import('../pyplot/core/worker-service.mjs'),run=createWorkerService();
 const dataset=run('register',{input}),request=specification(dataset);
 const row=await run('explorerPage',{datasetId:dataset.id,version:1,offset:0,limit:1});
 const source={datasetId:dataset.id,rowIndex:0,rowId:row.rows[0].id};
 const edited=await run('explorerEdit',{...source,version:1,columnId:dataset.columns[9].id,value:40});
 assert.equal((await run('statisticalComputation',{...request,source:{...request.source,version:edited.version}})).result.residuals[0].value,40);
 const changed=await run('explorerEdit',{...source,version:2,columnId:dataset.columns[6].id,value:170});
 await assert.rejects(run('statisticalComputation',{...request,source:{...request.source,version:changed.version}}),/changes or hides the recorded schedule/);
});

test('A saturated custom factorial model reports results without fictitious tests',async()=>{
 const {input}=await reference(),{createWorkerService}=await import('../pyplot/core/worker-service.mjs'),run=createWorkerService();
 const dataset=run('register',{input:{...input,source:{kind:'manual'},rows:input.rows.slice(0,8)}});
 const request=specification(dataset);
 request.options.order=3;
 const {result}=await run('statisticalComputation',request);
 assert.equal(result.error.df,0);
 assert.match(result.warning,/saturated/);
 assert.ok(result.coefficients.every(item=>item.p===null&&item.low===null));
});

test('General 3×2 factorial round-trips custom terms, diagnostics, and prediction with an unbalanced run',async()=>{
 const {factorialWorksheet}=await import('../pyplot/core/doe-design.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const general={version:2,family:'general',name:'Mixed factors',response:'Strength',
  factors:[{name:'Material',levels:['Copper','Bronze','Nickel']},{name:'Temperature',levels:[20,40]}],
  replicates:2,blocks:'one',seed:12,randomize:false};
 const input=factorialWorksheet(general);
 assert.deepEqual(input.rows.slice(0,6).map(row=>row.slice(6,8)),[
  ['Copper',20],['Bronze',20],['Nickel',20],['Copper',40],['Bronze',40],['Nickel',40]
 ]);
 for(const [i,row] of input.rows.entries()){
  const material=general.factors[0].levels.indexOf(row[6]),direction=row[7]===20?-1:1;
  row[8]=[10,12,15][material]+direction*(1+[0,1,-1][material])+(i<6?-1:1);
 }
 const run=createWorkerService(),dataset=run('register',{input});
 const factors=general.factors.map(({levels},i)=>({id:dataset.columns[i+6].id,levels}));
 const [blockColumnId,runColumnId,response]=[3,0,8].map(i=>dataset.columns[i].id);
 const request={schemaVersion:1,method:'doe-factorial',methodVersion:1,
  source:{datasetId:dataset.id,version:1,datasetSchemaVersion:dataset.schemaVersion,columnId:response},
  options:{family:'general',columnIds:[response,...factors.map(factor=>factor.id),blockColumnId,runColumnId],
   factors,blockColumnId,runColumnId,terms:[1,2,3],diagnostics:['order','qq','cooks','factor'],
   diagnosticFactor:factors[0].id,prediction:['Bronze',40]}};
 const initial=(await run('statisticalComputation',request)).result;
 assert.equal(initial.parameters,6);
 assert.deepEqual(initial.anova.map(({df})=>df),[2,1,2]);
 near(initial.coefficients.find(row=>row.term==='intercept').estimate,37/3);
 assert.ok(initial.coefficients.every(row=>row.effect===null));
 near(initial.error.ss,12);
 near(initial.scenario.estimate,14);
 near(initial.scenario.confidence[1]-14,2.4469118511449692);
 near(initial.scenario.prediction[1]-14,2.4469118511449692*Math.sqrt(3));
 near(initial.residuals[0].leverage,.5);
 near(initial.residuals[0].standardized,-1);
 near(initial.residuals[0].cook,1/6);

 const page=await run('explorerPage',{datasetId:dataset.id,version:1,offset:0,limit:1});
 const changed=await run('explorerEdit',{datasetId:dataset.id,version:1,rowId:page.rows[0].id,rowIndex:0,columnId:response,value:null});
 const next={...request,source:{...request.source,version:changed.version}};
 const fitted=await run('statisticalComputation',next);
 assert.equal(fitted.result.excluded.missing,1);
 assert.equal(fitted.result.error.df,5);
 near(fitted.result.error.ss,10);
 near(fitted.result.scenario.estimate,14);
 await assert.rejects(run('statisticalComputation',{...next,options:{...next.options,terms:[1,3]}}),/lower-order terms/);
 await assert.rejects(run('statisticalComputation',{...next,options:{...next.options,prediction:['Steel',40]}}),/recorded factor level/);
 const {FACTORIAL_EXTENDED_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const archive=await run('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:{
  schemaVersion:FACTORIAL_EXTENDED_WORKSPACE_VERSION,documents:[{id:'mixed-fit',kind:'doe-factorial',title:'Mixed fit',request:fitted.request,
   policy:'manual',graph:defaultGraphOptions()}],open:['mixed-fit'],active:'mixed-fit',
  layout:{navigator:23,results:58,navigatorCollapsed:false,worksheetCollapsed:false}
 }}});
 const reopened=createWorkerService({portableImportsEnabled:true});
 const restored=await reopened('workspacePersistence',{action:'importPortable',confirmed:true,blob:archive.blob});
 const restoredRequest=restored.configuration.results.documents[0].request;
 assert.deepEqual(restoredRequest,fitted.request);
 assert.deepEqual(await reopened('statisticalComputation',restoredRequest),fitted);
});

test('A regular fraction reports exact confounding when asked to fit aliased terms',async()=>{
 const {factorialWorksheet}=await import('../pyplot/core/doe-design.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const input=factorialWorksheet({...recipe,generators:[{mask:3,sign:1}],centersPerBlock:0});
 input.rows.forEach((row,i)=>row[9]=20+i);
 const run=createWorkerService(),dataset=run('register',{input}),request=specification(dataset);
 await assert.rejects(run('statisticalComputation',request),/cannot be estimated together/);
 const adjusted=await run('statisticalComputation',{...request,options:{...request.options,terms:[1,2,4]}});
 assert.equal(adjusted.result.aliases.resolution,3);
 assert.equal(adjusted.result.error.df,4);
});

test('Minitab ABC blocking and mixed-factor pseudo-centers match the factorial schedule',async()=>{
 const {factorialSchedule,factorialAliases,factorialWorksheet}=await import('../pyplot/core/doe-design.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const abc={...recipe,replicates:1,centersPerBlock:0,blocks:'generated',blockGenerators:[7]};
 const {runs}=factorialSchedule(abc);
 assert.deepEqual(runs.map(({block,codes})=>[block,...codes]),[
  [1,-1,-1,-1],[1,1,1,-1],[1,1,-1,1],[1,-1,1,1],
  [2,1,-1,-1],[2,-1,1,-1],[2,-1,-1,1],[2,1,1,1],
 ]);
 assert.deepEqual(factorialAliases(abc).blockAliases,[{term:'B1',aliases:[{term:'ABC',sign:1}]}]);
 assert.equal(factorialAliases(abc).resolutionWithBlocks,4);
 assert.throws(()=>factorialSchedule({...abc,blockGenerators:[7,7]}),/independent/);
 assert.throws(()=>factorialSchedule({...abc,generators:[{mask:3,sign:1}]}),/independent/);

 const mixed={...abc,blocks:'one',centersPerBlock:2,factors:[
  {name:'Temperature',type:'continuous',low:0,high:10},
  {name:'Catalyst',type:'categorical',low:'absent',high:'present'},
  {name:'Pressure',type:'continuous',low:.2,high:.3},
 ]};
 const schedule=factorialSchedule(mixed).runs;
 assert.equal(schedule.length,12);
 assert.deepEqual(schedule.slice(8).map(({point,settings})=>[point,...settings]),[
  ['Pseudo center',5,'absent',.25],['Pseudo center',5,'present',.25],
  ['Pseudo center',5,'absent',.25],['Pseudo center',5,'present',.25],
 ]);
 const input=factorialWorksheet(mixed);
 input.rows.forEach((row,i)=>{
  const {codes:[a,b,c],point}=schedule[i];
  row[9]=20+2*a+3*b-c+5*(point==='Pseudo center')+(i>=10?.25:0);
 });
 const run=createWorkerService(),dataset=run('register',{input}),request=specification(dataset);
 request.options.factors=mixed.factors.map(({low,high},i)=>({id:dataset.columns[6+i].id,levels:[low,high]}));
 request.options.prediction=[5,'present',.25];
 const {result}=await run('statisticalComputation',request);
 assert.equal(result.used,12);
 near(result.coefficients.find(term=>term.term==='curvature').estimate,5.125);
 assert.equal(result.scenario.settings[1],'present');
 const crossed=factorialSchedule({...mixed,blocks:'generated',blockGenerators:[7]}).runs;
 assert.equal(crossed.length,16);
 for(const block of [1,2])assert.deepEqual(crossed.filter(row=>row.block===block&&row.point==='Pseudo center').map(row=>row.settings[1]),
  ['absent','present','absent','present']);
});

test('A custom factorial definition attaches to existing column IDs, validates rows and reopens the blocked Minitab fit',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const run=createWorkerService();
 const rows=[[10,1,20,3,12.75],[11,1,10,1,8.75],[12,1,20,1,14.75],[13,1,10,3,8.75],
  [21,2,10,3,9.25],[22,2,20,1,15.25],[23,2,10,1,9.25],[24,2,20,3,13.25]];
 const dataset=run('register',{input:{name:'Imported design',source:{kind:'csv',filename:'custom.csv'},
  columns:['Run','Block','Temperature','Speed','Yield'].map(name=>({name,type:'number'})),rows}});
 const [runId,block,a,b,response]=dataset.columns.map(column=>column.id);
 const scope={datasetId:dataset.id,version:dataset.version};
 const definition={response,block,run:runId,factors:[{column:a,levels:[10,20]},{column:b,levels:[1,3]}]};
 assert.deepEqual(run('doeDefineFactorial',{...scope,definition,action:'preview'}),{corners:8,centers:0,blocks:2,runs:8});
 assert.throws(()=>run('doeDefineFactorial',{...scope,definition:{...definition,order:runId},action:'apply'}),/one design role/);
 assert.equal(run('metadata',{datasetId:dataset.id,version:1}).source.factorialDefinition,undefined);
 const attached=run('doeDefineFactorial',{...scope,definition,action:'apply'});
 assert.equal(attached.id,dataset.id);
 assert.equal(attached.version,2);
 assert.equal(attached.source.filename,'custom.csv');
 assert.deepEqual(attached.columns,dataset.columns);
 const request={schemaVersion:1,method:'doe-factorial',methodVersion:1,
  source:{datasetId:attached.id,version:2,datasetSchemaVersion:attached.schemaVersion,columnId:response},
  options:{columnIds:[response,a,b,block,runId],factors:[{id:a,levels:[10,20]},{id:b,levels:[1,3]}],
   blockColumnId:block,runColumnId:runId,order:2}};
 const fit=await run('statisticalComputation',request);
 for(const [term,effect] of Object.entries({A:5,B:-1,AB:-1}))near(fit.result.coefficients.find(item=>item.term===term).effect,effect);
 near(fit.result.coefficients.find(item=>item.term==='block').estimate,-.25);
 const replay=createWorkerService({portableImportsEnabled:true});
 const {blob}=await run('workspacePersistence',{action:'capture',confirmed:true,configuration:{}});
 await replay('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(await replay('statisticalComputation',request),fit);
});

test('Experiment release locks its schedule, preserves measured and completed runs and persists revisions and a draft',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {factorialWorksheet}=await import('../pyplot/core/doe-design.mjs');
 const worker=createWorkerService();
 const design={...recipe,replicates:1,centersPerBlock:0,blocks:'generated',blockGenerators:[7]};
 const input=factorialWorksheet(design);input.rows[0][9]=40;
 const dataset=worker('register',{input});
 const operation=(action,version,more={})=>worker('doeExperiment',{action,datasetId:dataset.id,version,...more});
 const initial=operation('inspect',1);
 assert.equal(initial.experiment.state,'Scheduled');
 assert.equal(initial.remaining,7);
 const started=operation('start',1);
 assert.equal(started.source.experiment.state,'In progress');
 assert.throws(()=>operation('start',1),/changed|rerandomize/);
 const marked=operation('record',2,{finish:[2]});
 assert.deepEqual(marked.source.experiment.finished,[2]);
 const page=version=>worker('explorerPage',{datasetId:dataset.id,version,offset:0,limit:10});
 const before=await page(3);
 await assert.rejects(worker('explorerEdit',{datasetId:dataset.id,version:3,rowIndex:0,rowId:before.rows[0].id,columnId:dataset.columns[2].id,value:9}),/locked/);
 const randomized=await operation('rerandomize',3,{seed:99});
 const after=await page(4);
 assert.equal(randomized.source.experiment.seed,99);
 assert.notDeepEqual(randomized.source.experiment.order,marked.source.experiment.order);
 assert.deepEqual(randomized.source.experiment.order.slice(0,2),[1,2]);
 assert.deepEqual(randomized.source.experiment.order.slice(0,4).sort(),[1,2,3,4]);
 assert.deepEqual(after.rows.map(row=>row.id),before.rows.map(row=>row.id));
 const recorded=operation('inspect',4);
 assert.equal(recorded.runs.find(row=>row.id==='R1').hasResponse,true);
 assert.throws(()=>operation('complete',4),/every run/);
 operation('record',4,{finish:[1,3,4,5,6,7,8]});
 const completed=operation('complete',5);
 assert.equal(completed.source.experiment.state,'Completed');
 assert.throws(()=>operation('rerandomize',6,{seed:1}),/Start the experiment/);
 const replica=operation('replicate',6,{copies:1,registrationKey:'doe-replication-audit-1'});
 assert.equal(replica.source.parentDatasetId,dataset.id);
 assert.equal(replica.source.parentVersion,6);
 assert.equal(replica.rowCount,16);
 assert.equal(replica.source.experiment.state,'In progress');
 assert.deepEqual(replica.source.experiment.finished,completed.source.experiment.finished);
 const replicaPage=await worker('explorerPage',{datasetId:replica.id,version:1,offset:0,limit:16});
 const replicaReader=worker('range',{datasetId:replica.id,version:1,offset:0,limit:16});
 assert.equal(replicaPage.rows.length,16);
 assert.equal(replicaReader.columns[9].values[0],40);
 assert.deepEqual(replicaReader.columns[9].values.slice(8),Array(8).fill(null));
 assert.deepEqual(replicaReader.columns[3].values,[1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4]);
 assert.deepEqual(replicaReader.columns[2].values.slice(8),[9,10,11,12,13,14,15,16]);
 const replay=createWorkerService({portableImportsEnabled:true});
 const configuration={doeDraft:{...design,name:'Draft 17'}};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration});
 const opened=await replay('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(opened.configuration.doeDraft,configuration.doeDraft);
 assert.deepEqual(replay('doeExperiment',{action:'inspect',datasetId:dataset.id,version:6}).experiment,completed.source.experiment);
 assert.deepEqual(replay('doeExperiment',{action:'inspect',datasetId:replica.id,version:1}).experiment,replica.source.experiment);
});

test('Folding a blocked fraction applies the block generator to the reversed factor settings',async()=>{
 const {factorialSchedule}=await import('../pyplot/core/doe-design.mjs');
 const base={...recipe,replicates:1,centersPerBlock:0,blocks:'generated',blockGenerators:[7],
  factors:[...recipe.factors,{name:'Feed',type:'continuous',low:1,high:2}],generators:[{mask:7,sign:1}]};
 const {runs}=factorialSchedule({version:5,family:'foldover',base,name:'Fold A',flip:[0],seed:42,randomize:false});
 assert.equal(runs.length,16);
 for(const run of runs)assert.equal(run.block,run.codes.slice(0,3).reduce((a,b)=>a*b)>0?2:1);
});