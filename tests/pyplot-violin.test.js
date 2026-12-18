const assert=require('node:assert/strict');
const {test}=require('node:test');

test('Violin Plot validates split groups, preserves quartiles under smoothing, and round trips a styled chart',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {violinPlotFigure}=await import('../pyplot/core/violin-render.mjs');
 const {createPlotlyThemeTemplate}=await import('../pyplot/core/plotly-theme-adapter.mjs');
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const worker=createWorkerService();
 const {id,version,schemaVersion,columns}=worker('register',{input:{name:'Violin sample',source:{kind:'sample'},
  columns:[{name:'Before',type:'number'},{name:'After',type:'number'},{name:'Group',type:'text'},{name:'Shift',type:'text'}],
  rows:[[1,10,'A','AM'],[2,11,'A','AM'],[3,12,'A','PM'],[9,13,'A','PM'],[5,14,'B','AM'],[5,15,'B','PM'],[null,16,'B','PM']]}});
 const [columnId,after,categoryColumnId,subgroupColumnId]=columns.map(column=>column.id);
 const source={datasetId:id,version,datasetSchemaVersion:schemaVersion,columnId};
 const compute=options=>worker('statisticalComputation',{schemaVersion:1,method:'violin',methodVersion:1,source,options});
 const wide={columnIds:[columnId,after],arrangement:'split',points:'inside'};
 const narrow=await compute({...wide,smoothing:.5});
 const smooth=await compute({...wide,smoothing:2,showQuartiles:false});
 assert.deepEqual(narrow.result.boxes.map(({box})=>box),smooth.result.boxes.map(({box})=>box));
 assert.notDeepEqual(narrow.result.boxes[0].curve,smooth.result.boxes[0].curve);
 assert.equal(smooth.result.boxes[0].curve.length,81);
 assert.ok(smooth.result.boxes.every(group=>group.curve.every(point=>point.every(Number.isFinite))));
 const template=createPlotlyThemeTemplate('arctic-report',{});
 const split=violinPlotFigure(smooth,template,String);
 const [left,right]=split.traces.filter(trace=>trace.fill==='toself');
 assert.ok(left.x.every(x=>x<=0)&&right.x.every(x=>x>=0));
 assert.ok(!split.traces.some(trace=>trace.hovertemplate?.startsWith('Median:')));
 await assert.rejects(()=>compute({columnIds:[columnId],arrangement:'split'}),{code:'INVALID_STATISTICAL_REQUEST'});
 await assert.rejects(()=>compute({...wide,smoothing:0}),{code:'INVALID_STATISTICAL_REQUEST'});

 const grouped={layout:'category',categoryColumnId,subgroupColumnId};
 const {result:{levels,subgroups}}=await compute({...grouped,listGroups:true});
 const options={...grouped,groupKeys:levels.map(item=>item.key),subgroupKeys:subgroups.map(item=>item.key),orientation:'horizontal'};
 const side=await compute(options);
 assert.equal(side.result.boxes.length,4);
 assert.equal(side.result.boxes.find(item=>item.primary.label==='B').curve,null);
 const paint={fillColor:'#334455',fillOpacity:.4,outlineDash:'dot',medianSymbol:'square'};
 const styled=violinPlotFigure(side,template,String,paint);
 assert.ok(styled.traces.some(trace=>trace.fillcolor==='rgba(51,68,85,0.4)'&&trace.line.dash==='dot'));
 assert.ok(styled.traces.some(trace=>trace.marker?.symbol==='square'));
 assert.deepEqual(styled.axes.y.ticktext,['A','B']);

 const file={schemaVersion:24,open:['violin-1'],active:'violin-1',
  layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'violin-1',kind:'violin',title:'Violin Plot',request:side.request,policy:'manual',
   graph:{...defaultGraphOptions(),presetId:'arctic-report',formatting:{...defaultPlotFormatting(true),violinStyle:paint}}}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:file}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const payload=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(payload.configuration.results,file);
 const replay=await restored('statisticalComputation',side.request);
 assert.deepEqual(replay.result,side.result);
});
