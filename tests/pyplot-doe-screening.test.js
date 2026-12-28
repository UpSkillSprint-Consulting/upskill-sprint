const assert=require('node:assert/strict');
const {test}=require('node:test');

test('Plackett–Burman 12 balances eleven factors and full foldover clears main-to-interaction aliases',async()=>{
 const {plackettBurman12,screeningAliasCorrelations}=await import('../pyplot/core/doe-screening.mjs');
 const {factorialTerms}=await import('../pyplot/core/doe-factorial.mjs');
 const runs=plackettBurman12(11),main=factorialTerms(11,1),terms=factorialTerms(11,2);
 assert.equal(runs.length,12);
 assert.deepEqual(runs.slice(0,11).map(row=>row[0]),[1,1,-1,1,1,1,-1,-1,-1,1,-1]);
 assert.ok(runs.at(-1).every(value=>value===-1));
 for(let i=0;i<11;i++)assert.equal(runs.reduce((sum,row)=>sum+row[i],0),0);
 assert.ok(screeningAliasCorrelations(runs,main).every(pair=>pair.correlation===0));
 const affected=pairs=>pairs.filter(({first,second})=>main.includes(first)!==main.includes(second)&&(first&second)===0);
 assert.ok(affected(screeningAliasCorrelations(runs,terms)).every(({correlation})=>Math.abs(Math.abs(correlation)-1/3)<1e-12));
 const folded=[...runs,...runs.map(row=>row.map(value=>-value))];
 assert.ok(affected(screeningAliasCorrelations(folded,terms)).every(({correlation})=>correlation===0));
 assert.throws(()=>plackettBurman12(12),/two to eleven/);
});

test('Screening worksheet preserves foldover and reproduces the pinned eleven-factor fit',async()=>{
 const {factorialWorksheet,factorialSchedule}=await import('../pyplot/core/doe-design.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const factors=Array.from({length:11},(_,i)=>({name:'Factor '+(i+1),type:'continuous',low:-1,high:1}));
 const recipe={version:3,family:'plackett-burman',name:'Screening reference',response:'Yield',factors,generators:[],
  centersPerBlock:0,replicates:2,foldover:true,randomize:true,seed:7,blocks:'replicate'};
 const {runs}=factorialSchedule(recipe);
 assert.deepEqual(factorialSchedule(recipe).runs,runs);
 assert.equal(runs.length,48);
 for(const block of [1,2]){
  const group=runs.filter(run=>run.block===block);
  assert.equal(group.filter(run=>run.point==='Screening').length,12);
  assert.equal(group.filter(run=>run.point==='Foldover').length,12);
 }
 const input=factorialWorksheet(recipe);
 for(const row of input.rows)row[17]=20+row[6]+2*row[7]+.25*row[6]*row[7]+row[3];
 const worker=createWorkerService(),dataset=worker('register',{input});
 const [blockColumnId,runColumnId,response]=[3,0,17].map(index=>dataset.columns[index].id);
 const bindings=factors.map((_,i)=>({id:dataset.columns[i+6].id,levels:[-1,1]}));
 const options={family:'screening',columnIds:[response,...bindings.map(({id})=>id),blockColumnId,runColumnId],
  factors:bindings,runColumnId,blockColumnId,order:1,prediction:[1,1,...Array(9).fill(-1)]};
 const request={schemaVersion:1,method:'doe-factorial',methodVersion:1,
  source:{datasetId:dataset.id,version:1,datasetSchemaVersion:dataset.schemaVersion,columnId:response},options};
 const fitted=await worker('statisticalComputation',request),{result}=fitted;
 assert.equal(result.used,48);
 assert.equal(result.screeningAliases.length,0);
 assert.ok(Math.abs(result.scenario.estimate-24.5)<1e-10);
 assert.ok(Math.abs(result.coefficients.find(line=>line.term==='B').effect-4)<1e-10);
 assert.deepEqual(dataset.source.doe,recipe);
 const {FACTORIAL_EXTENDED_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const archive=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:{
  schemaVersion:FACTORIAL_EXTENDED_WORKSPACE_VERSION,
  documents:[{id:'screening',kind:'doe-factorial',title:'Screening',request:fitted.request,policy:'manual',graph:defaultGraphOptions()}],
  open:['screening'],active:'screening',layout:{navigator:23,results:58,navigatorCollapsed:false,worksheetCollapsed:false}
 }}});
 const reopened=createWorkerService({portableImportsEnabled:true});
 const restored=await reopened('workspacePersistence',{action:'importPortable',confirmed:true,blob:archive.blob});
 assert.deepEqual(await reopened('statisticalComputation',restored.configuration.results.documents[0].request),fitted);
 await assert.rejects(worker('statisticalComputation',{...request,options:{...options,family:'two-level'}}),/supported factor count/);
});
