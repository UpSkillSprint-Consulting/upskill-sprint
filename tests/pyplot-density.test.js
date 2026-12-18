const assert=require('node:assert/strict');
const {test}=require('node:test');

test('Density Plot overlays both data layouts and restores smoothing, themes, and source pins',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {createPlotlyThemeTemplate}=await import('../pyplot/core/plotly-theme-adapter.mjs');
 const {densityPlotFigure}=await import('../pyplot/core/density-render.mjs');
 const {DENSITY_PLOT_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const worker=createWorkerService();
 const values=[-4,-3,-2,-1,0,1,2,3,4];
 const rows=values.flatMap((value,index)=>[
  [value,value+20,value,'Before',5,index],
  [null,null,value+20,'After',null,index],
 ]);
 rows.push([null,null,1,null,null,null],[null,null,null,'Before',null,null]);
 const {id,version,schemaVersion,columns}=worker('register',{input:{name:'Density sample',source:{kind:'sample'},
  columns:[
   ...['Before','After','Value'].map(name=>({name,type:'number',unit:'mm'})),{name:'Group',type:'text'},
   {name:'Constant',type:'number',unit:'mm'},{name:'Different units',type:'number',unit:'kg'},
  ],rows}});
 const [before,after,value,category,constant,differentUnits]=columns.map(column=>column.id);
 const input=(columnId,options)=>({schemaVersion:1,method:'density',methodVersion:1,
  source:{datasetId:id,version,datasetSchemaVersion:schemaVersion,columnId},options});
 const compute=(columnId,options)=>worker('statisticalComputation',input(columnId,options));
 const wide=await compute(before,{columnIds:[before,after,constant],smoothing:1});
 const grouping={layout:'category',categoryColumnId:category};
 const {result:{levels}}=await compute(value,{...grouping,listGroups:true});
 const grouped=await compute(value,{...grouping,groupKeys:levels.map(group=>group.key),smoothing:1});
 assert.deepEqual(grouped.result.groups.map(({label,n})=>[label,n]),[['Before',9],['After',9]]);
 assert.equal(grouped.observations.excluded.missingGroup,1);
 assert.equal(grouped.observations.excluded.missing,1);
 assert.deepEqual(grouped.result.groups.map(group=>group.curve),wide.result.groups.slice(0,2).map(group=>group.curve));
 assert.equal(wide.result.groups[2].curve,null);
 const curve=wide.result.groups[0].curve;
 let area=0;
 for(let i=1;i<curve.length;i++){
  const [x,y]=curve[i], [previousX,previousY]=curve[i-1];
  assert.ok(x>previousX&&Number.isFinite(y)&&y>=0);
  area+=(x-previousX)*(y+previousY)/2;
 }
 assert.ok(Math.abs(area-1)<.001);
 // Independent Gaussian sum for the symmetric sample using Scott's normal-reference bandwidth.
 const h=1.06*Math.sqrt(7.5)*9**(-1/5);
 const expectedAtZero=values.reduce((sum,x)=>sum+Math.exp(-.5*(x/h)**2),0)/(values.length*h*Math.sqrt(2*Math.PI));
 const [x,estimate]=curve.reduce((near,point)=>Math.abs(point[0])<Math.abs(near[0])?point:near);
 assert.ok(Math.abs(x)<1e-10&&Math.abs(estimate-expectedAtZero)<.002);
 const smoothed=await compute(value,{...grouping,smoothing:2});
 assert.ok(smoothed.result.groups[0].curve[0][0]<curve[0][0]);
 assert.deepEqual(smoothed.observations,grouped.observations);
 await assert.rejects(()=>compute(value,{...grouping,smoothing:0}),{code:'INVALID_STATISTICAL_REQUEST'});
 await assert.rejects(()=>compute(before,{columnIds:[before,differentUnits]}),{code:'INVALID_STATISTICAL_MEASUREMENT'});

 const graph={...defaultGraphOptions(),presetId:'arctic-report',overrides:{lineWidth:4}};
 const figure=densityPlotFigure(wide,createPlotlyThemeTemplate(graph.presetId,graph.overrides),String);
 assert.equal(figure.labels.y,'Probability density');
 assert.equal(figure.labels.x,'Measurement (mm)');
 assert.ok(figure.traces.every(trace=>trace.mode==='lines'&&trace.line.width===4));
 assert.notEqual(figure.traces[0].line.color,figure.traces[1].line.color);

 const saved={schemaVersion:DENSITY_PLOT_WORKSPACE_VERSION,open:['density-1'],active:'density-1',
  layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'density-1',kind:'density',title:'Density Plot',request:smoothed.request,policy:'manual',graph,showDataSummary:true}]};
 await assert.rejects(()=>worker('workspacePersistence',{action:'capture',confirmed:true,
  configuration:{results:{...saved,schemaVersion:DENSITY_PLOT_WORKSPACE_VERSION-1}}}),{code:'INVALID_RESULT_CONFIGURATION'});
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:saved}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const payload=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(payload.configuration.results,saved);
 assert.deepEqual(await restored('statisticalComputation',smoothed.request),smoothed);
});
