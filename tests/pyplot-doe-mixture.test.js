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
 assert.ok(runs.some(row=>row.kind==='Face centroid'));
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
