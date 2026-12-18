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
 const wideGrouped=await compute({columnIds:[columnId,other],subgroupColumnId,points:'hidden',connectMeans:true});
 assert.deepEqual(wideGrouped.result.boxes.map(({primary,secondary,n,box})=>[primary.label,secondary.label,n,box.mean]),
  [['Measurement','red',4,4.75],['Measurement','blue',2,7.5],['Other','red',5,11],['Other','blue',2,11]]);
 const category={layout:'category',categoryColumnId,subgroupColumnId};
 const {result:{levels}}=await compute({...category,listGroups:true});
 assert.deepEqual(levels.map(({label})=>label),['A','B','C','D']);
 const options={...category,groupKeys:levels.slice(0,3).map(level=>level.key),connectMeans:true,
  points:'outside',hoverColumns:[other]};
 const result=await compute(options);
 assert.deepEqual(result.result.boxes.map(({primary,secondary,box})=>[primary.label,secondary.label,box.mean]),
  [['A','red',2],['A','blue',7],['B','red',5],['C','blue',8],['C','red',10]]);
 assert.deepEqual(result.result.boxes[0].marks[1],{row:2,value:3,fields:[['Other','7']]});
 const template=createPlotlyThemeTemplate('ocean-analytics',{});
 const figure=data=>boxPlotFigure(data,template,String);
 const outside=figure(result),inside=figure(await compute({...options,points:'inside',orientation:'horizontal'}));
 assert.equal(outside.axes.x.zeroline,false);
 assert.equal(inside.axes.y.zeroline,false);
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
 const wideRequest={...file.documents[0],request:wideGrouped.request};
 await assert.rejects(worker('workspacePersistence',{action:'capture',confirmed:true,
  configuration:{results:{...file,documents:[wideRequest]}}}),{code:'INVALID_RESULT_CONFIGURATION'});
 const wideExport=await worker('workspacePersistence',{action:'capture',confirmed:true,
  configuration:{results:{...file,schemaVersion:21,documents:[wideRequest]}}});
 const wideTarget=createWorkerService({portableImportsEnabled:true});
 const restoredWide=await wideTarget('workspacePersistence',{action:'importPortable',confirmed:true,blob:wideExport.blob});
 assert.deepEqual(await wideTarget('statisticalComputation',restoredWide.configuration.results.documents[0].request),wideGrouped);
});

test('Box Plot enforces ten categories and four selected subgroups and restores the selected levels',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {EXPANDED_BOX_PLOT_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const worker=createWorkerService();
 const measures=Array.from({length:11},(_,i)=>({name:'Measurement '+(i+1),type:'number'}));
 const dataset=worker('register',{input:{name:'Group limits',source:{kind:'sample'},
  columns:[...measures,{name:'Category',type:'text'},{name:'Subgroup',type:'text'}],
  rows:Array.from({length:55},(_,i)=>[...measures.map((_,j)=>i+j),'Category '+(Math.floor(i/5)+1),'Subgroup '+(i%5+1)])}});
 const columnIds=dataset.columns.slice(0,11).map(column=>column.id);
 const categoryColumnId=dataset.columns[11].id,subgroupColumnId=dataset.columns[12].id;
 const compute=options=>worker('statisticalComputation',{schemaVersion:1,method:'boxplot',methodVersion:1,
  source:{datasetId:dataset.id,version:1,datasetSchemaVersion:dataset.schemaVersion,columnId:columnIds[0]},options});
 assert.equal((await compute({columnIds:columnIds.slice(0,10)})).result.boxes.length,10);
 await assert.rejects(compute({columnIds}),{code:'INVALID_STATISTICAL_REQUEST'});
 const grouped={layout:'category',categoryColumnId};
 const {result:{levels}}=await compute({...grouped,listGroups:true});
 assert.equal(levels.length,11);
 await assert.rejects(compute(grouped),/Select up to 10 category values/);
 await assert.rejects(compute({...grouped,groupKeys:levels.map(item=>item.key)}),{code:'INVALID_STATISTICAL_REQUEST'});
 const options={...grouped,subgroupColumnId,groupKeys:levels.slice(0,10).map(item=>item.key)};
 const {result:{subgroups}}=await compute({...options,listGroups:true});
 assert.equal(subgroups.length,5);
 const wideOptions={columnIds:columnIds.slice(0,10),subgroupColumnId};
 const wideLevels=await compute({...wideOptions,listGroups:true});
 assert.deepEqual(wideLevels.result.subgroups,subgroups);
 await assert.rejects(compute(wideOptions),/Select up to 4 subgroup values/);
 await assert.rejects(compute({...wideOptions,subgroupColumnId:columnIds[1]}),{code:'INVALID_STATISTICAL_REQUEST'});
 const wideGrouped=await compute({...wideOptions,subgroupKeys:subgroups.slice(1).map(item=>item.key)});
 assert.equal(wideGrouped.result.boxes.length,40);
 assert.equal(wideGrouped.observations.excluded.unselectedSubgroup,110);
 await assert.rejects(compute(options),/Select up to 4 subgroup values/);
 await assert.rejects(compute({...options,subgroupKeys:subgroups.map(item=>item.key)}),{code:'INVALID_STATISTICAL_REQUEST'});
 const data=await compute({...options,subgroupKeys:subgroups.slice(1).map(item=>item.key),connectMeans:true});
 assert.equal(data.result.boxes.length,40);
 assert.equal(new Set(data.result.boxes.map(item=>item.primary.key)).size,10);
 assert.deepEqual([...new Set(data.result.boxes.map(item=>item.secondary.label))],['Subgroup 2','Subgroup 3','Subgroup 4','Subgroup 5']);
 assert.equal(data.observations.excluded.unselectedGroup,5);
 assert.equal(data.observations.excluded.unselectedSubgroup,10);
 const file={schemaVersion:EXPANDED_BOX_PLOT_WORKSPACE_VERSION,open:['box-1'],active:'box-1',
  layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'box-1',kind:'boxplot',title:'Box Plot',request:data.request,policy:'manual',graph:defaultGraphOptions()}]};
 const capture=results=>worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 await assert.rejects(capture({...file,schemaVersion:20}),{code:'INVALID_RESULT_CONFIGURATION'});
 const {blob}=await capture(file);
 const restored=createWorkerService({portableImportsEnabled:true});
 const payload=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(payload.configuration.results,file);
 const replay=await restored('statisticalComputation',payload.configuration.results.documents[0].request);
 assert.deepEqual(replay,data);
});

test('separate measurement columns split by ordered combinations from up to four grouping columns',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Nested groups',source:{kind:'sample'},
  columns:[{name:'Line 1',type:'number'},{name:'Line 2',type:'number'},
   ...['Plant','Shift','Operator','Batch','Extra'].map(name=>({name,type:'text'}))],
  rows:[[1,10,'West','Day','O1','B1','E'],[3,30,'West','Day','O1','B1','E'],
   [7,null,'West','Day','O1','B2','E'],[9,90,'East','Day','O1','B1','E'],[20,200,'West','Day',null,'B1','E']]}});
 const [first,second,...groups]=dataset.columns.map(column=>column.id);
 const request={schemaVersion:1,method:'boxplot',methodVersion:1,
  source:{datasetId:dataset.id,version:1,datasetSchemaVersion:dataset.schemaVersion,columnId:first}};
 const compute=groupingColumnIds=>worker('statisticalComputation',{...request,
  options:{columnIds:[first,second],groupingColumnIds,groupedAxis:true,connectMeans:true,points:'hidden'}});
 const selected=groups.slice(0,4);
 const result=await compute(selected);
 const mean=(primary,label)=>result.result.boxes.find(box=>box.primary.label===primary&&box.secondary.label===label)?.box.mean;
 assert.equal(result.result.boxes.length,5);
 assert.equal(mean('Line 1','West › Day › O1 › B1'),2);
 assert.equal(mean('Line 2','West › Day › O1 › B1'),20);
 assert.equal(mean('Line 1','West › Day › O1 › B2'),7);
 assert.equal(mean('Line 2','West › Day › O1 › B2'),undefined);
 assert.equal(result.observations.excluded.missingGroup,2);
 const reordered=await compute([groups[3],...groups.slice(0,3)]);
 assert.ok(reordered.result.boxes.some(box=>box.secondary.label==='B2 › West › Day › O1'));
 for(const invalid of [groups,[first],[groups[0],groups[0]]])
  await assert.rejects(compute(invalid),{code:'INVALID_STATISTICAL_REQUEST'});
 const saved={schemaVersion:21,open:['box-1'],active:'box-1',
  layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'box-1',kind:'boxplot',title:'Box Plot',request:result.request,policy:'manual',graph:defaultGraphOptions()}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:saved}});
 const target=createWorkerService({portableImportsEnabled:true});
 const restored=await target('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(restored.configuration.results.documents[0].request.options.groupingColumnIds,selected);
 assert.deepEqual(await target('statisticalComputation',restored.configuration.results.documents[0].request),result);
});

test('Mean ± 3 SD uses sample deviation, restores the mode, and leaves singletons as means',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {boxPlotFigure,boxPlotCsv}=await import('../pyplot/core/boxplot-render.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {createPlotlyThemeTemplate}=await import('../pyplot/core/plotly-theme-adapter.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Spread',source:{kind:'sample'},columns:[
  {name:'Three readings',type:'number'},{name:'One reading',type:'number'}],rows:[[1,9],[2,null],[3,null]]}});
 const columnIds=dataset.columns.map(column=>column.id);
 const request={schemaVersion:1,method:'boxplot',methodVersion:1,
  source:{datasetId:dataset.id,version:1,datasetSchemaVersion:dataset.schemaVersion,columnId:columnIds[0]},
  options:{columnIds,summaryMode:'mean-sd'}};
 const data=await worker('statisticalComputation',request);
 assert.deepEqual(data.result.boxes.map(({box})=>box),[
  {mean:2,sampleStdDev:1,bounds:[-1,5],outside:0},{mean:9,sampleStdDev:null,bounds:null,outside:null}]);
 const figure=boxPlotFigure(data,createPlotlyThemeTemplate('ocean-analytics',{}),String);
 assert.deepEqual(figure.traces.filter(trace=>trace.fill==='toself').map(trace=>trace.y),[[-1,-1,5,5,-1]]);
 assert.ok(figure.traces.some(trace=>trace.mode==='markers'&&trace.y.includes(9)));
 assert.match(boxPlotCsv(data)[0],/sample_sd,mean_minus_3_sd,mean_plus_3_sd/);
 const saved={schemaVersion:21,open:['box-1'],active:'box-1',
  layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'box-1',kind:'boxplot',title:'Box Plot',request:data.request,policy:'manual',graph:defaultGraphOptions()}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:saved}});
 const target=createWorkerService({portableImportsEnabled:true});
 const restored=await target('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(await target('statisticalComputation',restored.configuration.results.documents[0].request),data);
});
