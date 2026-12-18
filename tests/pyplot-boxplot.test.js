const assert = require('node:assert/strict');
const {test} = require('node:test');

test('Box Plot preserves data layout, position options and subgroup mean series through archive restore',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {boxPlotFigure,boxPlotCsv}=await import('../pyplot/core/boxplot-render.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {createPlotlyThemeTemplate}=await import('../pyplot/core/plotly-theme-adapter.mjs');
 const worker=createWorkerService();
 const input={name:'Measurements',source:{kind:'sample'},columns:[
  {name:'Measurement',type:'number',unit:'mm'},{name:'Other',type:'number',unit:'mm'},
  {name:'Group',type:'text'},{name:'Subgroup',type:'text'}],
  rows:[[1,5,'A','red'],[3,7,'A','red'],[7,9,'A','blue'],[5,11,'B','red'],[8,13,'C','blue'],[10,15,'C','red'],[null,17,'D','red']]};
 const dataset=worker('register',{input});
 const [columnId,other,categoryColumnId,subgroupColumnId]=dataset.columns.map(column=>column.id);
 const source={datasetId:dataset.id,version:1,datasetSchemaVersion:dataset.schemaVersion,columnId};
 const base={schemaVersion:1,method:'boxplot',methodVersion:1,source};
 const compute=options=>worker('statisticalComputation',{...base,options});
 const wide=await compute({columnIds:[columnId,other],points:'hidden'});
 assert.deepEqual(wide.result.boxes.map(({n,box,marks})=>[n,box.median,marks.length]),[[6,6,0],[7,11,0]]);
 const category={layout:'category',categoryColumnId,subgroupColumnId};
 const {result:{levels}}=await compute({...category,listGroups:true});
 assert.deepEqual(levels.map(({label})=>label),['A','B','C','D']);
 await assert.rejects(compute(category),{code:'INVALID_STATISTICAL_REQUEST'});
 await assert.rejects(compute({...category,groupKeys:levels.map(level=>level.key)}),{code:'INVALID_STATISTICAL_REQUEST'});
 const options={...category,groupKeys:levels.slice(0,3).map(level=>level.key),connectMeans:true,
  points:'outside',hoverColumns:[other]};
 const result=await compute(options);
 assert.deepEqual(result.result.boxes.map(({primary,secondary,box})=>[primary.label,secondary.label,box.mean]),
  [['A','red',2],['A','blue',7],['B','red',5],['C','blue',8],['C','red',10]]);
 assert.deepEqual(result.result.boxes[0].marks[1],{row:2,value:3,fields:[['Other','7']]});
 const template=createPlotlyThemeTemplate('ocean-analytics',{});
 const figure=data=>boxPlotFigure(data,template,String);
 const outside=figure(result),inside=figure(await compute({...options,points:'inside',orientation:'horizontal'}));
 const lines=outside.traces.filter(trace=>trace.mode==='lines'&&trace.name.startsWith('Mean'));
 assert.deepEqual(lines.map(trace=>trace.y),[[2,5,10],[7,null,8]]);
 assert.ok(lines.every(trace=>trace.connectgaps===false));
 const observation=traces=>traces.find(trace=>trace.hovertext);
 assert.equal(outside.traces.find(trace=>trace.fill)?.x.length,5);
 assert.ok(observation(outside.traces).x[0]>outside.traces.find(trace=>trace.fill).x[1]);
 assert.deepEqual(observation(inside.traces).x,[1,3]);
 assert.notDeepEqual(observation(inside.traces).y,observation(outside.traces).x);
 assert.ok(boxPlotCsv(result)[1].startsWith('"A","red",2,2,'));
 const file={schemaVersion:20,open:['box-1'],active:'box-1',
  layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'box-1',kind:'boxplot',title:'Box Plot',request:result.request,policy:'manual',graph:defaultGraphOptions(),showDataSummary:true}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:file}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const payload=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(payload.configuration.results,file);
 const replay=await restored('statisticalComputation',payload.configuration.results.documents[0].request);
 assert.deepEqual(replay.result,result.result);
 assert.deepEqual(figure(replay),outside);
});
