const assert=require('node:assert/strict');
const {test}=require('node:test');

test('Box Plot + Histogram bins the same observations used for the boxes and restores its settings',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {BOX_HISTOGRAM}=await import('../pyplot/core/box-histogram.mjs');
 const {boxHistogramFigure,boxHistogramLayout,boxHistogramSeries}=await import('../pyplot/core/box-histogram-render.mjs');
 const {createPlotlyThemeTemplate}=await import('../pyplot/core/plotly-theme-adapter.mjs');
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {BOX_HISTOGRAM_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const worker=createWorkerService();
 const {id,version,schemaVersion,columns}=worker('register',{input:{name:'Shift measurements',source:{kind:'sample'},
  columns:[{name:'X',type:'number'},{name:'Y',type:'number'},{name:'Shift',type:'text'}],
  rows:[[-3,1,'Day'],[-2,2,'Day'],[-1,3,'Day'],[0,4,'Day'],[1,5,'Day'],[2,6,'Night'],[3,null,'Night'],[4,8,'Night'],[5,9,'Night'],[6,10,'Night'],[null,11,'Night']]}});
 const source={datasetId:id,version,datasetSchemaVersion:schemaVersion,columnId:columns[0].id};
 const histogram={bins:4,scale:'percent',fit:'normal'};
 const grouped={layout:'category',categoryColumnId:columns[2].id,points:'inside',
  histogram:{...histogram,boxShare:30,panelTitle:'Frequency by shift'}};
 const compute=options=>worker('statisticalComputation',{schemaVersion:1,method:BOX_HISTOGRAM,methodVersion:1,source,options});
 const data=await compute(grouped);
 assert.equal(data.request.options.orientation,'horizontal');
 assert.deepEqual(data.result.groups.map(group=>group.included),[5,5]);
 assert.equal(data.result.histogram.bins.reduce((sum,bin)=>sum+bin.count,0),10);
 assert.deepEqual(data.result.boxes.map(box=>box.n),[5,5]);
 assert.ok(data.result.groups.every(group=>group.distributionFit?.method==='normal'));
 const visible=boxHistogramSeries(data);
 assert.ok(visible.every(group=>group.points.reduce((sum,bin)=>sum+bin.count,0)===100));
 const wide=await compute({columnIds:columns.slice(0,2).map(column=>column.id),groupingColumnIds:[columns[2].id]});
 assert.equal(wide.result.boxes.length,4);
 assert.deepEqual(wide.result.groups.map(group=>group.included),[10,10]);
 await assert.rejects(()=>compute({...grouped,histogram:{...histogram,bins:81}}),{code:'INVALID_STATISTICAL_REQUEST'});
 const first=data.result.groups[0];
 const graph={...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),boxStyle:{panelTitle:'Box summaries'},
  guides:[{kind:'band',axis:'x',label:'Target',color:'#43794c',from:-1,to:1,opacity:.3}],
  boxViolin:{range:[-5,8],colors:[{key:first.boxKey,color:'#225588'}]},histogramAppearance:{fitWidth:3}}};
 const template=createPlotlyThemeTemplate(graph.presetId,{});
 const figure=boxHistogramFigure(data,template,String,graph,{});
 const base={xaxis:{},yaxis:{},shapes:[{type:'line',xref:'x',yref:'y domain',x0:1,x1:1}],annotations:[],margin:{t:16,b:62}};
 const layout=boxHistogramLayout(figure,base,graph,String);
 assert.equal(layout.xaxis2.matches,'x');
 assert.deepEqual(layout.xaxis2.range,[-5,8]);
 assert.ok(layout.yaxis.domain[0]>layout.yaxis2.domain[1]);
 assert.equal(layout.shapes.length,2);
 assert.ok(figure.traces.some(trace=>trace.name==='Day'&&trace.fill==='toself'&&trace.line.color==='#225588'));
 assert.ok(figure.traces.some(trace=>trace.name==='Day'&&trace.type==='bar'&&trace.marker.color==='#225588'));
 assert.ok(figure.traces.some(trace=>trace.xaxis==='x2'&&trace.line?.width===3));
 const manualGraph={...graph,formatting:{...graph.formatting,axisBounds:{value:[-9,9],y:[0,10]}}};
 const manualFigure=boxHistogramFigure(data,template,String,manualGraph,{});
 const manualLayout=boxHistogramLayout(manualFigure,base,manualGraph,String);
 assert.deepEqual(manualLayout.xaxis.range,[-9,9]);
 assert.deepEqual(manualLayout.xaxis2.range,[-9,9]);
 const fitted=manualFigure.traces.filter(trace=>trace.type==='scatter'&&trace.xaxis==='x2');
 assert.ok(fitted.every(trace=>Math.abs(trace.x[0]+9)<1e-12&&Math.abs(trace.x.at(-1)-9)<1e-12));
 assert.equal(manualLayout.yaxis2.range[0],0);
 assert.ok(manualLayout.yaxis2.range[1]>Math.max(...fitted.flatMap(trace=>trace.y)));
 assert.deepEqual(fitted.map(trace=>Math.max(...trace.y)),
  figure.traces.filter(trace=>trace.type==='scatter'&&trace.xaxis==='x2').map(trace=>Math.max(...trace.y)));
 const barsOnly={...manualGraph,formatting:{...manualGraph.formatting,histogramAppearance:{layers:'bars'}}};
 const barsLayout=boxHistogramLayout(boxHistogramFigure(data,template,String,barsOnly,{}),base,barsOnly,String);
 assert.deepEqual(barsLayout.yaxis2.range,[0,10]);

 const vertical=await compute({...grouped,orientation:'vertical'});
 const verticalFigure=boxHistogramFigure(vertical,template,String,graph,{});
 assert.ok(verticalFigure.traces.some(trace=>trace.type==='bar'&&trace.orientation==='h'));
 assert.equal(boxHistogramLayout(verticalFigure,base,graph,String).yaxis2.matches,'y');
 const result={id:'box-histogram-1',kind:BOX_HISTOGRAM,title:'Box Plot + Histogram',request:data.request,policy:'manual',graph,
  histogramView:{mode:'grid',columns:2,sharedAxis:true,selected:first.key,styles:[]}};
 const configuration={results:{schemaVersion:BOX_HISTOGRAM_WORKSPACE_VERSION,documents:[result],open:[result.id],active:result.id,
  layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false}}};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration});
 const restored=createWorkerService({portableImportsEnabled:true});
 const payload=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(payload.configuration.results,configuration.results);
 assert.deepEqual((await restored('statisticalComputation',data.request)).result,data.result);
});
