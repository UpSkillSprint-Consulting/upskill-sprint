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
 assert.throws(()=>design.factorialSchedule({...recipe,factors:[{name:'Temperature',type:'categorical',low:'A',high:'B'},...recipe.factors.slice(1)]}),/needs continuous factors/);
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