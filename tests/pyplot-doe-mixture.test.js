const {test}=require('node:test');
const assert=require('node:assert/strict');

const parts=['Emmenthaler','Gruyere','Broth'].map(name=>({name,low:0,high:1}));
const design={version:9,family:'simplex-centroid',name:'Fondue design',response:'Flavor',units:'proportion',
 components:parts,constraints:[],degree:2,totals:[1],process:[],replicates:1,blocks:'one',randomize:false,seed:42,augment:false};
const near=(actual,expected,tolerance=1e-8)=>assert.ok(Math.abs(actual-expected)<tolerance,`${actual} differs from ${expected}`);

test('Mixture design geometry, constrained vertices, units and reproducible crossings',async()=>{
 const {mixtureSchedule,feasibleMixture,fromMixtureProportions,toMixtureProportions}=await import('../pyplot/core/doe-mixture-design.mjs');
 const centroid=mixtureSchedule(design);
 assert.equal(centroid.runs.length,7);
 assert.deepEqual(centroid.runs.at(-1).point,[1/3,1/3,1/3]);
 const lattice=mixtureSchedule({...design,family:'simplex-lattice',degree:4});
 assert.equal(lattice.runs.length,15);
 assert.ok(lattice.runs.every(row=>row.point.every(value=>Number.isInteger(4*value))));
 const bounded={...design,family:'extreme-vertices',degree:2,components:parts.map((item,i)=>({...item,low:i===0?.2:0,high:i===0?.6:1})),
  constraints:[{weights:[0,1,0],max:.5}]};
 const {recipe,runs}=mixtureSchedule(bounded),vertices=runs.filter(row=>row.kind==='Extreme vertex');
 assert.equal(vertices.length,5);
 for(const point of [[.2,0,.8],[.6,0,.4],[.6,.4,0],[.5,.5,0],[.2,.5,.3]]){
  assert.ok(vertices.some(row=>row.point.every((value,i)=>Math.abs(value-point[i])<1e-9)));
 }
 assert.ok(runs.every(row=>feasibleMixture(recipe,row.point)));
 assert.equal(runs.filter(row=>row.kind==='Edge midpoint').length,5);
 const withoutCentroid=mixtureSchedule({...bounded,regionCentroid:false});
 assert.equal(withoutCentroid.runs.length,10);
 assert.deepEqual(withoutCentroid.runs,runs.slice(0,-1));
 assert.equal(runs.length,11);
 assert.equal(runs.at(-1).kind,'Region centroid');
 assert.equal(mixtureSchedule({...bounded,regionCentroid:false,augment:true}).runs.some(row=>row.kind==='Region centroid'),false);
 const point=[.4,.3,.3];
 for(const units of ['proportion','percent','amount','pseudo']){
  const exported=fromMixtureProportions(point,recipe,units,250);
  toMixtureProportions(exported,recipe,units,250).forEach((value,i)=>near(value,point[i]));
 }
 assert.throws(()=>toMixtureProportions([.4,.3,.25],recipe,'proportion',250),/total/);
 assert.throws(()=>mixtureSchedule({...bounded,constraints:[{weights:[1,0,0],max:.199}]}),/full-dimensional/);
 const crossed={...bounded,process:[{name:'Temperature',levels:[80,90]}],totals:[20,40],replicates:2,blocks:'replicate',randomize:true};
 const sequence=mixtureSchedule(crossed).runs;
 assert.equal(sequence.length,runs.length*8);
 assert.deepEqual(mixtureSchedule(crossed).runs,sequence);
 assert.notDeepEqual(mixtureSchedule({...crossed,seed:43}).runs.map(row=>row.id),sequence.map(row=>row.id));
 assert.equal(sequence.slice(0,runs.length*4).every(row=>row.block===1),true);
});

test('Scheffé mixture–process and amount fit, feasible traces, and exact workspace replay',async()=>{
 const {mixtureSchedule,mixtureWorksheet,feasibleMixture}=await import('../pyplot/core/doe-mixture-design.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {MIXTURE_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {mixtureCsv,mixtureFigure}=await import('../pyplot/core/doe-mixture-render.mjs');
 const plan={...design,family:'extreme-vertices',units:'amount',components:parts.map((item,i)=>({...item,low:i===0?.2:0})),
  constraints:[{weights:[0,1,0],max:.7}],process:[{name:'Temperature',levels:[80,90]}],totals:[10,20,30],replicates:2};
 const schedule=mixtureSchedule(plan),sheet=mixtureWorksheet(plan);
 const expected=(a,b,c,temp,total)=>10*a+20*b+30*c+8*a*b+4*b*c+(2*a+3*b+4*c)*(temp-85)/5+
  (3*a+4*b+5*c)*(total-20)/10+(a+2*b+3*c)*((total-20)/10)**2;
 for(const [i,row] of schedule.runs.entries())sheet.rows[i][11]=expected(...row.point,row.factors[0],row.total)+(row.replicate===1?.01:-.01);
 const api=createWorkerService(),data=api('register',{input:sheet});
 const [, , ,block, , ,total,...ids]=data.columns.map(column=>column.id);
 const [a,b,c,process,y]=ids;
 const options={components:[a,b,c].map((id,i)=>({...plan.components[i],id})),model:'quadratic',constraints:plan.constraints,
  process:[{id:process,levels:[80,90]}],units:'amount',totalColumnId:total,blockColumnId:block,
  fixedTotal:10,amountLevels:plan.totals,quadraticAmount:true,omitPairs:['0:2'],columnIds:[y,a,b,c,process,total,block],
  view:{kind:'trace',axes:[0,1,2],direction:'piepel',process:[85],amount:25},
  reference:[.4,.3,.3],prediction:{point:[.4,.3,.3],process:[85],amount:25}};
 const request={schemaVersion:1,methodVersion:1,method:'doe-mixture',options,
  source:{datasetId:data.id,version:1,datasetSchemaVersion:data.schemaVersion,columnId:y}};
 const fit=await api('statisticalComputation',request),{result}=fit;
 near(result.scenario.estimate,expected(.4,.3,.3,85,25));
 near(result.coefficients.find(row=>row.name==='Emmenthaler × Gruyere').estimate,8);
 near(result.coefficients.find(row=>row.name==='Broth × Amount²').estimate,3);
 assert.ok(result.scenario.confidence[0]<result.scenario.estimate);
 assert.equal(result.slice.traces.length,3);
 for(const trace of result.slice.traces)for(const row of trace.points)assert.ok(feasibleMixture(plan,row.point));
 const other=await api('statisticalComputation',{...request,options:{...options,view:{...options.view,direction:'cox'}}});
 assert.notDeepEqual(other.result.slice.traces[1].points,fit.result.slice.traces[1].points);
 const contour=await api('statisticalComputation',{...request,options:{...options,view:{...options.view,kind:'ternary'}}});
 const plot=mixtureFigure(contour,defaultGraphOptions(),800,500);
 assert.ok(plot.traces.some(trace=>trace.mode==='lines'));
 assert.ok(contour.result.slice.grid.flat().some(row=>row.fit===null));
 assert.equal(mixtureFigure(contour,defaultGraphOptions(),800,500,true).traces[0].type,'surface');
 assert.match(mixtureCsv(fit).join(''),/Response trace/);
 const saved={id:'mix',kind:'doe-mixture',title:'Fondue',graph:defaultGraphOptions(),request:fit.request,policy:'manual'};
 const archive=await api('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:{
  schemaVersion:MIXTURE_WORKSPACE_VERSION,documents:[saved],open:['mix'],active:'mix',
  layout:{navigator:23,results:58,navigatorCollapsed:false,worksheetCollapsed:false}
 }}});
 const reopened=createWorkerService({portableImportsEnabled:true});
 const restore=await reopened('workspacePersistence',{action:'importPortable',confirmed:true,blob:archive.blob});
 assert.deepEqual(await reopened('statisticalComputation',restore.configuration.results.documents[0].request),fit);
 await assert.rejects(api('statisticalComputation',{...request,options:{...options,prediction:{...options.prediction,point:[.1,.5,.4]}}}),/feasible blend/);
});

test('Degree-two extreme vertices recover Minitab edge midpoints and a four-component quadratic fit',async()=>{
 const {mixtureSchedule,mixtureWorksheet}=await import('../pyplot/core/doe-mixture-design.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {MIXTURE_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const components=['A','B','C','D'].map(name=>({name,low:0,high:1}));
 const plan={...design,family:'extreme-vertices',components,regionCentroid:false,replicates:2};
 const {runs}=mixtureSchedule(plan);
 assert.equal(runs.length,20);
 const keys=points=>points.map(point=>point.map(x=>x.toFixed(6)).join(',')).sort();
 const referenceEdges=components.flatMap((_,i)=>components.slice(i+1).map((_,j)=>
  components.map((_,k)=>i===k||i+j+1===k?.5:0)));
 assert.deepEqual(keys(runs.slice(0,10).filter(run=>run.kind==='Edge midpoint').map(run=>run.point)),keys(referenceEdges));
 const constrained={...plan,replicates:1,components:[{name:'A',low:.1,high:.65},...components.slice(1)]};
 const {runs:prism}=mixtureSchedule(constrained);
 const prismEdges=[
  [.1,0,.45,.45],[.1,.45,0,.45],[.1,.45,.45,0],
  [.65,0,.175,.175],[.65,.175,0,.175],[.65,.175,.175,0],
  [.375,.625,0,0],[.375,0,.625,0],[.375,0,0,.625],
 ];
 assert.equal(prism.length,15);
 assert.deepEqual(keys(prism.filter(run=>run.kind==='Edge midpoint').map(run=>run.point)),keys(prismEdges));
 const redundant=mixtureSchedule({...constrained,constraints:[
  {weights:[1,0,0,0],max:.65},{weights:[0,1,1,0],max:.9},
 ]});
 assert.deepEqual(keys(redundant.runs.map(run=>run.point)),keys(prism.map(run=>run.point)));
 const twoComponent={...plan,components:[{name:'A',low:.12,high:.72},components[1]],replicates:1};
 const two=mixtureSchedule(twoComponent);
 assert.deepEqual(keys(two.runs.map(run=>run.point)),keys([[.12,.88],[.72,.28],[.42,.58]]));
 assert.equal(two.runs[2].kind,'Region centroid');
 assert.deepEqual(mixtureSchedule({...twoComponent,regionCentroid:true}).runs,two.runs);
 assert.equal(mixtureSchedule({...twoComponent,boundaryBlends:'edge-midpoints'}).runs[2].kind,'Edge midpoint');

 const api=createWorkerService();
 const midpointDataset=api('register',{input:mixtureWorksheet(twoComponent)});
 const earlierMidpointDataset=api('register',{input:mixtureWorksheet({...twoComponent,name:'Earlier two-component design',boundaryBlends:'edge-midpoints'})});
 const register=(input,model)=>{
  const table=mixtureWorksheet(input),{runs}=mixtureSchedule(input);
  runs.forEach(({point:[a,b,c,d],replicate},i)=>{
   table.rows[i][11]=3*a+4*b+5*c+6*d+.25*b*c+(replicate===1?-.05:.05);
  });
  if(model==='linear')delete table.source.doe.boundaryBlends;
  const data=api('register',{input:table});
  const ids=data.columns.map(column=>column.id);
  const options={model,columnIds:[ids[11],...ids.slice(7,11),ids[6],ids[3]],components:input.components.map((part,i)=>({...part,id:ids[i+7]})),
   constraints:[],process:[],units:'proportion',totalColumnId:ids[6],amountLevels:[1],fixedTotal:1,blockColumnId:ids[3]};
  return {data,request:{schemaVersion:1,methodVersion:1,method:'doe-mixture',options,
   source:{datasetId:data.id,version:1,datasetSchemaVersion:data.schemaVersion,columnId:ids[11]}}};
 };
 const quadratic=register(plan,'quadratic');
 const legacy=register({...plan,name:'Earlier design',boundaryBlends:'face-centroids'},'linear');
 assert.equal(quadratic.data.source.doe.boundaryBlends,'edge-midpoints');
 assert.equal(legacy.data.source.doe.boundaryBlends,'face-centroids');
 assert.equal(legacy.data.rowCount,16);
 const fits=await Promise.all([quadratic,legacy].map(({request})=>api('statisticalComputation',request)));
 assert.equal(fits[0].result.coefficients.length,10);
 near(fits[0].result.coefficients.find(row=>row.name==='B × C').estimate,.25);
 assert.equal(fits[0].result.df,10);
 near(fits[0].result.rss,.05);
 const constrainedFit=await api('statisticalComputation',register(constrained,'quadratic').request);
 assert.equal(constrainedFit.result.df,5);
 near(constrainedFit.result.coefficients.find(row=>row.name==='B × C').estimate,.25);
 const documents=fits.map((fit,i)=>({id:'mixture-'+i,kind:'doe-mixture',title:'Mixture '+i,
  graph:defaultGraphOptions(),request:fit.request,policy:'manual'}));
 const archive=await api('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:{
  schemaVersion:MIXTURE_WORKSPACE_VERSION,documents,open:documents.map(doc=>doc.id),active:documents[0].id,
  layout:{navigator:23,results:58,navigatorCollapsed:false,worksheetCollapsed:false}
 }}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const {configuration}=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob:archive.blob});
 for(const [dataset,label] of [[midpointDataset,'Region centroid'],[earlierMidpointDataset,'Edge midpoint']]){
  const data=await restored('metadata',{datasetId:dataset.id,version:dataset.version});
  assert.equal(mixtureSchedule(data.source.doe).runs[2].kind,label);
 }
 for(const [i,doc] of configuration.results.documents.entries()){
  assert.deepEqual(await restored('statisticalComputation',doc.request),fits[i]);
 }
});

test('DOE display rounding keeps the mixture fit and exported CSV at full precision',async()=>{
 const {mixtureWorksheet}=await import('../pyplot/core/doe-mixture-design.mjs');
 const {doeNumberText,doeReportNumber}=await import('../pyplot/core/doe-display.mjs');
 const {mixtureCsv}=await import('../pyplot/core/doe-mixture-render.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const components=[{name:'A',low:.12,high:.72},{name:'B',low:0,high:1}];
 const input=mixtureWorksheet({...design,family:'extreme-vertices',components,regionCentroid:false});
 const estimates=[4.12567891,7.87654321,1.123456789];
 for(const row of input.rows){
  const [a,b]=row.slice(7,9);
  row[9]=estimates[0]*a+estimates[1]*b+estimates[2]*a*b;
 }
 const api=createWorkerService(),dataset=api('register',{input});
 const ids=dataset.columns.map(column=>column.id);
 const fit=await api('statisticalComputation',{
  schemaVersion:1,methodVersion:1,method:'doe-mixture',
  source:{datasetId:dataset.id,version:1,datasetSchemaVersion:dataset.schemaVersion,columnId:ids[9]},
  options:{model:'quadratic',columnIds:[ids[9],ids[7],ids[8],ids[6],ids[3]],units:'proportion',
   components:components.map((component,i)=>({...component,id:ids[i+7]})),totalColumnId:ids[6],
   amountLevels:[1],fixedTotal:1,blockColumnId:ids[3],constraints:[],process:[]}
 });
 const midpoint=fit.result.residuals.find(row=>row.row===3);
 assert.equal(midpoint.point[1],0.5800000000000001);
 assert.equal(doeNumberText(midpoint.point[1]),'0.58');
 near(midpoint.fit,input.rows[2][9],1e-12);
 assert.equal(fit.result.coefficients.length,estimates.length);
 const csv=mixtureCsv(fit).join('');
 for(const [index,term] of fit.result.coefficients.entries()){
  near(term.estimate,estimates[index],1e-10);
  assert.notEqual(doeReportNumber(term.estimate),String(term.estimate));
  assert.ok(csv.includes('"'+term.name+'",'+String(term.estimate)+','),term.name+' must export the full coefficient');
 }
 assert.ok(csv.includes('3,0.42,0.5800000000000001,1,1,'), 'CSV must export the full midpoint coordinates');
});
