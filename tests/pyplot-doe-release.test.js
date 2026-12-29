const assert=require('node:assert/strict');
const {test}=require('node:test');

function near(value,expected,tolerance=1e-8){
 assert.ok(Math.abs(value-expected)<=tolerance, 'Expected '+expected+', received '+value);
}

test('DOE12 qualifies the 4096-run factorial with independent orthogonal contrasts and cancellation',async t=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {DOE_MAX_RUNS,factorialWorksheet,factorialSchedule}=await import('../pyplot/core/doe-design.mjs');
 const factors=Array.from({length:8},(_,i)=>({name:'Setting '+(i+1),type:'continuous',low:-1,high:1}));
 const recipe={version:1,name:'Large factorial qualification',response:'Yield',replicates:16,centersPerBlock:0,blocks:'one',seed:27631,randomize:true,generators:[],factors};
 const {runs}=factorialSchedule(recipe),input=factorialWorksheet(recipe);
 assert.equal(runs.length,DOE_MAX_RUNS);
 assert.throws(()=>factorialSchedule({...recipe,replicates:17}),/4096 run limit/);
 for(const [i,{codes:[a,b,c],replicate}] of runs.entries()){
  input.rows[i][input.columns.length-1]=40+2*a-3*b+1.5*a*c+(replicate%2?-.5:.5);
 }
 const api=createWorkerService(),worksheet=api('register',{input}),ids=worksheet.columns.map(column=>column.id);
 const response=ids.at(-1),factorIds=ids.slice(6,-1);
 const request={schemaVersion:1,method:'doe-factorial',methodVersion:1,
  source:{datasetId:worksheet.id,version:1,datasetSchemaVersion:worksheet.schemaVersion,columnId:response},
  options:{columnIds:[response,...factorIds,ids[3],ids[0]],factors:factorIds.map(id=>({id,levels:[-1,1]})),blockColumnId:ids[3],runColumnId:ids[0],order:2}};

 const start=performance.now(),{result}=await api('statisticalComputation',request);
 t.diagnostic('4096 runs, 37 model columns, worker fit '+Math.round(performance.now()-start)+' ms');
 const expected=new Map([['intercept',40],['A',2],['B',-3],['AC',1.5]]);
 assert.equal(result.used,4096);
 assert.equal(result.coefficients.length,37);
 for(const {term,estimate} of result.coefficients)near(estimate,expected.get(term)??0);
 assert.equal(result.error.df,4096-37);
 near(result.error.ss,4096*.25);
 assert.equal(result.pure.df,4096-256);
 near(result.pure.ss,4096*.25);
 const cancelled=new AbortController(),before=api('list');
 const cancellation=api('statisticalComputation',request,cancelled.signal,()=>cancelled.abort());
 await assert.rejects(cancellation,{code:'ABORTED'});
 assert.deepEqual(api('list'),before);
});

test('DOE12 qualifies the 400-candidate optimal-design limit against the full grid and corner solution',async t=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {OPTIMAL_LIMITS}=await import('../pyplot/core/doe-optimal.mjs');
 const levels=Array.from({length:20},(_,i)=>i);
 const points=levels.flatMap(x=>levels.map(y=>[x,y]));
 const api=createWorkerService(),worksheet=api('register',{input:{name:'Large candidate grid',source:{kind:'manual'},
  columns:[{name:'Pressure',type:'number'},{name:'Speed',type:'number'}],rows:points}});
 const ids=worksheet.columns.map(column=>column.id);
 const request={schemaVersion:1,method:'doe-optimal',methodVersion:1,
  source:{datasetId:worksheet.id,version:1,datasetSchemaVersion:worksheet.schemaVersion,columnId:ids[0]},
  options:{columnIds:ids,factors:ids.map(id=>({id,levels:[]})),size:4,seed:2718}};
 const start=performance.now(),data=await api('statisticalComputation',request);
 t.diagnostic('400 candidates to 4 D-optimal runs, worker search '+Math.round(performance.now()-start)+' ms');
 assert.equal(points.length,OPTIMAL_LIMITS.candidates);
 // Conventional symmetric coding puts both factors in [-1,1]. The four corners
 // give X'X = 4I and meet Hadamard's upper bound for four runs.
 near(data.result.after.logDet,Math.log(64));
 assert.equal(data.result.after.rank,3);
 assert.deepEqual(data.result.schedule.map(row=>row.point).sort(),[[0,0],[0,19],[19,0],[19,19]]);
 assert.deepEqual(await api('statisticalComputation',data.request),data);
});

test('DOE12 replays a legacy factorial and the newest optimizer in the same snapshot and keeps the registry on rejection',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {OPTIMIZER_WORKSPACE_VERSION,FACTORIAL_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const api=createWorkerService(),points=[[-1,-1],[-1,1],[1,-1],[1,1]];
 const rows=points.flatMap(([a,b])=>[-.25,.25].map(error=>[a,b,20+2*a-b+error]));
 const sheet=api('register',{input:{name:'Seal yield qualification',source:{kind:'manual'},
  columns:['Heat','Rate','Yield'].map(name=>({name,type:'number'})),rows}});
 const [heat,rate,response]=sheet.columns.map(column=>column.id);
 const source={datasetId:sheet.id,version:1,datasetSchemaVersion:sheet.schemaVersion,columnId:response};
 const factors=[heat,rate].map(id=>({id,levels:[-1,1]}));
 const fit=await api('statisticalComputation',{schemaVersion:1,methodVersion:1,method:'doe-factorial',source,
  options:{columnIds:[response,heat,rate],factors,order:1}});
 const optimizer=await api('statisticalComputation',{schemaVersion:1,methodVersion:1,method:'doe-optimizer',source,
  options:{models:[{id:'factorial',title:'Yield model',method:'doe-factorial',methodVersion:1,response,options:fit.request.options}],
   goals:[{mode:'maximize',lower:17,target:24}],seed:573}});
 near(optimizer.result.selected.predictions[0].estimate,23);
 assert.deepEqual(optimizer.result.selected.settings,[1,-1]);
 const layout={navigator:23,results:58,navigatorCollapsed:false,worksheetCollapsed:false};
 const doc=(id,data,policy,title)=>({id,kind:data.request.method,title,policy,request:data.request,graph:{...defaultGraphOptions(),title}});
 const fitDoc=doc('factorial',fit,'manual','Yield model'),optimizerDoc=doc('optimizer',optimizer,'frozen','Optimize yield');
 const archived=(schemaVersion,documents,active)=>api('workspacePersistence',{action:'capture',confirmed:true,
  configuration:{results:{schemaVersion,documents,active,open:documents.map(doc=>doc.id),layout}}});
 const old=await archived(FACTORIAL_WORKSPACE_VERSION,[fitDoc],'factorial');
 const fresh=await archived(OPTIMIZER_WORKSPACE_VERSION,[fitDoc,optimizerDoc],'optimizer');
 // Enable portable ingestion only in the isolated conformance test.
 const replay=createWorkerService({portableImportsEnabled:true});
 const restore=blob=>replay('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 const legacy=await restore(old.blob);
 assert.deepEqual(await replay('statisticalComputation',legacy.configuration.results.documents[0].request),fit);
 const mixed=await restore(fresh.blob),{documents,active}=mixed.configuration.results;
 assert.equal(active,'optimizer');
 assert.equal(documents[1].graph.title,'Optimize yield');
 assert.deepEqual(await replay('statisticalComputation',documents[0].request),fit);
 assert.deepEqual(await replay('statisticalComputation',documents[1].request),optimizer);
 const before=replay('list');
 await assert.rejects(restore(fresh.blob.slice(0,40)));
 assert.deepEqual(replay('list'),before);
 assert.deepEqual(await replay('statisticalComputation',documents[1].request),optimizer);
 const disabled=createWorkerService();
 await assert.rejects(disabled('workspacePersistence',{action:'importPortable',confirmed:true,blob:fresh.blob}),{code:'IMPORTS_DISABLED'});
 await assert.rejects(disabled('workspacePersistence',{action:'cloudRestore',confirmed:true,blob:fresh.blob}),{code:'CLOUD_PERSISTENCE_DISABLED'});
 assert.deepEqual(disabled('list').datasets,[]);
});

test('DOE12 retains every distinct setting on a fine discrete grid and rejects off-grid manual values',async()=>{
 const {optimizerDomains,inOptimizerDomain,optimizeResponses}=await import('../pyplot/core/doe-optimizer-search.mjs');
 const low=1e9,high=low+4e-5,step=1e-5;
 const values=Array.from({length:5},(_,i)=>low+i*step);
 const domains=optimizerDomains([{name:'Fine setting',min:low,max:high}],
  [{fixed:null,step,low:null,high:null}]);
 assert.equal(inOptimizerDomain(low+step/2,domains[0]),false);
 assert.equal(inOptimizerDomain(low-step/2,domains[0]),false);
 const target=values[3];
 const found=await optimizeResponses({domains,mixture:0,observed:[],seed:99,evaluate:settings=>({
  settings,composite:1-Math.abs(settings[0]-target)/.001,shortfall:0,
 })});
 assert.equal(found.exact,true);
 assert.equal(found.tried,values.length);
 assert.deepEqual(found.alternatives[0].settings,[target]);
});
