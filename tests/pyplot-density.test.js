const assert=require('node:assert/strict');
const {test}=require('node:test');

test('Density Plot overlays both data layouts and restores smoothing, themes, and source pins',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {createPlotlyThemeTemplate}=await import('../pyplot/core/plotly-theme-adapter.mjs');
 const {densityCurveCsv,densityPlotFigure,densityPlotNote}=await import('../pyplot/core/density-render.mjs');
 const {DENSITY_PLOT_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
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
 const [x,estimate]=curve.reduce((near,point)=>Math.abs(point[0])<Math.abs(near[0])?point:near);
 const expected=values.reduce((sum,value)=>sum+Math.exp(-.5*((x-value)/h)**2),0)/(values.length*h*Math.sqrt(2*Math.PI));
 assert.ok(Math.abs(x)<h/8&&Math.abs(estimate-expected)<.002);
 assert.ok(Math.abs(wide.result.groups[0].bandwidth-h)<1e-10);
 const smoothed=await compute(value,{...grouping,smoothing:2});
 assert.ok(smoothed.result.groups[0].curve[0][0]<curve[0][0]);
 assert.deepEqual(smoothed.observations,grouped.observations);
 await assert.rejects(()=>compute(value,{...grouping,smoothing:0}),{code:'INVALID_STATISTICAL_REQUEST'});
 await assert.rejects(()=>compute(before,{columnIds:[before,differentUnits]}),{code:'INVALID_STATISTICAL_MEASUREMENT'});

 const density={range:[-5,4],groups:[{key:smoothed.result.groups[0].key,color:'#993300',width:3,dash:'dot',fillOpacity:.2,rug:true}]};
 const graph={...defaultGraphOptions(),presetId:'arctic-report',overrides:{lineWidth:4},
  formatting:{...defaultPlotFormatting(true),density}};
 const figure=densityPlotFigure(wide,createPlotlyThemeTemplate(graph.presetId,graph.overrides),String);
 assert.equal(figure.labels.y,'Probability density');
 assert.equal(figure.labels.x,'Measurement (mm)');
 assert.ok(figure.traces.every(trace=>trace.mode==='lines'&&trace.line.width===4));
 assert.notEqual(figure.traces[0].line.color,figure.traces[1].line.color);
 const styled=densityPlotFigure(smoothed,createPlotlyThemeTemplate(graph.presetId,graph.overrides),String,density);
 assert.deepEqual(styled.axes.x.range,[-5,4]);
 assert.deepEqual(styled.traces[0].line,{color:'#993300',width:3,dash:'dot',simplify:false});
 assert.equal(styled.traces[0].fillcolor,'rgba(153,51,0,0.2)');
 assert.equal(styled.traces[1].fill,undefined);
 assert.deepEqual(styled.traces[2].x,values);
 assert.match(densityPlotNote(smoothed,density),/Effective bandwidth by group: Before .* mm/);
 const csv=densityCurveCsv(smoothed).join('');
 assert.match(csv,/^group,unit,observations,bandwidth,x,density\r\n"Before","mm",9,/);
 assert.match(csv,/"After","mm",9,/);
 assert.match(densityCurveCsv({result:{unit:null,groups:[{label:'=1+1',n:2,bandwidth:1,curve:[[1,2]]}]}}).join(''),/"'=1\+1"/);

 const saved={schemaVersion:DENSITY_PLOT_WORKSPACE_VERSION,open:['density-1'],active:'density-1',
  layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'density-1',kind:'density',title:'Density Plot',request:smoothed.request,policy:'manual',graph,showDataSummary:true}]};
 await assert.rejects(()=>worker('workspacePersistence',{action:'capture',confirmed:true,
  configuration:{results:{...saved,schemaVersion:DENSITY_PLOT_WORKSPACE_VERSION-1}}}),{code:'INVALID_RESULT_CONFIGURATION'});
 const invalid={...graph,formatting:{...graph.formatting,density:{...density,range:[4,-5]}}};
 await assert.rejects(()=>worker('workspacePersistence',{action:'capture',confirmed:true,
  configuration:{results:{...saved,documents:[{...saved.documents[0],graph:invalid}]}}}),{code:'INVALID_RESULT_CONFIGURATION'});
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:saved}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const payload=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(payload.configuration.results,saved);
 assert.deepEqual(await restored('statisticalComputation',smoothed.request),smoothed);
});

test('Density keeps a tight cluster in place with a remote outlier and responds to smoothing',async()=>{
 const {gaussianDensity,densityRug,DENSITY_RUG_LIMIT}=await import('../pyplot/core/density-kernel.mjs');
 const n=50001,outlier=1e6,sm=.25;
 const values=Float64Array.from({length:n},(_,index)=>index===n-1?outlier:index<25000?-.5:.5);
 const {bandwidth,curve}=await gaussianDensity(values,sm,async()=>{});
 const mean=outlier/n;
 const deviation=Math.sqrt((25000*((-.5-mean)**2+(.5-mean)**2)+(outlier-mean)**2)/(n-1));
 const h=1.06*Math.min(deviation,1/1.349)*n**(-.2)*sm;
 const [x,y]=curve.reduce((best,point)=>point[1]>best[1]?point:best);
 const exact=(25000*Math.exp(-.5*((x+.5)/h)**2)+25000*Math.exp(-.5*((x-.5)/h)**2)+Math.exp(-.5*((x-outlier)/h)**2))/
  (n*h*Math.sqrt(2*Math.PI));
 assert.ok(Math.abs(bandwidth-h)<1e-8);
 assert.ok(Math.abs(Math.abs(x)-.5)<=h/8,'the peak stays near one of the two modes');
 assert.ok(curve.some(([value,density])=>Math.abs(value+.5)<=h/8&&density>y*.99));
 assert.ok(curve.some(([value,density])=>Math.abs(value-.5)<=h/8&&density>y*.99));
 assert.ok(Math.abs(y/exact-1)<.001);
 assert.ok(curve.some(([value,density])=>Math.abs(value-outlier)<=h&&density>0));
 assert.ok(curve.slice(1).every(([value,density],index)=>value>curve[index][0]&&Number.isFinite(density)&&density>=0));
 const smooth=await gaussianDensity(values,2,async()=>{});
 assert.ok(Math.abs(smooth.bandwidth-bandwidth*8)<1e-8);
 assert.ok(Math.max(...smooth.curve.map(([,density])=>density))<y);
 const marks=densityRug(values);
 assert.equal(marks.length,DENSITY_RUG_LIMIT);
 assert.equal(marks.at(-1),outlier);
});
