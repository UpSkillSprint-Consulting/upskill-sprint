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

test('Plackett–Burman center runs follow Minitab across replicates, categories and foldover',async()=>{
 const {factorialSchedule,factorialWorksheet}=await import('../pyplot/core/doe-design.mjs');
 const {screeningPower,DEFAULT_DOE_PLANNING}=await import('../pyplot/core/doe-planning.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const factors=['A','B','C'].map(name=>({name,type:'continuous',low:-1,high:1}));
 const base={version:3,family:'plackett-burman',name:'Screening centers',response:'Yield',factors,generators:[],
  centersPerBlock:2,replicates:2,foldover:false,randomize:false,seed:7,blocks:'one'};
 const {runs}=factorialSchedule(base);
 assert.equal(runs.length,28);
 assert.deepEqual(runs.filter(run=>run.point==='Center').map(run=>[run.standard,run.block,run.replicate,run.settings]),
  [[13,1,1,[0,0,0]],[14,1,1,[0,0,0]],[27,1,2,[0,0,0]],[28,1,2,[0,0,0]]]);
 const blocked={...base,blocks:'replicate'};
 assert.deepEqual(factorialSchedule(blocked).runs.filter(run=>run.point==='Center').map(run=>run.block),[1,1,2,2]);
 const mixed={...base,replicates:1,factors:[factors[0],{name:'B',type:'categorical',low:'Off',high:'On'},
  {...factors[2],low:10,high:20}]};
 const {runs:folded}=factorialSchedule({...mixed,foldover:true,separateFoldoverBlocks:true});
 const {runs:augmented}=factorialSchedule({version:5,family:'foldover',base:mixed,flip:[0,1,2],separateFoldoverBlocks:true,
  name:'Added screening block',seed:7,randomize:false});
 for(const design of [folded,augmented]){
  assert.equal(design.length,32);
  for(const block of [1,2])
   assert.deepEqual(design.filter(run=>run.block===block&&run.point==='Pseudo center').map(run=>run.settings),
    [[0,'Off',15],[0,'On',15],[0,'Off',15],[0,'On',15]]);
 }
 assert.throws(()=>factorialSchedule({...base,factors:factors.map(({name})=>({name,type:'categorical',low:'Off',high:'On'}))}),/continuous factor/);
 const power=screeningPower(blocked,DEFAULT_DOE_PLANNING);
 assert.equal(power.df,22);
 assert.equal(power.curve.find(row=>row.replicates===2).runs,28);
 assert.ok(Math.abs(power.curve.find(row=>row.replicates===2).power-power.power)<1e-12);

 const input=factorialWorksheet(blocked);
 for(const row of input.rows){
  const [a,b,c]=row.slice(6,9);
  row[9]=50+2*a-3*b+c+4*Number(row[4]==='Center')+row[3]+.25*a*b;
 }
 const api=createWorkerService(),dataset=api('register',{input}),ids=dataset.columns.map(column=>column.id);
 const request={schemaVersion:1,method:'doe-factorial',methodVersion:1,
  source:{datasetId:dataset.id,version:1,datasetSchemaVersion:dataset.schemaVersion,columnId:ids[9]},
  options:{family:'screening',columnIds:[ids[9],...ids.slice(6,9),ids[3],ids[0]],order:1,curvature:true,
   factors:ids.slice(6,9).map(id=>({id,levels:[-1,1]})),blockColumnId:ids[3],runColumnId:ids[0],prediction:[0,0,0]}};
 const {result}=await api('statisticalComputation',request);
 assert.equal(result.used,28);
 assert.equal(result.error.df,22);
 assert.ok(Math.abs(result.error.ss-4/3)<1e-10);
 assert.ok(Math.abs(result.coefficients.find(row=>row.term==='curvature').estimate-4)<1e-10);
 assert.ok(Math.abs(result.scenario.estimate-55.5)<1e-10);
});

test('Screening worksheet preserves foldover and reproduces the pinned eleven-factor fit',async()=>{
 const {factorialWorksheet,factorialSchedule}=await import('../pyplot/core/doe-design.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const factors=Array.from({length:11},(_,i)=>({name:'Factor '+(i+1),type:'continuous',low:-1,high:1}));
 const recipe={version:3,family:'plackett-burman',name:'Screening reference',response:'Yield',factors,generators:[],
  centersPerBlock:0,replicates:2,foldover:true,separateFoldoverBlocks:true,randomize:true,seed:7,blocks:'replicate'};
 const {runs}=factorialSchedule(recipe);
 assert.deepEqual(factorialSchedule(recipe).runs,runs);
 assert.equal(runs.length,48);
 for(const block of [1,2,3,4]){
  const group=runs.filter(run=>run.block===block);
  assert.equal(group.length,12);
  assert.ok(group.every(run=>run.point===(block<3?'Screening':'Foldover')));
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
 assert.ok(Math.abs(result.scenario.estimate-25.5)<1e-10);
 assert.equal(result.blockCount,4);
 assert.ok(Math.abs(result.error.ss-3)<1e-10);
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

const twoLevelFactors=count=>Array.from({length:count},(_,i)=>({name:'Factor '+(i+1),type:'continuous',low:-1,high:1}));
const planFor=(version,family,factors)=>({version,family,name:'Screening plan',response:'Yield',factors,replicates:1,
 blocks:'one',randomize:false,seed:42,generators:[],centersPerBlock:0,foldover:false});

test('Definitive screening preserves linear orthogonality to quadratic and interaction effects',async()=>{
 const {definitiveScreening,screeningMainAlias}=await import('../pyplot/core/doe-screening.mjs');
 for(let count=2;count<=11;count++){
  const factors=twoLevelFactors(count),rows=definitiveScreening(factors);
  assert.equal(rows.length,2*Math.max(6,count+(count%2))+1);
  assert.equal(screeningMainAlias(rows,factors),0);
  for(let i=0;i<count;i++)for(let j=i+1;j<count;j++)assert.equal(rows.reduce((sum,row)=>sum+row[i]*row[j],0),0);
 }
 const mixed=twoLevelFactors(7);mixed[1]={name:'Material',type:'categorical',low:'A',high:'B'};
 const rows=definitiveScreening(mixed);
 assert.equal(rows.length,18);
 assert.ok(rows.every(row=>Math.abs(row[1])===1));
 assert.deepEqual(rows.slice(-2).map(row=>row[1]),[1,-1]);
 assert.equal(screeningMainAlias(rows,mixed),0);
});

test('Definitive screening fits selected squares, predicts a midpoint combination, and restores it',async()=>{
 const {factorialWorksheet,factorialSchedule}=await import('../pyplot/core/doe-design.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {FACTORIAL_EXTENDED_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const recipe={...planFor(4,'definitive',twoLevelFactors(7)),replicates:2,
  planning:{effect:2,sigma:1,alpha:.05,target:.9,budget:50}};
 const {runs}=factorialSchedule(recipe),input=factorialWorksheet(recipe);
 input.rows.forEach((row,i)=>{
  const [a,b,c,d]=runs[i].codes;
  row[13]=20+3*a+4*b*b+2*c*d+(i<17?-.2:.2);
 });
 const worker=createWorkerService(),dataset=worker('register',{input});
 const {id,version,schemaVersion,columns}=dataset;
 const factors=recipe.factors.map((_,i)=>({id:columns[6+i].id,levels:[-1,1]}));
 const response=columns[13].id,blockColumnId=columns[3].id,runColumnId=columns[0].id;
 const request={schemaVersion:1,method:'doe-factorial',methodVersion:1,source:{datasetId:id,version,datasetSchemaVersion:schemaVersion,columnId:response},
  options:{family:'definitive',columnIds:[response,...factors.map(({id})=>id),blockColumnId,runColumnId],factors,blockColumnId,runColumnId,
   terms:[1,2,4,8,12],squares:[1],prediction:[0,0,1,1,0,0,0]}};
 const expected=await worker('statisticalComputation',request);
 assert.ok(Math.abs(expected.result.scenario.estimate-22)<1e-10);
 assert.ok(Math.abs(expected.result.coefficients.find(row=>row.term==='B²').estimate-4)<1e-10);
 assert.ok(expected.result.coefficients.find(row=>row.term==='B²').effect===null);
 await assert.rejects(worker('statisticalComputation',{...request,options:{...request.options,terms:[1],squares:[1]}}),/linear terms/);
 const capture=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:{
  schemaVersion:FACTORIAL_EXTENDED_WORKSPACE_VERSION,
  documents:[{id:'dsd',title:'Definitive',kind:'doe-factorial',policy:'manual',request:expected.request,graph:defaultGraphOptions()}],
  open:['dsd'],active:'dsd',layout:{navigator:23,results:58,navigatorCollapsed:false,worksheetCollapsed:false}
 }}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const reopened=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob:capture.blob});
 assert.deepEqual((await restored('metadata',{datasetId:id,version})).source.doe.planning,recipe.planning);
 assert.deepEqual(await restored('statisticalComputation',reopened.configuration.results.documents[0].request),expected);
});

test('Quick Design compares eligible plans and power solves effects and replicate counts',async()=>{
 const {screeningPower,compareScreeningDesigns}=await import('../pyplot/core/doe-planning.mjs');
 const {twoSidedStudentPower}=await import('../pyplot/core/anova-distributions.mjs');
 const {studentCritical}=await import('../pyplot/core/scatter-fit-intervals.mjs');
 const recipe=planFor(3,'plackett-burman',twoLevelFactors(11));
 const settings={effect:2,sigma:1,alpha:.05,target:.9,budget:48};
 const result=screeningPower(recipe,settings);
 assert.equal(result.power,null);
 assert.equal(result.curve[0].power,null);
 assert.equal(result.replicates,2);
 assert.ok(result.curve[1].power>.9);
 assert.ok(result.curve[2].power>result.curve[1].power);
 assert.equal(screeningPower(recipe,{...settings,budget:12}).replicates,null);
 const solved=screeningPower({...recipe,replicates:2},settings);
 assert.ok(Math.abs(screeningPower({...recipe,replicates:2},{...settings,effect:solved.detectable}).power-.9)<1e-8);
 // With df=2 the conditional chi-square probability integrates in closed form.
 const critical=studentCritical(2,.95),delta=3,scale=critical**2;
 const exact=1-Math.exp(-(delta**2)/(scale+2))/Math.sqrt(1+2/scale);
 assert.ok(Math.abs(twoSidedStudentPower(2,critical,delta)-exact)<1e-7);
 assert.ok(Math.abs(twoSidedStudentPower(10,studentCritical(10,.95),0)-.05)<1e-7);
 const compared=compareScreeningDesigns(planFor(1,'two-level',twoLevelFactors(6)),settings);
 assert.ok(compared.some(item=>item.withinBudget===false));
 assert.equal(compared.find(item=>item.label==='Definitive screening').quadratic,true);
 assert.equal(compared.find(item=>item.label==='Plackett–Burman with foldover').alias,0);
});

test('Existing-worksheet foldover preserves source rows and replay, with new run IDs and blank responses',async()=>{
 const {factorialWorksheet}=await import('../pyplot/core/doe-design.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 const planned={...planFor(1,'two-level',twoLevelFactors(3)),generators:[{mask:3,sign:1}]};
 const input=factorialWorksheet(planned);input.columns.push({name:'Notes',type:'text'});
 for(const row of input.rows){row[9]=10+row[6]+2*row[7];row.push('Recorded '+row[0]);}
 const source=worker('register',{input});
 const request={datasetId:source.id,version:source.version,name:'Folded experiment',flip:[0,1,2],seed:24,randomize:true,
  registrationKey:'qualify-foldover-key'};
 const preview=worker('doeFoldover',{...request,action:'preview'});
 assert.deepEqual([preview.original,preview.added,preview.before,preview.after],[4,4,1,0]);
 assert.equal(worker('list').datasets.length,1);
 const result=worker('doeFoldover',{...request,action:'apply'});
 assert.equal(worker('doeFoldover',{...request,action:'apply'}).id,result.id);
 assert.equal(result.source.parentDatasetId,source.id);
 assert.equal(result.rowCount,8);
 const values=(api,metadata)=>api('range',{datasetId:metadata.id,version:metadata.version,offset:0,limit:8}).columns.map(column=>column.values);
 const sourceValues=values(worker,source),childValues=values(worker,result);
 assert.deepEqual(childValues.map(column=>column.slice(0,4)),sourceValues);
 assert.deepEqual(childValues[3].slice(4),[2,2,2,2]);
 assert.deepEqual(childValues[9].slice(4),Array(4).fill(null));
 assert.deepEqual(childValues[10].slice(4),Array(4).fill(null));
 assert.deepEqual([...childValues[0].slice(4)].sort(),['R5','R6','R7','R8']);
 const capture=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{}});
 const restored=createWorkerService({portableImportsEnabled:true});
 await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob:capture.blob});
 const metadata=await restored('metadata',{datasetId:result.id,version:1});
 assert.deepEqual(metadata.source,result.source);
 assert.deepEqual(values(restored,metadata),childValues);
 const prior=await worker('explorerPage',{datasetId:source.id,version:1,offset:0,limit:1});
 const changed=await worker('explorerEdit',{datasetId:source.id,version:1,rowIndex:0,rowId:prior.rows[0].id,columnId:source.columns[6].id,value:2});
 assert.throws(()=>worker('doeFoldover',{...request,version:changed.version,action:'apply'}),/differs from the recorded schedule/);
});
