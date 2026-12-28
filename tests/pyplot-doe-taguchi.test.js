const {test}=require('node:test');
const assert=require('node:assert/strict');

const near=(actual,expected,tolerance=1e-8)=>assert.ok(Math.abs(actual-expected)<tolerance,`${actual} differs from ${expected}`);
const plan={version:10,array:'L8',name:'Robust coating',response:'Thickness',replicates:2,seed:42,randomize:true,
 factors:[{name:'Oven',column:1,levels:['Low','High']},{name:'Speed',column:2,levels:[8,12]}],pairs:[[0,1]],
 outer:'L4',noise:[{name:'Humidity',column:1,levels:[20,80]}],signal:{name:'Target',levels:[0,1,2],reference:0}};

test('Taguchi arrays are balanced and pairwise orthogonal, cross noise with signal, and reject aliased interactions',async()=>{
 const {TAGUCHI_ARRAYS,taguchiSchedule,taguchiWorksheet}=await import('../pyplot/core/doe-taguchi-design.mjs');
 for(const {id,levels,rows} of Object.values(TAGUCHI_ARRAYS)){
  for(let a=0;a<levels.length;a++)for(let b=a+1;b<levels.length;b++){
   const counts=Array(levels[a]*levels[b]).fill(0);
   for(const row of rows)counts[row[a]*levels[b]+row[b]]++;
   assert.ok(counts.every(count=>count===rows.length/counts.length),id+' columns '+(a+1)+' and '+(b+1));
  }
 }
 const schedule=taguchiSchedule(plan).runs;
 assert.equal(schedule.length,192);
 assert.deepEqual(taguchiSchedule(plan).runs,schedule);
 assert.notDeepEqual(taguchiSchedule({...plan,seed:7}).runs.map(row=>row.id),schedule.map(row=>row.id));
 assert.equal(new Set(schedule.map(row=>row.id)).size,schedule.length);
 assert.equal(schedule.filter(row=>row.factors[0]==='Low'&&row.noiseLevels[0]===80&&row.signal===1).length,16);
 assert.equal(taguchiWorksheet(plan).rows[0].at(-1),null);
 assert.throws(()=>taguchiSchedule({...plan,factors:[...plan.factors,{name:'Pressure',column:3,levels:[1,2]}]}),/confounded with Pressure/);
 assert.throws(()=>taguchiSchedule({...plan,array:'L18',factors:[{name:'Oven',column:2,levels:['Low','High']}],pairs:[]}),/3 levels/);
 assert.throws(()=>taguchiSchedule({...plan,array:'L32',outer:'L32',replicates:12}),/measurement rows/);
 const mixed=taguchiSchedule({...plan,array:'L18',factors:[plan.factors[0],{...plan.factors[1],levels:[8,10,12]}],pairs:[]});
 assert.equal(mixed.runs.length,432);
});

test('Static S/N conventions, dynamic slopes and degenerate measurements use explicit statistical definitions',async()=>{
 const {taguchiMetrics}=await import('../pyplot/core/doe-taguchi.mjs');
 const staticFit=sn=>taguchiMetrics([{y:2},{y:4}],{mode:'static',sn});
 near(staticFit('smaller').sn,-10);
 near(staticFit('larger').sn,-10*Math.log10((1/4+1/16)/2));
 near(staticFit('nominal-variance').sn,-10*Math.log10(2));
 near(staticFit('nominal-mean').sn,10*Math.log10(9/2));
 near(staticFit('nominal-adjusted').sn,10*Math.log10(4));
 assert.equal(taguchiMetrics([{y:0},{y:2}],{mode:'static',sn:'larger'}).sn,null);
 const observations=[{signal:1,y:2},{signal:1,y:4},{signal:2,y:5},{signal:2,y:7}];
 const fixed=taguchiMetrics(observations,{mode:'dynamic',reference:'fixed',signalReference:0,responseReference:0});
 near(fixed.slope,3);near(fixed.sd,Math.sqrt(4/3));near(fixed.sn,10*Math.log10(27/4));
 near(taguchiMetrics(observations,{mode:'dynamic',reference:'fixed',signalReference:0,responseReference:0,adjusted:true}).sn,10*Math.log10(27/4-1/10));
 const free=taguchiMetrics(observations,{mode:'dynamic',reference:'free'});
 near(free.slope,3);near(free.sd,Math.sqrt(2));near(free.sn,10*Math.log10(9/2));
 near(taguchiMetrics(observations,{mode:'dynamic',reference:'average',signalReference:1}).slope,3);
 assert.match(taguchiMetrics(observations,{mode:'dynamic',reference:'average',signalReference:5}).reason,/no observed response/);
 assert.equal(taguchiMetrics([{signal:1,y:2},{signal:2,y:4}],{mode:'dynamic',reference:'fixed',signalReference:0,responseReference:0}).sn,null);
});

test('Dynamic Taguchi fits, pins independent confirmation and restores the same model and formatting',async()=>{
 const {taguchiWorksheet}=await import('../pyplot/core/doe-taguchi-design.mjs');
 const {taguchiCsv,taguchiConfirmationWorksheet,taguchiFigure}=await import('../pyplot/core/doe-taguchi-render.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {TAGUCHI_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const api=createWorkerService(),worksheet=taguchiWorksheet(plan);
 for(const row of worksheet.rows){
  const slope=3+(row[6]==='High'?2:0)+(row[7]===12?1:0);
  row[10]=row[9]*slope+(row[8]===20?1:-1)*row[5];
 }
 const data=api('register',{input:worksheet}),ids=data.columns.map(column=>column.id),factors=ids.slice(6,8),signalId=ids[9],response=ids[10];
 const request={schemaVersion:1,methodVersion:1,method:'doe-taguchi',
  source:{datasetId:data.id,version:data.version,datasetSchemaVersion:data.schemaVersion,columnId:response},
  options:{columnIds:[response,...factors,ids[3],ids[4],ids[5],signalId],responses:[response],factors,controlId:ids[3],noiseId:ids[4],
   replicateId:ids[5],signalId,mode:'dynamic',reference:'fixed',signalReference:0,responseReference:0,adjusted:true,pairs:[[0,1]],
   scenario:['High',12],confirm:[[0,1],[0,-1],[1,7],[1,5],[2,13],[2,11]],metric:'slope',view:'signal',confidence:92}};
 const fitted=await api('statisticalComputation',request);
 const {result}=fitted,model=result.models.find(row=>row.metric==='slope');
 near(result.predictions.find(row=>row.metric==='slope').value,6);near(result.confirmation.slope,6);
 assert.deepEqual(result.tables.slope.map(row=>row.rank),[1,2]);
 assert.equal(model.df,12);
 assert.equal(result.runs.length,16);
 assert.ok(result.runs.every(row=>row.n===12&&row.signalLevels===3&&row.noiseConditions===4));
 const graph={...defaultGraphOptions(),title:'Coating confirmation'};
 assert.equal(taguchiFigure(fitted,graph,850,430).traces.length,16);
 assert.match(taguchiCsv(fitted).join(''),/Independent confirmation observations/);
 const confirmation=api('register',{input:taguchiConfirmationWorksheet(fitted,'taguchi-result')});
 assert.equal(confirmation.source.parentDatasetId,data.id);
 assert.equal(confirmation.rowCount,6);
 const document={id:'taguchi-result',kind:'doe-taguchi',title:'Coating',graph,request:fitted.request,policy:'manual'};
 const archive=await api('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:{
  schemaVersion:TAGUCHI_WORKSPACE_VERSION,documents:[document],open:[document.id],active:document.id,
  layout:{navigator:24,results:60,navigatorCollapsed:false,worksheetCollapsed:false},
 }}});
 const reopened=createWorkerService({portableImportsEnabled:true});
 const restored=await reopened('workspacePersistence',{action:'importPortable',confirmed:true,blob:archive.blob});
 const saved=restored.configuration.results.documents[0];
 assert.equal(saved.graph.title,graph.title);
 assert.deepEqual(await reopened('statisticalComputation',saved.request),fitted);
 await assert.rejects(api('statisticalComputation',{...request,options:{...request.options,scenario:['Medium',12]}}),/outside/);
 await assert.rejects(api('statisticalComputation',{...request,options:{...request.options,confirm:[[3,1]]}}),/planned signal levels/);
});

test('Imported wide responses match equivalent long responses and missing S/N does not hide means',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const api=createWorkerService();
 async function calculate(rows,layout){
  const wide=layout==='wide';
  const names=wide?['Material','Pressure','Driver','Iron']:['Material','Pressure','Noise','Response'];
  const data=api('register',{input:{name:layout,columns:names.map(name=>({name,type:'number'})),rows,source:{kind:'manual'}}});
  const [a,b,c,d]=data.columns.map(column=>column.id),factors=[a,b],responses=wide?[c,d]:[d],noiseId=wide?null:c;
  return (await api('statisticalComputation',{schemaVersion:1,method:'doe-taguchi',methodVersion:1,
   source:{datasetId:data.id,version:data.version,datasetSchemaVersion:data.schemaVersion,columnId:responses[0]},
   options:{columnIds:[...responses,...factors,...(noiseId?[noiseId]:[])],factors,responses,noiseId,sn:'larger',pairs:[[0,1]]}})).result;
 }
 const rows=[[1,1,10,11],[1,2,18,17],[2,1,13,13],[2,2,0,23]],wide=await calculate(rows,'wide');
 const long=await calculate(rows.flatMap(([a,b,x,y])=>[[a,b,1,x],[a,b,2,y]]),'long');
 assert.deepEqual(wide.tables,long.tables);
 assert.match(wide.models[0].reason,/Too few/);
 assert.equal(wide.runs.at(-1).sn,null);
 near(wide.runs.at(-1).mean,11.5);
 assert.equal(wide.models.find(row=>row.metric==='mean').df,0);
 assert.equal(wide.models.find(row=>row.metric==='mean').anova[0].p,null);
});
