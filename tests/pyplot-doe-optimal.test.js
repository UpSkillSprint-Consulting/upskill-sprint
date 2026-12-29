const {test}=require('node:test');
const assert=require('node:assert/strict');

const near=(actual,expected,tolerance=1e-8)=>assert.ok(Math.abs(actual-expected)<tolerance,`${actual} differs from ${expected}`);
const cross=(xs,ys)=>xs.flatMap(x=>ys.map(y=>[x,y]));
const combinations=(array,need)=>need===0?[[]]:array.flatMap((value,i)=>combinations(array.slice(i+1),need-1).map(rest=>[value,...rest]));

// Independent closed-form determinant for the intercept and two linear terms.
function determinant(points){
 const a=points.length,b=points.reduce((sum,[x])=>sum+x,0),c=points.reduce((sum,[,y])=>sum+y,0);
 const d=points.reduce((sum,[x])=>sum+x*x,0),e=points.reduce((sum,[x,y])=>sum+x*y,0),f=points.reduce((sum,[,y])=>sum+y*y,0);
 return a*(d*f-e*e)-b*(b*f-e*c)+c*(b*e-c*d);
}

async function registry(rows,columns=[{name:'Pressure',type:'number'},{name:'Speed',type:'number'}]){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs'),api=createWorkerService();
 const dataset=api('register',{input:{name:'Candidate plan',columns,rows,source:{kind:'manual'}}});
 const ids=dataset.columns.map(column=>column.id);
 function request(options={},roles=[0,1]){
  const factors=roles.map(index=>({id:ids[index],levels:[]})),statusId=options.statusId??null,completed=options.completedIds??[];
  return {schemaVersion:1,methodVersion:1,method:'doe-optimal',
   source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:factors[0].id},
   options:{columnIds:[...factors.map(item=>item.id),...[statusId].filter(Boolean),...completed],factors,size:4,...options}};
 }
 return {api,dataset,ids,request};
}

test('Optimal D search matches an exhaustive determinant oracle and protects required points',async()=>{
 const points=cross([-1,0,1],[-1,0,1]),input=points.map(([x,y],i)=>[x,y,i===0?-1:i===8?-2:0]);
 const {api,ids,request}=await registry(input,[{name:'Pressure',type:'number'},{name:'Speed',type:'number'},{name:'Flags',type:'integer'}]);
 const computed=await api('statisticalComputation',request({statusId:ids[2]}));
 const {result}=computed;
 const maximum=Math.max(...combinations(points.slice(1,8),3).map(rest=>determinant([points[0],...rest])));
 near(Math.exp(result.after.logDet),maximum);
 assert.equal(result.search.proven,true);
 assert.equal(result.search.evaluations,35);
 assert.equal(result.after.rank,3);
 assert.equal(result.schedule[0].status,'mandatory');
 assert.equal(result.excluded.explicit,1);
 assert.ok(result.schedule.every(row=>row.id!=='W9'));
 assert.ok(result.after.condition>=1);
 near(result.after.leverages.reduce((sum,value)=>sum+value,0),3);
 near(result.after.dRootPerRun,Math.cbrt(maximum)/4);
 assert.deepEqual(await api('statisticalComputation',computed.request),computed);
});

test('Distance-based selection matches exhaustive maximin scoring across scaled numeric and nominal factors',async()=>{
 const points=cross([10,20,80],['A','B']);
 const {api,request}=await registry(points,[{name:'Diameter',type:'number'},{name:'Plant',type:'text'}]);
 const {result}=await api('statisticalComputation',request({criterion:'distance',model:'none',size:3}));
 const spacing=points=>Math.min(...combinations(points,2).map(([[x1,y1],[x2,y2]])=>Math.sqrt(((x1-x2)/70)**2+Number(y1!==y2))));
 near(result.after.min,Math.max(...combinations(points,3).map(spacing)));
 assert.equal(result.after.rank,null);
 assert.equal(result.search.proven,true);
 const infeasible=request({criterion:'distance',model:'none',size:7});
 await assert.rejects(api('statisticalComputation',infeasible),/exceeds the candidate pool/);
});

test('Augmentation appends feasible grid runs, retains measurements, and restores design, audit and worksheet lineage',async()=>{
 const {api,dataset,ids,request}=await registry([[0,0,'completed',9],[2,0,'selected',null],[0,2,'mandatory',12]],
  [{name:'Pressure',type:'number'},{name:'Speed',type:'number'},{name:'Status',type:'text'},{name:'Yield',type:'number'}]);
 const {optimalWorksheet,optimalCsv,optimalFigure}=await import('../pyplot/core/doe-optimal-render.mjs');
 const {OPTIMAL_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const config=request({task:'augment',pool:'grid',factors:ids.slice(0,2).map(id=>({id,levels:[0,1,2]})),statusId:ids[2],
  completedIds:[ids[3]],size:5,constraints:[{weights:[1,1],max:3}],display:'leverage',randomize:true,seed:88});
 const fitted=await api('statisticalComputation',config),{result}=fitted;
 assert.equal(result.before.runs,3);
 assert.equal(result.after.runs,5);
 assert.deepEqual(result.schedule.slice(0,3).map(row=>row.row),[1,2,3]);
 assert.deepEqual(result.schedule.slice(0,3).map(row=>row.status),['completed','initial','completed']);
 assert.ok(result.schedule.slice(3).every(row=>row.row===null&&row.point[0]+row.point[1]<=3));
 const worksheet=await optimalWorksheet(fitted,{metadata:args=>api('metadata',args),range:args=>api('range',args)});
 assert.equal(worksheet.source.parentDatasetId,dataset.id);
 assert.deepEqual(worksheet.rows.map(row=>row.at(-1)),[9,null,12,null,null]);
 const derived=api('register',{input:worksheet});
 const graph={...defaultGraphOptions(),title:'Augmentation leverage'};
 assert.equal(optimalFigure(fitted,graph,720,520).traces[0].x.length,5);
 assert.match(optimalCsv(fitted).join(''),/Candidate decisions/);
 const document={id:'design',kind:'doe-optimal',title:'Augmentation',request:fitted.request,graph,policy:'manual'};
 const archive=await api('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:{
  schemaVersion:OPTIMAL_WORKSPACE_VERSION,documents:[document],active:'design',open:['design'],
  layout:{navigator:25,results:62,navigatorCollapsed:false,worksheetCollapsed:false},
 }}});
 const reopened=createWorkerService({portableImportsEnabled:true});
 const loaded=await reopened('workspacePersistence',{action:'importPortable',confirmed:true,blob:archive.blob});
 const restored=loaded.configuration.results.documents[0];
 assert.equal(restored.graph.title,graph.title);
 assert.equal(restored.request.options.seed,88);
 assert.deepEqual(await reopened('statisticalComputation',restored.request),fitted);
 assert.equal(reopened('metadata',{datasetId:derived.id,version:1}).source.parentVersion,1);
 await assert.rejects(api('statisticalComputation',{...config,options:{...config.options,constraints:[{weights:[1,0],max:1}]}}),/initial source row 2/);
});

test('Exchange improves a marked design and evaluates rank-deficient worksheets without inventing leverage',async()=>{
 const points=cross([-1,0,1],[-1,0,1]);
 const {api,ids,request}=await registry(points.map(([x,y],i)=>[x,y,i===0?-1:[1,3,4].includes(i)?1:0]),
  [{name:'Pressure',type:'number'},{name:'Speed',type:'number'},{name:'Run status',type:'integer'}]);
 const exchanged=await api('statisticalComputation',request({task:'exchange',statusId:ids[2]}));
 assert.equal(exchanged.result.before.runs,4);
 assert.equal(exchanged.result.after.runs,4);
 assert.ok(exchanged.result.after.logDet>exchanged.result.before.logDet);
 assert.equal(exchanged.result.schedule[0].id,'W1');
 const source=await registry([[0,0],[1,1],[2,2]]);
 const audit=await source.api('statisticalComputation',source.request({task:'evaluate'}));
 assert.equal(audit.result.after.rank,2);
 assert.deepEqual(audit.result.after.aliases,['Speed']);
 assert.equal(audit.result.after.maxLeverage,null);
 await assert.rejects(source.api('statisticalComputation',source.request({size:3})),/cannot estimate/);
});

test('Larger bounded searches are seeded and improve over their starting design; mixture grids use the simplex',async()=>{
 const coordinates=Array.from({length:10},(_,i)=>i);
 const source=await registry(cross(coordinates,coordinates));
 for(const criterion of ['d-optimal','distance']){
  const request=source.request({size:9,seed:112,criterion,starts:3,passes:4});
  const fit=await source.api('statisticalComputation',request);
  assert.equal(fit.result.search.proven,false);
  assert.equal(fit.result.search.starts,3);
  assert.ok(fit.result.search.score[0]>=fit.result.search.initialScore[0]-1e-9);
  assert.deepEqual(await source.api('statisticalComputation',request),fit);
 }
 const blend=await registry([[1,0,0]],[{name:'A',type:'number'},{name:'B',type:'number'},{name:'C',type:'number'}]);
 const {result}=await blend.api('statisticalComputation',blend.request({size:6,model:'mixture-quadratic',pool:'grid',
  factors:blend.ids.map(id=>({id,levels:[0,.5,1]}))},[0,1,2]));
 assert.equal(result.candidates.length,6);
 assert.equal(result.after.rank,6);
 assert.equal(result.schedule.length,6);
 assert.ok(result.schedule.every(row=>row.point.reduce((sum,value)=>sum+value,0)===1));
 await assert.rejects(blend.api('statisticalComputation',blend.request({model:'mixture-linear',pool:'grid',size:3,
  factors:blend.ids.map(id=>({id,levels:[0,.2]}))},[0,1,2])),/candidate pool/);
});
