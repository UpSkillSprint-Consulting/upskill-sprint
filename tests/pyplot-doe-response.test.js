const {test}=require('node:test');
const assert=require('node:assert/strict');

const switches=[[-1,-1],[1,-1],[-1,1],[1,1]];
const near=(actual,expected,tolerance=1e-7)=>assert.ok(Math.abs(actual-expected)<tolerance,`${actual} differs from ${expected}`);
async function fixture(rows,names,mode,{response={},prediction=[1,1],family='two-level',order=2}={}){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const api=createWorkerService();
 const dataset=api('register',{input:{name:'DOE response reference',source:{kind:'manual'},
  columns:[{name:'A',type:'number'},{name:'B',type:'number'},...names.map(item=>typeof item==='string'?{name:item,type:'number'}:item)],rows}});
 const [a,b,y,...aux]=dataset.columns.map(column=>column.id);
 const responseOptions=Object.fromEntries(Object.entries(response).map(([key,value])=>[key,
  key==='readings'?value.map(i=>aux[i]):['trials','count','mean'].includes(key)?aux[value]:value]));
 const additional=Object.entries(responseOptions).flatMap(([key,value])=>['trials','count','mean','readings'].includes(key)?[value].flat():[]);
 const request={schemaVersion:1,methodVersion:1,method:'doe-factorial',
  source:{datasetId:dataset.id,version:1,datasetSchemaVersion:dataset.schemaVersion,columnId:y},
  options:{columnIds:[y,a,b,...additional],factors:[{id:a,levels:[-1,1]},{id:b,levels:[-1,1]}],family,
   order,responseMode:mode,responseOptions,prediction}};
 return {api,dataset,request,fit:()=>api('statisticalComputation',request)};
}

test('Grouped and row-wise binary outcomes agree with exact binomial cell estimates',async()=>{
 const grouped=switches.map((settings,i)=>[...settings,[2,5,9,16][i],[10,12,17,20][i]]);
 const oneTrial=grouped.flatMap(([a,b,events,trials])=>Array.from({length:trials},(_,i)=>[a,b,i<events?'good':'reject']));
 const summarized=await fixture(grouped,['Events','Trials'],'events',{response:{trials:0}});
 const rows=await fixture(oneTrial,[{name:'Outcome',type:'text'}],'binary',{response:{event:'good',nonEvent:'reject'}});
 const a=(await summarized.fit()).result,b=(await rows.fit()).result;
 near(a.scenario.estimate,.8);
 near(a.scenario.confidence[0],1/(1+Math.exp(-(Math.log(4)-1.95996398454/Math.sqrt(3.2)))),1e-6);
 assert.equal(a.fitSummary.df,0);
 assert.equal(a.fitSummary.approximateP,null);
 near(a.fitSummary.deviance,0);
 assert.equal(a.fitSummary.events,32);
 assert.equal(a.fitSummary.trials,59);
 assert.equal(b.fitSummary.groups,4);
 assert.equal(b.fitSummary.df,0);
 for(const [i,coef] of a.coefficients.entries())near(coef.estimate,b.coefficients[i].estimate);
 near(a.scenario.estimate,b.scenario.estimate);
 const main=(await (await fixture(grouped,['Events','Trials'],'events',{response:{trials:0},order:1})).fit()).result;
 assert.equal(main.fitSummary.df,1);
 assert.ok(main.fitSummary.deviance>0);
 assert.ok(main.coefficients[1].ratio>1);
});

test('Binary DOE rejects impossible counts and separated fits',async()=>{
 for(const [rows,expectation] of [
  [[[...switches[0],11,10],...switches.slice(1).map(settings=>[...settings,2,10])],/whole events/],
  [switches.map(settings=>[...settings,0,4]),/needs both/],
  [switches.map(settings=>[...settings,settings[0]===1?4:0,4]),/separation/],
 ]){
  const model=await fixture(rows,['Events','Trials'],'events',{response:{trials:0}});
  await assert.rejects(model.fit(),expectation);
 }
});

test('Dispersion estimates agree across repeated columns, replicate rows and SD plus count',async()=>{
 const cases=[1,2,3,4].map((sd,i)=>({settings:switches[i],sd,mean:20+i,n:3}));
 const raw=cases.flatMap(({settings,sd,mean})=>[-sd,0,sd].map(delta=>[...settings,mean+delta]));
 const wide=cases.map(({settings,sd,mean})=>[...settings,mean-sd,mean,mean+sd]);
 const summary=cases.map(({settings,sd,mean,n})=>[...settings,sd,n,mean]);
 const a=await fixture(raw,['Value'],'replicates');
 const b=await fixture(wide,['Reading 1','Reading 2','Reading 3'],'readings',{response:{readings:[0,1]}});
 const c=await fixture(summary,['SD','Count','Mean'],'sd',{response:{count:0,mean:1}});
 const results=await Promise.all([a.fit(),b.fit(),c.fit()]);
 for(const {result} of results){
  assert.equal(result.fitSummary.groups,4);
  assert.equal(result.fitSummary.df,0);
  assert.equal(result.fitSummary.approximateP,null);
  assert.equal(result.measurementGroups[3].n,3);
  assert.equal(result.measurementGroups[3].mean,23);
  near(result.scenario.estimate,4);
  near(result.scenario.confidence[0],4*Math.exp(-1.95996398454/2));
  near(result.coefficients[0].estimate,Math.log(24)/2);
 }
 assert.deepEqual(results[0].result.measurementGroups[3].sourceRows,[10,11,12]);
 const zero=await fixture(summary.map((row,i)=>i?row:[-1,-1,0,3,20]),['SD','Count','Mean'],'sd',{response:{count:0,mean:1}});
 await assert.rejects(zero.fit(),/zero SD/);
});

test('DOE binary and variability results reopen with exact pinned settings and exports',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {FACTORIAL_RESPONSE_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {factorialCsv}=await import('../pyplot/core/doe-render.mjs');
 for(const mode of ['events','sd']){
  const ref=await fixture(switches.map((settings,i)=>[...settings,i+1,12]),['Value','Count'],mode,
   {response:mode==='events'?{trials:0}:{count:0}});
  const fitted=await ref.fit(),doc={id:'fit',kind:'doe-factorial',title:'Response analysis',graph:defaultGraphOptions(),request:fitted.request,policy:'manual'};
  const archive=await ref.api('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:{
   schemaVersion:FACTORIAL_RESPONSE_WORKSPACE_VERSION,documents:[doc],open:['fit'],active:'fit',
   layout:{navigator:23,results:58,navigatorCollapsed:false,worksheetCollapsed:false}
  }}});
  const reopen=createWorkerService({portableImportsEnabled:true});
  const restored=await reopen('workspacePersistence',{action:'importPortable',confirmed:true,blob:archive.blob});
  assert.deepEqual(await reopen('statisticalComputation',restored.configuration.results.documents[0].request),fitted);
  const csv=factorialCsv(fitted).join('');
  assert.match(csv,/Deviance residual/);
  assert.match(csv,mode==='events'?/Response totals/:/Measurement groups/);
 }
});
