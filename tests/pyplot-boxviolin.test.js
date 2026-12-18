const assert=require('node:assert/strict');
const {test}=require('node:test');

test('BoxViolin shares source groups while retaining separate panels, options, and styles on restore',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {boxViolinFigure,boxViolinLayout}=await import('../pyplot/core/boxviolin-render.mjs');
 const {createPlotlyThemeTemplate}=await import('../pyplot/core/plotly-theme-adapter.mjs');
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const worker=createWorkerService();
 const {id,version,schemaVersion,columns}=worker('register',{input:{name:'Distribution samples',source:{kind:'sample'},
  columns:[{name:'Normal',type:'number'},{name:'Skewed',type:'number'},{name:'Bimodal',type:'number'},{name:'Shift',type:'text'}],
  rows:[[4,2,1,'A'],[5,3,2,'B'],[5,4,9,'B'],[6,30,10,'B']]}});
 const columnIds=columns.slice(0,3).map(column=>column.id);
 const source={datasetId:id,version,datasetSchemaVersion:schemaVersion,columnId:columnIds[0]};
 const options={columnIds,summaryMode:'mean-sd',points:'inside',violin:{points:'hidden',smoothing:1.8,showQuartiles:false}};
 const compute=next=>worker('statisticalComputation',{schemaVersion:1,method:'boxviolin',methodVersion:1,source,options:next});
 const data=await compute(options);
 assert.deepEqual(data.result.boxes.map(item=>[item.primary.key,item.n]),data.result.violin.map(item=>[item.primary.key,item.n]));
 assert.ok(data.result.boxes.every(item=>item.box.bounds&&item.marks.length===4));
 assert.ok(data.result.violin.every(item=>item.curve.length===81&&!item.marks.length));
 await assert.rejects(()=>compute({...options,violin:{arrangement:'split'}}),{code:'INVALID_STATISTICAL_REQUEST'});
 const split=await compute({...options,columnIds:columnIds.slice(0,2),violin:{arrangement:'split'}});
 assert.equal(split.result.violin.length,2);
 const ordered={columnIds,groupingColumnIds:[columns[3].id]};
 const discovered=await compute({...ordered,listGroups:true});
 const splitLeft=discovered.result.subgroups.find(group=>group.label==='B').key;
 const orderedSplit=await compute({...ordered,violin:{arrangement:'split',splitLeft}});
 assert.equal(orderedSplit.result.violin.length,6);
 const area=await compute({...options,violin:{widthMode:'area',medianOnly:true,showQuartiles:false}});
 const areaFigure=boxViolinFigure(area,createPlotlyThemeTemplate('qat-professional',{}),String,{});
 const areas=areaFigure.traces.filter(trace=>trace.xaxis==='x2'&&trace.fill==='toself').map(({x,y})=>{
  const n=x.length/2;
  return x.slice(0,n-1).reduce((sum,value,index)=>sum+
   ((x[x.length-1-index]-value)+(x[x.length-2-index]-x[index+1]))*(y[index+1]-y[index])/2,0);
 });
 assert.ok(areas.every(value=>Math.abs(value-areas[0])<1e-10));
 assert.ok(areaFigure.traces.some(trace=>trace.xaxis==='x2'&&trace.hovertemplate?.startsWith('Median:')));
 assert.ok(!areaFigure.traces.some(trace=>trace.xaxis==='x2'&&trace.hovertemplate?.startsWith('Quartile:')));

 const graph={...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),
  boxStyle:{fillColor:'#123456',panelTitle:'Summary'},violinStyle:{fillColor:'#AA9955',panelTitle:'Density'},
  boxViolin:{range:[-5,40],colors:[{key:columnIds[0],color:'#123ABC'}]}}};
 const figure=boxViolinFigure(data,createPlotlyThemeTemplate(graph.presetId,{}),String,graph.formatting);
 const bodies=figure.traces.filter(trace=>trace.fill==='toself');
 assert.deepEqual(bodies.map(trace=>trace.xaxis??'x'),['x','x','x','x2','x2','x2']);
 assert.ok(bodies.slice(0,3).every(trace=>trace.fillcolor==='rgba(18,52,86,0.44)'));
 assert.ok(bodies.slice(3).every(trace=>trace.fillcolor==='rgba(170,153,85,0.38)'));
 const base={xaxis:{},yaxis:{},shapes:[],annotations:[],margin:{t:16,b:62}};
 const layout=boxViolinLayout(figure,base,graph,String,1000);
 assert.equal(layout.yaxis2.matches,'y');
 assert.deepEqual(layout.yaxis.range,[-5,40]);
 assert.deepEqual(layout.yaxis2.range,[-5,40]);
 assert.equal(bodies[0].line.color,'#123ABC');
 assert.equal(bodies[3].line.color,'#123ABC');
 assert.deepEqual(layout.annotations.map(note=>note.text),['Summary','Density']);

 const saved={schemaVersion:25,open:['boxviolin-1'],active:'boxviolin-1',
  layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'boxviolin-1',kind:'boxviolin',title:'BoxViolin',request:data.request,policy:'manual',graph}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:saved}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const payload=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(payload.configuration.results,saved);
 const replay=await restored('statisticalComputation',data.request);
 assert.deepEqual(replay.result,data.result);
});
