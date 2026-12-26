const assert = require('node:assert/strict');
const {test} = require('node:test');
const {JSDOM} = require('jsdom');

const graph={title:'Measurements',horizontalLabel:'Interval',verticalLabel:'Count',grid:true,legend:false,
 presetId:'ocean-analytics',overrides:{plotColor:'#f0f1f2',fontSize:18}};
const layout={navigator:23,results:58,navigatorCollapsed:true,worksheetCollapsed:false};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('an archive round trip preserves pinned result tabs, themes, and layout without cached output',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {deserializeWorkspace}=await import('../pyplot/core/workspace-portable.mjs');
 const source=createWorkerService();
 const dataset=source('register',{input:{name:'Measurement',source:{kind:'sample'},columns:[{name:'Diameter',type:'number'}],rows:[[1],[2],[3]]}});
 const request={datasetId:dataset.id,version:1,kind:'column',columnIds:[dataset.columns[0].id],bins:2};
 const expected=await source('statisticalProfile',request);
 const results={schemaVersion:1,documents:[{id:'result-1',title:'Diameter',kind:'profile',request,policy:'manual',graph}],
  open:['result-1'],active:'result-1',layout};
 const ws=(worker,action,args)=>worker('workspacePersistence',{action,confirmed:true,...args});
 const captured=await ws(source,'capture',{configuration:{results}});
 const decoded=await deserializeWorkspace(captured.blob);
 assert.deepEqual(decoded.dependencies,[{datasetId:dataset.id,version:1}]);
 assert.deepEqual(decoded.configuration.results,results);
 const restored=createWorkerService({portableImportsEnabled:true});
 const result=await ws(restored,'importPortable',{blob:captured.blob});
 const replayed=await restored('statisticalProfile',result.configuration.results.documents[0].request);
 assert.deepEqual(replayed.columns,expected.columns);
 assert.deepEqual(result.configuration.results,results);
 await assert.rejects(ws(source,'capture',{configuration:{results:{...results,open:['missing']}}}),{code:'INVALID_RESULT_CONFIGURATION'});
 const invalid=[{...results.documents[0],request:{...request,columnIds:['foreign']}}];
 await assert.rejects(ws(source,'capture',{configuration:{results:{...results,documents:invalid}}}),{code:'INVALID_PROFILE_REQUEST'});
});

test('version 2 saves a reference histogram beside a version 1 profile and checks every source pin',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {deserializeWorkspace,serializeWorkspace}=await import('../pyplot/core/workspace-portable.mjs');
 const source=createWorkerService();
 const historic=source('register',{input:{name:'Measurement',source:{kind:'sample'},columns:[{name:'Diameter',type:'number',unit:'mm'}],rows:[[1],[2],[3],[null]]}});
 source('revise',{id:historic.id,version:1,patch:{name:'New revision'}});
 const request={schemaVersion:1,method:'histogram',methodVersion:1,source:{datasetId:historic.id,version:1,
  datasetSchemaVersion:historic.schemaVersion,columnId:historic.columns[0].id},options:{bins:2}};
 const snapshot=await source('statisticalComputation',request);
 const histogram={id:'hist-1',title:'Diameter histogram',kind:'reference-histogram',request:snapshot.request,
  policy:'manual',graph,snapshot};
 const legacy={id:'profile-1',title:'Dataset overview',kind:'profile',request:{datasetId:historic.id,version:2,
  kind:'overview',columnIds:[]},policy:'manual',graph};
 const results={schemaVersion:2,documents:[legacy,histogram],open:[legacy.id,histogram.id],active:histogram.id,layout};
 const ws=(worker,action,args)=>worker('workspacePersistence',{action,confirmed:true,...args});
 const saved=await ws(source,'capture',{mode:'selected',datasetIds:[historic.id],configuration:{results}});
 const decoded=await deserializeWorkspace(saved.blob);
 assert.deepEqual(decoded.dependencies,[{datasetId:historic.id,version:2},{datasetId:historic.id,version:1}]);
 assert.deepEqual(decoded.configuration.results,results);
 const target=createWorkerService({portableImportsEnabled:true});
 const replay=await ws(target,'importPortable',{blob:saved.blob});
 assert.deepEqual(replay.configuration.results,results);
 assert.equal(snapshot.observations.excluded.missing,1);
 assert.deepEqual(snapshot.result.histogram.bins,[{lower:1,upper:2,count:1},{lower:2,upper:3,count:2}]);
 assert.equal(snapshot.provenance.unit,'mm');
 assert.equal(snapshot.request.options.bins,2);
 assert.deepEqual(await target('statisticalComputation',snapshot.request),snapshot);
 assert.equal((await target('statisticalProfile',legacy.request)).version,2);

 for(const corrupt of [
  changed=>{changed.schemaVersion=1;},
  changed=>{changed.schemaVersion=22;},
  changed=>{changed.documents[1].snapshot.schemaVersion=2;},
  changed=>{const document=changed.documents[1];document.request={...document.request,source:{...document.request.source,version:2}};},
  changed=>{changed.documents[1].snapshot.observations.included=2;},
  changed=>{changed.documents[1].snapshot.result.histogram.bins[1].lower=1;},
 ]){
  const changed=structuredClone(results);corrupt(changed);
  await assert.rejects(ws(source,'capture',{configuration:{results:changed}}),{code:'INVALID_RESULT_CONFIGURATION'});
 }
 const damaged=structuredClone(decoded.configuration);
 damaged.results.documents[1].snapshot.result.histogram.bins[1].count=0;
 const {blob}=await serializeWorkspace({mode:decoded.mode,datasetGraph:decoded.datasetGraph,
  configuration:damaged,dependencies:decoded.dependencies});
 await assert.rejects(ws(target,'importPortable',{blob}),{code:'INVALID_RESULT_CONFIGURATION'});
 assert.equal(target('list').datasets[0].version,2);
});

test('version 3 round trips formatted results and validates chart-only fields without altering the analysis',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const source=createWorkerService();
 const dataset=source('register',{input:{name:'Measurement',source:{kind:'sample'},columns:[{name:'Diameter',type:'number'}],rows:[[1],[2],[3]]}});
 const request={datasetId:dataset.id,version:1,kind:'column',columnIds:[dataset.columns[0].id],bins:2};
 const before=await source('statisticalProfile',request);
 const formatting={...defaultPlotFormatting(true),verticalGrid:false,horizontalTickAngle:45,referenceLine:{value:2,label:'Review threshold'}};
 const document={id:'result-1',title:'Diameter',kind:'profile',request,policy:'manual',graph:{...graph,formatting}};
 const results={schemaVersion:3,documents:[document],open:[document.id],active:document.id,layout};
 const ws=(worker,action,args)=>worker('workspacePersistence',{action,confirmed:true,...args});
 const saved=await ws(source,'capture',{configuration:{results}});
 const target=createWorkerService({portableImportsEnabled:true});
 const restored=await ws(target,'importPortable',{blob:saved.blob});
 assert.deepEqual(restored.configuration.results,results);
 assert.deepEqual((await target('statisticalProfile',request)).columns,before.columns);
 await assert.rejects(ws(source,'capture',{configuration:{results:{...results,schemaVersion:2}}}),{code:'INVALID_RESULT_CONFIGURATION'});
 for(const bad of [{horizontalTickAngle:13},{referenceLine:{value:-1,label:'Limit'}},{referenceLine:{value:1,label:'<b>Limit</b>'}},{schemaVersion:2}]){
  const invalid={...document,graph:{...graph,formatting:{...formatting,...bad}}};
  await assert.rejects(ws(source,'capture',{configuration:{results:{...results,documents:[invalid]}}}),{code:'INVALID_RESULT_CONFIGURATION'});
 }
});

test('chart sizing, axis bounds and adaptive formatting survive restore without changing the worksheet',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {CHART_SIZE_WORKSPACE_VERSION,INSPECTOR_PREFERENCE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {resizeChartBox}=await import('../pyplot/core/chart-sizing.mjs');
 const {plotlyBounds}=await import('../pyplot/core/chart-axis-bounds.mjs');
 const chartSize={width:800,height:450,locked:true};
 assert.deepEqual(resizeChartBox(chartSize,1100,675,'height'),{width:1200,height:675,locked:true});
 assert.deepEqual(resizeChartBox(chartSize,4000,675),{width:2400,height:1350,locked:true});
 assert.deepEqual(plotlyBounds([null,15]),{range:[null,15],autorange:'min'});
 assert.deepEqual(plotlyBounds([15,null],[0,10]),{range:[15,null],autorange:'max'});
 const source=createWorkerService();
 const dataset=source('register',{input:{name:'Measurement',source:{kind:'sample'},columns:[{name:'Value',type:'number'}],rows:[[1],[2],[3]]}});
 const request={datasetId:dataset.id,version:1,kind:'column',columnIds:[dataset.columns[0].id],bins:2};
 const adaptive={yStep:.5,decimals:1,labels:'wrap',legend:'show',legendPosition:'top',legendOrder:'alphabetical',
  grouping:'grouped',yUnit:'µm',panelColumns:3,panelGap:8,pointOpacity:.6,exportWidth:640,exportScale:2};
 const formatting={...defaultPlotFormatting(true),chartSize,axisBounds:{y:[0,null]},adaptive};
 const before=await source('statisticalProfile',request);
 const document={id:'result-1',title:'Sample',kind:'profile',request,policy:'manual',graph:{...graph,formatting}};
 const results={schemaVersion:CHART_SIZE_WORKSPACE_VERSION,documents:[document],open:[document.id],active:document.id,layout};
 const capture=override=>source('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:override}});
 const saved=await capture(results);
 const target=createWorkerService({portableImportsEnabled:true});
 const restored=await target('workspacePersistence',{action:'importPortable',confirmed:true,blob:saved.blob});
 assert.deepEqual(restored.configuration.results,results);
 const preferences={...results,schemaVersion:INSPECTOR_PREFERENCE_VERSION,layout:{...layout,openInspector:true}};
 const savedPreferences=await capture(preferences);
 const withInspector=await createWorkerService({portableImportsEnabled:true})('workspacePersistence',{
  action:'importPortable',confirmed:true,blob:savedPreferences.blob,
 });
 assert.deepEqual(withInspector.configuration.results,preferences);
 await assert.rejects(capture({...preferences,schemaVersion:CHART_SIZE_WORKSPACE_VERSION}),{code:'INVALID_RESULT_CONFIGURATION'});
 assert.deepEqual((await target('statisticalProfile',request)).columns,before.columns);
 await assert.rejects(capture({...results,schemaVersion:31}),{code:'INVALID_RESULT_CONFIGURATION'});
 for(const invalid of [{axisBounds:{y:[4,3]}},{axisBounds:{probability:[0,101]}},{chartSize:{...chartSize,width:9000}},
  {adaptive:{xStep:-1}},{adaptive:{labels:'unknown'}},{adaptive:{decimals:9}}]){
  const broken={...document,graph:{...graph,formatting:{...formatting,...invalid}}};
  await assert.rejects(capture({...results,documents:[broken]}),{code:'INVALID_RESULT_CONFIGURATION'});
 }
});

test('automatic chart ticks and labels adapt to space and manual legend controls take precedence',async()=>{
 const {categoryTickAngle,categoryTickLabels,categoryTickRoom,numericTicks,legendPosition,showChartLegend,orderPlotlyLegend}=
  await import('../pyplot/core/adaptive-chart-format.mjs');
 assert.ok(numericTicks(0,100,260).length<numericTicks(0,100,900).length);
 assert.deepEqual(numericTicks(-5,5,300,2),[-4,-2,0,2,4]);
 assert.deepEqual(categoryTickLabels(['Long category','Second category'],600),['Long category','Second category']);
 assert.notDeepEqual(categoryTickLabels(['Long category','Second category'],55),['Long category','Second category']);
 const products=['ActiveWear','Dresses','Sneakers','Accessories'];
 assert.deepEqual([105,74,42].map(pitch=>categoryTickAngle(products,pitch,12)),[0,45,90]);
 assert.deepEqual(categoryTickLabels(products,168,{angle:90}),products);
 assert.ok(categoryTickRoom(products,90)>categoryTickRoom(products,0));
 assert.equal(showChartLegend({},1),false);
 assert.equal(showChartLegend({},2),true);
 assert.equal(legendPosition({},400,2),'bottom');
 assert.equal(legendPosition({},900,2),'right');
 const graph={formatting:{adaptive:{legend:'hide',legendPosition:'top',legendOrder:'alphabetical'}}};
 assert.equal(showChartLegend(graph,2),false);
 assert.equal(legendPosition(graph,900,2),'top');
 assert.deepEqual(orderPlotlyLegend([{name:'Zebra'},{name:'Ant'}],graph).map(trace=>trace.legendrank),[1,0]);
});

test('chart formatting bounds panel density and image dimensions, and keeps raw values on a log axis',async()=>{
 const {applyScatterScale,panelColumns,pointDisplay,tickText}=await import('../pyplot/core/adaptive-chart-format.mjs');
 const {imageDimensions}=await import('../pyplot/core/chart-image-export.mjs');
 const {scatterSampleIndex}=await import('../pyplot/core/scatter-design.mjs');
 assert.equal(panelColumns(510,5,{panelColumns:4,panelMinWidth:250,panelGap:12}),1);
 assert.equal(panelColumns(530,5,{panelColumns:4,panelMinWidth:250,panelGap:12}),2);
 assert.equal(pointDisplay({},10_000,30_000,30_000).factor,.7);
 assert.equal(pointDisplay({density:'light'},10_000,30_000,30_000).limit,2500);
 assert.equal(scatterSampleIndex(0,1,30_000),0);
 assert.equal(tickText(1000.5,{decimals:2,grouping:'grouped'},String),'1,000.50');
 const raw=[1,10,100],axis={range:[1,100]};
 assert.ok(applyScatterScale(axis,raw,'log'));
 assert.deepEqual(axis.range,[0,2]);
 assert.deepEqual(raw,[1,10,100]);
 assert.equal(applyScatterScale({},[-1,1],'log'),false);
 assert.deepEqual(imageDimensions(800,400,{exportWidth:600,exportScale:2},true),{width:1200,height:600});
 assert.throws(()=>imageDimensions(800,400,{exportWidth:4800,exportHeight:4800,exportScale:3},true),/smaller/);
});

test('version 4 restores a scatterplot from its pinned revision and supports bounded display without changing CSV pairs',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {deserializeWorkspace}=await import('../pyplot/core/workspace-portable.mjs');
 const {computeScatter,scatterRequest,sampleScatter}=await import('../pyplot/core/scatterplot.mjs');
 const {scatterCsv}=await import('../pyplot/core/scatterplot-export.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Pair data',source:{kind:'sample'},
  columns:[{name:'X',type:'number'},{name:'Y',type:'number'}],rows:[[-0,2],[null,3],[4,5]]}});
 worker('revise',{id:dataset.id,version:1,patch:{name:'A later revision'}});
 const request=scatterRequest(dataset,dataset.columns[0].id,dataset.columns[1].id);
 const document={id:'scatter-1',title:'Scatterplot',kind:'scatterplot',request,policy:'manual',graph};
 const results={schemaVersion:4,documents:[document],open:[document.id],active:document.id,layout};
 const ws=(source,action,args)=>source('workspacePersistence',{action,confirmed:true,...args});
 const archive=await ws(worker,'capture',{mode:'selected',datasetIds:[dataset.id],configuration:{results}});
 const content=await deserializeWorkspace(archive.blob);
 assert.deepEqual(content.dependencies,[{datasetId:dataset.id,version:1}]);
 assert.deepEqual(content.configuration.results,results);
 assert.equal(Object.hasOwn(content.configuration.results.documents[0],'snapshot'),false);
 const restored=createWorkerService({portableImportsEnabled:true});
 const fromArchive=await ws(restored,'importPortable',{blob:archive.blob});
 const result=await computeScatter({metadata:args=>restored('metadata',args),
  statisticalComputation:args=>restored('statisticalComputation',args)},fromArchive.configuration.results.documents[0].request);
 assert.deepEqual(Array.from(result.result.alignment.sourceIndices),[0,2]);
 assert.equal((await scatterCsv(result,()=>true)).join(''),'source_row,x,y\r\n1,-0,2\r\n3,4,5\r\n');
 await assert.rejects(scatterCsv(result,()=>false),/active result changed/);
 await assert.rejects(ws(worker,'capture',{configuration:{results:{...results,schemaVersion:3}}}),{code:'INVALID_RESULT_CONFIGURATION'});
 const x=Float64Array.from({length:500000},(_,i)=>i),y=Float64Array.from(x,value=>-value);
 for(const limit of [100000,10000]){
  const sampled=sampleScatter(x,y,limit);
  assert.equal(sampled.x.length,limit);
  assert.equal(sampled.x[0],0);
  assert.equal(sampled.x.at(-1),499999);
  assert.ok(sampled.x.every((value,index)=>sampled.y[index]===-value&&(index===0||value>sampled.x[index-1])));
 }
});

test('version 8 preserves the summary preference per scatterplot and accepts older projects',async()=>{
 const {normalizeResultWorkspace}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {scatterRequest}=await import('../pyplot/core/scatterplot.mjs');
 const dataset={id:'sample-1',version:1,schemaVersion:1,columns:[{id:'x',type:'number'},{id:'y',type:'number'}]};
 const request=scatterRequest(dataset,'x','y');
 const plot={id:'scatter-1',title:'Scatterplot',kind:'scatterplot',request,policy:'manual',graph};
 const legacy={schemaVersion:4,documents:[plot],open:[plot.id],active:plot.id,layout};
 assert.equal(normalizeResultWorkspace(legacy).documents[0].showDataSummary,undefined);
 const shown={...plot,showDataSummary:true};
 const current={...legacy,schemaVersion:8,documents:[shown,{...plot,id:'scatter-2'}]};
 assert.deepEqual(normalizeResultWorkspace(current).documents.map(doc=>doc.showDataSummary),[true,undefined]);
 const worksheetOnly={...current,layout:{...layout,resultsCollapsed:true}};
 assert.equal(normalizeResultWorkspace(worksheetOnly).layout.resultsCollapsed,true);
 for(const input of [{...legacy,documents:[shown]},
  {...legacy,layout:worksheetOnly.layout},
  {...worksheetOnly,layout:{...worksheetOnly.layout,worksheetCollapsed:true}},
  {...worksheetOnly,layout:{...worksheetOnly.layout,resultsCollapsed:'true'}},
  {...current,documents:[{...shown,kind:'profile'}]},
  {...current,documents:[{...shown,showDataSummary:'true'}]}]){
  assert.throws(()=>normalizeResultWorkspace(input),{code:'INVALID_RESULT_CONFIGURATION'});
 }
});

test('version 5 restores paired marginals with exact counts and preserves scatter row order',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {scatterRequest}=await import('../pyplot/core/scatterplot.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Pairs',source:{kind:'sample'},
  columns:[{name:'X',type:'number'},{name:'Y',type:'number'}],rows:[[8,2],[null,999],[0,0],[4,10],[700,null]]}});
 const request={...scatterRequest(dataset,dataset.columns[0].id,dataset.columns[1].id),options:{marginals:{top:true,right:true}}};
 const computed=await worker('statisticalComputation',request);
 assert.deepEqual(Array.from(computed.result.alignment.x),[8,0,4]);
 assert.deepEqual(Array.from(computed.result.alignment.y),[2,0,10]);
 assert.deepEqual(Array.from(computed.result.alignment.sourceIndices),[0,2,3]);
 assert.deepEqual(computed.result.marginals.top.bins.map(bin=>bin.count),[1,1,1]);
 assert.deepEqual(computed.result.marginals.right.bins.map(bin=>bin.count),[2,0,1]);
 assert.equal(computed.result.marginals.top.bins.at(-1).upper,8);
 assert.equal(computed.result.marginals.right.bins.at(-1).upper,10);
 const rightOnly=await worker('statisticalComputation',{...request,options:{marginals:{top:false,right:true}}});
 assert.deepEqual(Object.keys(rightOnly.result.marginals),['right']);
 const empty=await worker('statisticalComputation',{...request,selection:{start:1,end:2}});
 assert.deepEqual(empty.result.marginals.top.bins,[]);
 const single=await worker('statisticalComputation',{...request,selection:{start:0,end:1}});
 assert.deepEqual(single.result.marginals.top.bins,[{lower:8,upper:8,count:1}]);
 const document={id:'paired-1',title:'Pairs',kind:'scatterplot',request,policy:'manual',graph};
 const results={schemaVersion:5,documents:[document],open:[document.id],active:document.id,layout};
 const ws=(source,action,args)=>source('workspacePersistence',{action,confirmed:true,...args});
 await assert.rejects(ws(worker,'capture',{configuration:{results:{...results,schemaVersion:4}}}),{code:'INVALID_RESULT_CONFIGURATION'});
 const {blob}=await ws(worker,'capture',{configuration:{results}});
 const target=createWorkerService({portableImportsEnabled:true});
 const restored=await ws(target,'importPortable',{blob});
 assert.deepEqual(restored.configuration.results,results);
 assert.deepEqual(await target('statisticalComputation',restored.configuration.results.documents[0].request),computed);
});

test('version 6 preserves scatter guides and rejects unsupported or invalid guide configuration',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {scatterRequest}=await import('../pyplot/core/scatterplot.mjs');
 const {defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Pairs',source:{kind:'sample'},
  columns:[{name:'X',type:'number'},{name:'Y',type:'number'}],rows:[[8,2],[0,0],[4,10]]}});
 const request=scatterRequest(dataset,dataset.columns[0].id,dataset.columns[1].id);
 const guides=[
  {kind:'line',axis:'x',value:3,label:'Review',color:'#aabbcc',width:2,dash:'dot'},
  {kind:'band',axis:'y',from:-1,to:1,label:'Target',color:null,opacity:.2},
 ];
 const formatting=defaultPlotFormatting(true);
 const document={id:'paired-1',title:'Pairs',kind:'scatterplot',request,policy:'manual',graph:{...graph,formatting}};
 const results={schemaVersion:6,documents:[document],open:[document.id],active:document.id,layout};
 const ws=(source,action,args)=>source('workspacePersistence',{action,confirmed:true,...args});
 const capture=(schemaVersion,savedFormatting)=>ws(worker,'capture',{configuration:{results:{...results,schemaVersion,
  documents:[{...document,graph:{...graph,formatting:savedFormatting}}]}}});
 const {blob}=await capture(6,{...formatting,guides});
 const target=createWorkerService({portableImportsEnabled:true});
 const restored=await ws(target,'importPortable',{blob});
 assert.deepEqual(restored.configuration.results.documents[0].graph.formatting.guides,guides);
 await assert.rejects(capture(5,{...formatting,guides}),{code:'INVALID_RESULT_CONFIGURATION'});
 for(const invalid of [[{...guides[0],dash:'unknown'}],[{...guides[1],from:2}],Array(13).fill(guides[0])]){
  await assert.rejects(capture(6,{...formatting,guides:invalid}),{code:'INVALID_RESULT_CONFIGURATION'});
 }
 const referenceLine={value:2,label:'Previous threshold'};
 const legacy=await capture(4,{...formatting,referenceLine});
 const legacyRestored=await ws(createWorkerService({portableImportsEnabled:true}),'importPortable',{blob:legacy.blob});
 assert.deepEqual(legacyRestored.configuration.results.documents[0].graph.formatting.referenceLine,referenceLine);
});

test('version 7 restores categories, style and independently chosen marginals without changing eligible pairs',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {scatterRequest}=await import('../pyplot/core/scatterplot.mjs');
 const {defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {defaultScatterStyle}=await import('../pyplot/core/scatter-design.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Grouped pairs',source:{kind:'sample'},
  columns:[{name:'X',type:'number'},{name:'Y',type:'number'},{name:'Group',type:'text'}],
  rows:[[1,2,'A'],[null,3,'Excluded'],[2,4,'B'],[3,6,'A'],[4,8,null]]}});
 const bare=scatterRequest(dataset,dataset.columns[0].id,dataset.columns[1].id);
 const request={...bare,options:{marginals:{top:true,right:true},categoryColumnId:dataset.columns[2].id,
  marginalTypes:{top:'box',right:'normal'},marginalBins:{right:2},linearFit:'all',
  errors:{y:{plus:dataset.columns[0].id,minus:dataset.columns[1].id}}}};
 const style={...defaultScatterStyle(),mode:'lines+markers',symbol:'diamond',lineWidth:3,dash:'dash'};
 const document={id:'scatter-1',title:'Grouped pairs',kind:'scatterplot',request,policy:'manual',
  graph:{...graph,formatting:{...defaultPlotFormatting(true),scatterStyle:style}}};
 const results={schemaVersion:7,documents:[document],open:[document.id],active:document.id,layout};
 const ws=(source,action,args)=>source('workspacePersistence',{action,confirmed:true,...args});
 await assert.rejects(ws(worker,'capture',{configuration:{results:{...results,schemaVersion:6}}}),{code:'INVALID_RESULT_CONFIGURATION'});
 const {blob}=await ws(worker,'capture',{configuration:{results}});
 const target=createWorkerService({portableImportsEnabled:true});
 const restored=await ws(target,'importPortable',{blob});
 const saved=restored.configuration.results.documents[0];
 assert.deepEqual(saved.graph.formatting.scatterStyle,style);
 const observed=(await target('statisticalComputation',saved.request)).result;
 const ungrouped=(await worker('statisticalComputation',bare)).result;
 assert.deepEqual(observed.alignment,ungrouped.alignment);
 assert.deepEqual(observed.categories.labels,['A','B','(Missing category)']);
 assert.deepEqual(Array.from(observed.categories.membership),[0,1,0,2]);
 assert.deepEqual(observed.marginals.top.box,{q1:1.75,median:2.5,q3:3.25,lowerWhisker:1,upperWhisker:4,below:0,above:0,mean:2.5});
 const {mean,deviation,curve}=observed.marginals.right.fit;
 assert.equal(mean,5);
 assert.ok(Math.abs(deviation-Math.sqrt(20/3))<1e-12);
 assert.ok(Math.abs(curve[40][1]-12/(deviation*Math.sqrt(2*Math.PI)))<1e-12);
 assert.deepEqual(observed.fits[0],{label:'All pairs',n:4,ok:true,slope:2,intercept:0,rSquared:1,x:[1,4],y:[2,8]});
 assert.deepEqual(observed.errors.y,{plus:new Float64Array([1,2,3,4]),minus:new Float64Array([2,4,6,8]),symmetric:false,missing:0});
 await assert.rejects(worker('statisticalComputation',{...request,options:{...request.options,
  categoryColumnId:dataset.columns[0].id}}),{code:'INVALID_STATISTICAL_MEASUREMENT'});
 const constant=await worker('statisticalComputation',{...request,selection:{start:0,end:1}});
 assert.equal(constant.result.marginals.right.fit,null);
 assert.equal(constant.result.marginals.top.box.median,1);
 assert.equal(constant.result.fits[0].ok,false);
});

test('marginal ranges use closed final edges and preserve scatter pairs after native restore',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {scatterRequest}=await import('../pyplot/core/scatterplot.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Ranged pairs',source:{kind:'sample'},
  columns:[{name:'X',type:'number'},{name:'Y',type:'number'}],rows:[[0,1],[1,2],[2,3],[3,4],[4,5],[5,100]]}});
 const bare=scatterRequest(dataset,dataset.columns[0].id,dataset.columns[1].id);
 const top={range:{start:1,end:4,width:2},scale:'density'};
 const right={quartiles:'exclusive',showOutliers:true,showPoints:true,showMean:true};
 const options={marginals:{top:true,right:true},marginalTypes:{right:'box'},marginalDetails:{top,right}};
 const document={id:'ranged-1',title:'Ranged pairs',kind:'scatterplot',policy:'manual',graph,request:{...bare,options}};
 const results={schemaVersion:7,documents:[document],open:[document.id],active:document.id,layout};
 const ws=(source,action,args)=>source('workspacePersistence',{action,confirmed:true,...args});
 await assert.rejects(ws(worker,'capture',{configuration:{results:{...results,schemaVersion:6}}}),
  {code:'INVALID_RESULT_CONFIGURATION'});
 const {blob}=await ws(worker,'capture',{configuration:{results}});
 const target=createWorkerService({portableImportsEnabled:true});
 const restored=await ws(target,'importPortable',{blob});
 const saved=restored.configuration.results.documents[0].request;
 assert.deepEqual(saved.options,options);
 const observed=(await target('statisticalComputation',saved)).result;
 assert.deepEqual(observed.alignment,(await worker('statisticalComputation',bare)).result.alignment);
 assert.deepEqual(observed.marginals.top,{method:'fixed-width',mode:'density',scope:{included:4,excluded:2},bins:[
  {lower:1,upper:3,count:2,height:.25},{lower:3,upper:4,count:2,height:.5},
 ]});
 assert.deepEqual(observed.marginals.right.box,{q1:2,median:3.5,q3:5,lowerWhisker:1,upperWhisker:5,
  below:0,above:1,quartiles:'exclusive',points:[1,2,3,4,5,100],outliers:[100],mean:115/6});
 for(const invalid of [{range:{start:4,end:1}},{range:{start:0,end:1,width:.01}},{range:{start:0,end:1,width:0}},{scale:'unknown'}]){
  await assert.rejects(worker('statisticalComputation',{...saved,options:{...options,marginalDetails:{top:invalid}}}),
   {code:'INVALID_STATISTICAL_REQUEST'});
 }
 await assert.rejects(worker('statisticalComputation',{...saved,options:{...options,marginalBins:{top:2}}}),
  {code:'INVALID_STATISTICAL_REQUEST'});
});

test('cumulative marginals handle empty ranges, tied values and normal overlays on the selected scale',async()=>{
 const {computeScatterMarginal}=await import('../pyplot/core/scatter-marginal-statistics.mjs');
 const compute=(values,type,details,bins=null)=>computeScatterMarginal(new Float64Array(values),type,()=>{},bins,details);
 const range={start:0,end:5,width:2};
 const cumulative=await compute([-1,0,1,2,4,5,6],'normal',{range,scale:'density',cumulative:true});
 assert.deepEqual(cumulative.bins.map(bin=>[bin.lower,bin.upper,bin.count,bin.height]),[[0,2,2,.4],[2,4,1,.6],[4,5,2,1]]);
 assert.deepEqual(cumulative.fit.curve[0],[0,0]);
 assert.deepEqual(cumulative.fit.curve.at(-1),[5,1]);
 assert.ok(cumulative.fit.curve.every((point,index,curve)=>index===0||point[1]>=curve[index-1][1]));
 const count=await compute([1,3,5],'histogram',{range:{start:0,end:6},cumulative:true},2);
 assert.deepEqual(count.bins.map(bin=>bin.height),[1,3]);
 const decimal=await compute([0,.3,.6,.9],'histogram',{range:{start:0,end:.9,width:.3}});
 assert.deepEqual(decimal.bins.map(bin=>[bin.lower,bin.upper,bin.count]),[[0,.3,1],[.3,.6,1],[.6,.9,2]]);
 const empty=await compute([-1,6],'normal',{range,scale:'density'});
 assert.deepEqual(empty.scope,{included:0,excluded:2});
 assert.equal(empty.reason,'NO_OBSERVATIONS_IN_RANGE');
 assert.equal(empty.fit,null);
 assert.deepEqual((await compute([2,2,2],'histogram',{scale:'density'})).bins,[{lower:2,upper:2,count:3,height:null}]);
 assert.equal((await compute([2,2,2],'histogram',{scale:'density',cumulative:true})).bins[0].height,1);
 const sample=[1,2,3,4,100];
 assert.equal((await compute(sample,'box',{quartiles:'inclusive'})).box.q3,4);
 assert.equal((await compute(sample,'box',{quartiles:'exclusive'})).box.q3,52);
 assert.equal((await compute([9],'box',{quartiles:'exclusive'})).box.q1,9);
});

test('linear fits preserve each category across mixed magnitudes and finite subnormal slopes',async()=>{
 const {fitScatterLines}=await import('../pyplot/core/scatter-linear-fit.mjs');
 const [small,large]=await fitScatterLines({x:[1e-200,2e-200,1e200,2e200],y:[2e-200,4e-200,2e200,4e200]},
  {labels:['Small','Large'],membership:[0,0,1,1]},()=>{});
 for(const fit of [small,large]){
  assert.equal(fit.ok,true);
  assert.equal(fit.slope,2);
  assert.equal(fit.intercept,0);
  assert.ok(Math.abs(fit.rSquared-1)<1e-14);
 }
 const [tiny]=await fitScatterLines({x:[Number.MIN_VALUE,2*Number.MIN_VALUE],y:[Number.MIN_VALUE,2*Number.MIN_VALUE]},null,()=>{});
 assert.equal(tiny.slope,1);
});

test('LOWESS matches independent weighted least squares on irregularly spaced nonlinear pairs',async()=>{
 const {fitScatterSmooth}=await import('../pyplot/core/scatter-smooth-fit.mjs');
 const pairs=[[9,6],[0,1],[3,5],[1,4],[12,17],[6,8],[2,0],[4,6]];
 const alignment={x:Float64Array.from(pairs,pair=>pair[0]),y:Float64Array.from(pairs,pair=>pair[1])};
 const span=.75;
 const [fit]=await fitScatterSmooth(alignment,null,{method:'lowess',scope:'all',span},()=>{});
 assert.deepEqual(fit.x,[0,1,2,3,4,6,9,12]);
 for(const [i,target] of fit.x.entries()){
  // Solve the local normal equations independently at each X from all weights.
  const bandwidth=pairs.map(([x])=>Math.abs(x-target)).sort((a,b)=>a-b)[Math.floor(pairs.length*span)-1];
  const totals=[0,0,0,0,0];
  for(const [x,y] of pairs){
   const dx=x-target,weight=Math.max(0,1-(Math.abs(dx)/bandwidth)**3)**3;
   for(const [index,term] of [1,dx,dx*dx,y,dx*y].entries())totals[index]+=weight*term;
  }
  const [weight,x,xx,y,xy]=totals;
  const expected=(xx*y-x*xy)/(weight*xx-x*x);
  assert.ok(Math.abs(fit.y[i]-expected)<1e-12,`LOWESS at ${target}: ${fit.y[i]} vs ${expected}`);
 }
 assert.deepEqual(Array.from(alignment.x),pairs.map(pair=>pair[0]));
 const tied={x:new Float64Array([0,0,0,0,2,3]),y:new Float64Array([2,4,6,8,10,12])};
 const [ties]=await fitScatterSmooth(tied,null,{method:'lowess',scope:'all',span:.5},()=>{});
 assert.deepEqual(ties.x,[0,2,3]);
 assert.equal(ties.y[0],5);
 const [constant]=await fitScatterSmooth({...tied,x:new Float64Array(6)},null,{method:'lowess',scope:'all',span:.5},()=>{});
 assert.equal(constant.ok,false);
});

test('moving averages restore by category, preserve source ties and cover complete windows',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {scatterRequest}=await import('../pyplot/core/scatterplot.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Smoothing pairs',source:{kind:'sample'},
  columns:[{name:'X',type:'number'},{name:'Y',type:'number'},{name:'Group',type:'text'}],
  rows:[[3,8,'A'],[1,2,'A'],[1,4,'A'],[0,3,'B'],[null,22,'A'],[2,4,'A']]}});
 const base=scatterRequest(dataset,dataset.columns[0].id,dataset.columns[1].id);
 const options={categoryColumnId:dataset.columns[2].id,smoothFit:{method:'moving-average',scope:'category',window:2}};
 const document={id:'moving-1',title:'Moving average',kind:'scatterplot',policy:'manual',graph,request:{...base,options}};
 const lowess={...document,id:'lowess-1',title:'LOWESS',request:{...base,options:{smoothFit:{method:'lowess',scope:'all',span:1}}}};
 const results={schemaVersion:7,documents:[document,lowess],open:[document.id,lowess.id],active:document.id,layout};
 const ws=(source,action,args)=>source('workspacePersistence',{action,confirmed:true,...args});
 const {blob}=await ws(worker,'capture',{configuration:{results}});
 const target=createWorkerService({portableImportsEnabled:true});
 const restored=await ws(target,'importPortable',{blob});
 assert.deepEqual(restored.configuration.results,results);
 const {result}=await target('statisticalComputation',restored.configuration.results.documents[0].request);
 assert.deepEqual(result.alignment,(await worker('statisticalComputation',base)).result.alignment);
 assert.deepEqual(result.fits[0],{label:'A',method:'moving-average',ok:true,n:4,window:2,x:[1,2,3],y:[3,4,6],sampled:false});
 assert.equal(result.fits[1].ok,false);
 assert.equal((await target('statisticalComputation',lowess.request)).result.fits[0].ok,true);
 await assert.rejects(ws(worker,'capture',{configuration:{results:{...results,schemaVersion:6}}}),{code:'INVALID_RESULT_CONFIGURATION'});
 for(const invalid of [
  {smoothFit:{method:'lowess',scope:'all',span:0}},
  {smoothFit:{method:'moving-average',scope:'all',window:2.5}},
  {smoothFit:{method:'moving-average',scope:'category',window:2}},
  {...options,linearFit:'all'},
 ])await assert.rejects(worker('statisticalComputation',{...base,options:invalid}),{code:'INVALID_STATISTICAL_REQUEST'});
});

test('large trendlines bound plotted evaluations and yield to cancellation checkpoints',async()=>{
 const {fitScatterSmooth}=await import('../pyplot/core/scatter-smooth-fit.mjs');
 const n=1024,x=Float64Array.from({length:n},(_,i)=>i),y=x.map(i=>2*i+3);
 const settings={method:'moving-average',scope:'all',window:20};
 const [fit]=await fitScatterSmooth({x,y},null,settings,()=>{});
 assert.equal(fit.sampled,true);
 assert.equal(fit.x.length,257);
 assert.deepEqual([fit.x[0],fit.y[0],fit.x.at(-1),fit.y.at(-1)],[19,22,1023,2030]);
 const extreme={x:new Float64Array([0,1,2,3]),y:new Float64Array([Number.MAX_VALUE,Number.MAX_VALUE,1e-300,1e-300])};
 const [local]=await fitScatterSmooth(extreme,null,{...settings,window:2},()=>{});
 assert.equal(local.y[0],Number.MAX_VALUE);
 assert.equal(local.y.at(-1),1e-300);
 const [smooth]=await fitScatterSmooth({x,y},null,{method:'lowess',scope:'all',span:1},()=>{});
 assert.equal(smooth.sampled,true);
 assert.equal(smooth.x.length,257);
 assert.equal(smooth.x.at(-1),n-1);
 assert.ok(smooth.y.every((value,index)=>Math.abs(value-(2*smooth.x[index]+3))<1e-11));
 const cancelled=new Error('cancelled');
 await assert.rejects(fitScatterSmooth({x,y},null,{method:'lowess',scope:'all',span:1},stage=>{
  if(stage==='scan')throw cancelled;
 }),error=>error===cancelled);
});

test('layer keys retain typed identity across category reordering and ignore unavailable series',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {scatterRequest}=await import('../pyplot/core/scatterplot.mjs');
 const {defaultScatterStyle,scatterSeriesOrder,normalizeScatterStyle}=await import('../pyplot/core/scatter-design.mjs');
 const {scatterSelectedPoints}=await import('../pyplot/core/scatter-selection.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Layers',source:{kind:'sample'},
  columns:[{name:'X',type:'number'},{name:'Y',type:'number'},{name:'Group',type:'mixed',roles:['nominal']}],
  rows:[[0,1,1],[1,2,'1'],[2,3,null],[3,4,'(Missing category)'],[4,5,1]]}});
 const plain=scatterRequest(dataset,dataset.columns[0].id,dataset.columns[1].id);
 const options={categoryColumnId:dataset.columns[2].id};
 const {result:{categories:{keys,labels}}}=await worker('statisticalComputation',{...plain,options});
 const restricted=await worker('statisticalComputation',{...plain,options,selection:{start:1,end:5}});
 assert.deepEqual(labels,['1','1','(Missing category)','(Missing category)']);
 assert.equal(new Set(keys).size,4);
 assert.deepEqual(restricted.result.categories.keys,[keys[1],keys[2],keys[3],keys[0]]);
 assert.deepEqual(scatterSeriesOrder(keys.slice(0,3),[keys[2],keys[3],keys[0]]),[keys[2],keys[0],keys[1]]);
 assert.deepEqual(scatterSelectedPoints([5,null,9],new Set([9])),[2]);
 assert.deepEqual(scatterSelectedPoints([1,2],new Set([7])),[]);
 assert.equal(scatterSelectedPoints([1,2],new Set()),null);
 const style={...defaultScatterStyle(),seriesOrder:[keys[2],keys[0],keys[1]],selection:{
  selected:{color:'#112233',size:20,opacity:1},unselected:{color:null,size:null,opacity:.2},
 }};
 assert.deepEqual(normalizeScatterStyle(style),style);
 assert.throws(()=>normalizeScatterStyle({...style,seriesOrder:[keys[0],keys[0]]}),{code:'INVALID_RESULT_CONFIGURATION'});
 assert.throws(()=>normalizeScatterStyle({...style,selection:{...style.selection,selected:{...style.selection.selected,opacity:2}}}),
  {code:'INVALID_RESULT_CONFIGURATION'});
});

test('date scatterplots restore an independent secondary Y pair set and export UTC dates',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {scatterRequest,validateScatterSource}=await import('../pyplot/core/scatterplot.mjs');
 const {scatterCsv}=await import('../pyplot/core/scatterplot-export.mjs');
 const {defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {scatterTimeLayout,parseScatterTimeBound}=await import('../pyplot/core/scatter-axes.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Dated readings',source:{kind:'sample'},columns:[
  {name:'Visit',type:'date'},{name:'Reading',type:'number'},{name:'Flow',type:'number'},
 ],rows:[[19723,1,10],[19724,null,20],[19725,3,null],[null,4,40],[19730,5,50]]}});
 const request=scatterRequest(dataset,dataset.columns[0].id,dataset.columns[1].id);
 assert.deepEqual(request.options,{dateX:true});
 request.options.secondaryYColumnId=dataset.columns[2].id;
 const timeAxis={weekends:true,offHours:[17,8],dates:['2024-01-03'],slider:true,
  range:[parseScatterTimeBound('2024-01-01'),parseScatterTimeBound('2024-01-10T02:00:00+02:00')]};
 const document={id:'dates-1',title:'Dated readings',kind:'scatterplot',graph:{...graph,formatting:{...defaultPlotFormatting(true),timeAxis}},
  policy:'manual',request};
 const results={schemaVersion:7,documents:[document],open:[document.id],active:document.id,layout};
 const ws=(source,action,args)=>source('workspacePersistence',{action,confirmed:true,...args});
 const {blob}=await ws(worker,'capture',{configuration:{results}});
 const target=createWorkerService({portableImportsEnabled:true});
 const restored=await ws(target,'importPortable',{blob});
 const saved=restored.configuration.results.documents[0];
 assert.deepEqual(saved,document);
 const output=await target('statisticalComputation',saved.request);
 assert.deepEqual(Array.from(output.result.alignment.sourceIndices),[0,2,4]);
 assert.deepEqual(Array.from(output.result.secondary.alignment.sourceIndices),[0,1,4]);
 assert.equal(output.result.secondary.observations.excluded.missing,2);
 const expected='source_row,x,y,y_secondary\r\n1,2024-01-01,1,10\r\n2,2024-01-02,,20\r\n3,2024-01-03,3,\r\n5,2024-01-08,5,50\r\n';
 assert.equal((await scatterCsv({...output,xColumn:dataset.columns[0]},()=>true)).join(''),expected);
 const dateLayout=scatterTimeLayout(timeAxis,'date'),datetimeLayout=scatterTimeLayout(timeAxis,'datetime');
 assert.deepEqual(dateLayout.range,['2024-01-01T00:00:00.000Z','2024-01-10T00:00:00.000Z']);
 assert.deepEqual(dateLayout.rangebreaks,[{pattern:'day of week',bounds:[6,1]},{values:['2024-01-03'],dvalue:86400000}]);
 assert.deepEqual(datetimeLayout.rangebreaks[1],{pattern:'hour',bounds:[17,8]});
 assert.equal(datetimeLayout.rangeslider.visible,true);
 await assert.rejects(worker('statisticalComputation',{...request,options:{dateX:true,secondaryYColumnId:request.source.yColumnId}}),
  {code:'INVALID_STATISTICAL_REQUEST'});
 assert.throws(()=>validateScatterSource({...request,options:{...request.options,dateX:false}},dataset),
  {code:'INVALID_RESULT_CONFIGURATION'});
 const datetime=worker('register',{input:{name:'UTC readings',source:{kind:'sample'},columns:[
  {name:'Time',type:'datetime'},{name:'Reading',type:'number'},{name:'Flow',type:'number'},
 ],rows:[[parseScatterTimeBound('2024-01-01T02:30:00+02:00'),null,10]]}});
 const timed=scatterRequest(datetime,datetime.columns[0].id,datetime.columns[1].id);
 timed.options.secondaryYColumnId=datetime.columns[2].id;
 const timedData=await worker('statisticalComputation',timed);
 assert.equal(timedData.observations.included,0);
 assert.equal(timedData.result.secondary.alignment.x[0],Date.UTC(2024,0,1,0,30));
 assert.equal((await scatterCsv({...timedData,xColumn:datetime.columns[0]},()=>true)).join(''),
  'source_row,x,y,y_secondary\r\n1,2024-01-01T00:30:00.000Z,,10\r\n');
});

test('animation frames sort UTC buckets, retain independent axes and restore presentation settings',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {scatterRequest}=await import('../pyplot/core/scatterplot.mjs');
 const {defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {indexScatterFrames}=await import('../pyplot/core/scatter-frames.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Animation data',source:{kind:'sample'},
  columns:[{name:'X',type:'number'},{name:'Y',type:'number'},{name:'Group',type:'text'},
   {name:'Time',type:'datetime'},{name:'Other Y',type:'number'}],
  rows:[[1,3,'A',Date.UTC(2024,0,2),null],[2,null,'B',Date.UTC(2024,0,1,12),8],
   [3,4,'A',Date.UTC(2024,0,1,15),9],[4,7,'B',null,10],[5,9,'B',Date.UTC(2024,0,2,10),11]]}});
 const base=scatterRequest(dataset,dataset.columns[0].id,dataset.columns[1].id);
 const request={...base,options:{categoryColumnId:dataset.columns[2].id,secondaryYColumnId:dataset.columns[4].id,
  animation:{columnId:dataset.columns[3].id,interval:'day'}}};
 const document={id:'animation-1',title:'Animation',kind:'scatterplot',policy:'manual',request,
  graph:{...graph,formatting:{...defaultPlotFormatting(true),presentation:{facetColumns:2,frameMs:400}}}};
 const configuration={results:{schemaVersion:7,documents:[document],open:[document.id],active:document.id,layout}};
 const ws=(source,action,args)=>source('workspacePersistence',{action,confirmed:true,...args});
 const {blob}=await ws(worker,'capture',{configuration});
 const target=createWorkerService({portableImportsEnabled:true});
 const saved=(await ws(target,'importPortable',{blob})).configuration;
 assert.deepEqual(saved.results.documents[0],document);
 const {result}=await target('statisticalComputation',saved.results.documents[0].request);
 const {frames}=result;
 assert.deepEqual(frames.times,[Date.UTC(2024,0,1),Date.UTC(2024,0,2)]);
 assert.deepEqual([...frames.primary.membership],[1,0,-1,1]);
 assert.deepEqual([...frames.secondary.membership],[0,0,-1,1]);
 assert.equal(frames.primary.missing,1);
 assert.deepEqual(indexScatterFrames(frames.primary.membership,2).map(frame=>[...frame]),[[1],[0,3]]);
 assert.deepEqual([...result.alignment.sourceIndices],[0,2,3,4]);
 assert.deepEqual([...result.secondary.alignment.sourceIndices],[1,2,3,4]);
 const monthly=await target('statisticalComputation',{...request,options:{...request.options,animation:{...request.options.animation,interval:'month'}}});
 assert.deepEqual(monthly.result.frames.times,[Date.UTC(2024,0,1)]);
 await assert.rejects(target('statisticalComputation',{...request,options:{...request.options,animation:{columnId:dataset.columns[0].id,interval:'day'}}}),
  {code:'INVALID_STATISTICAL_MEASUREMENT'});
});

test('animation rejects excessive exact frames and accepts a wider calendar interval',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {scatterRequest}=await import('../pyplot/core/scatterplot.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Timeline',source:{kind:'sample'},columns:[
  {name:'X',type:'number'},{name:'Y',type:'number'},{name:'Time',type:'datetime'}],
  rows:Array.from({length:121},(_,index)=>[index,index,Date.UTC(2024,0,1)+index*1000])}});
 const request=scatterRequest(dataset,dataset.columns[0].id,dataset.columns[1].id);
 const columnId=dataset.columns[2].id;
 await assert.rejects(worker('statisticalComputation',{...request,options:{animation:{columnId,interval:'exact'}}}),
  {code:'STATISTICAL_RESOURCE_LIMIT'});
 const result=await worker('statisticalComputation',{...request,options:{animation:{columnId,interval:'week'}}});
 assert.deepEqual(result.result.frames.times,[Date.UTC(2024,0,1)]);
});

test('every plot and statistical plot command has a shared result editor',async()=>{
 const {APPLICATION_COMMANDS,PLOT_COMMANDS}=await import('../pyplot/core/application-commands.mjs');
 const {worksheetPlotSetups}=await import('../pyplot/core/worksheet-plot-setups.mjs');
 const chartCommands=new Set(PLOT_COMMANDS.map(({id})=>id));
 const sharedTargets=new Map([
  ['scatter','pp-scatterplot'],['scatter-bubble-fusion','pp-scatterplot'],['marginal','pp-scatterplot'],['trio','pp-scatterplot'],
  ['regression','pp-scatterplot'],['residual360','pp-scatterplot'],['quantile-regression','pp-scatterplot'],['histogram','pp-statistical-profile'],
 ]);
 for(const {id,plotType,target,reason} of APPLICATION_COMMANDS){
  if(reason||!plotType&&!chartCommands.has(id))continue;
  if(sharedTargets.has(plotType))assert.equal(target,sharedTargets.get(plotType),id);
  else{
   assert.equal(typeof worksheetPlotSetups.get(plotType),'function',
    id+' must register its setup for both creation and docked editing');
   assert.equal(target,'pp-'+plotType,id);
  }
 }
});

test('a docked plot setup submits the original form and restores the original tool',async t=>{
 const {dockPlotSetup}=await import('../pyplot/core/docked-plot-setup.mjs');
 const {window}=new JSDOM('<div id="tool"><section><form><input name="bins" value="7" required>'+
  '<button type="submit">Update Histogram</button><button type="button">Cancel calculation</button>'+
  '</form></section></div><div id="body"></div><div id="actions"></div>');
 t.after(()=>window.close());
 const {document}=window,root=document.querySelector('section'),form=root.querySelector('form');
 const submit=form.querySelector('[type=submit]'),cancel=submit.nextElementSibling;
 const body=document.getElementById('body'),actions=document.getElementById('actions');
 let submitted,cancelled=0;
 form.addEventListener('submit',event=>{
  event.preventDefault();submitted=new window.FormData(form).get('bins');
 });
 cancel.addEventListener('click',()=>cancelled++);
 const restore=dockPlotSetup({document,root,body,actions});
 assert.equal(body.firstElementChild,root);
 assert.equal(submit.form,form);
 assert.equal(submit.textContent,'Apply changes');
 form.elements.bins.value='';
 submit.click();
 assert.equal(submitted,undefined);
 form.elements.bins.value='12';
 submit.click();
 assert.equal(submitted,'12');
 cancel.click();
 assert.equal(cancelled,1);
 restore();
 assert.equal(document.getElementById('tool').firstElementChild,root);
 assert.equal(form.querySelector('[type=submit]'),submit);
 assert.equal(submit.nextElementSibling,cancel);
 assert.equal(submit.getAttribute('form'),null);
 assert.equal(form.getAttribute('id'),null);
 assert.equal(submit.textContent,'Update Histogram');
});

test('restored histogram snapshots open without recomputing and survive failed edits and refreshes',async t=>{
 const [{createWorkerService},{createResultWorkspaceView}]=await Promise.all([
  import('../pyplot/core/worker-service.mjs'),import('../pyplot/core/result-workspace-view.mjs'),
 ]);
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Measurement',source:{kind:'sample'},columns:[{name:'Diameter',type:'number'}],rows:[[1],[2],[3]]}});
 const request={schemaVersion:1,method:'histogram',methodVersion:1,source:{datasetId:dataset.id,version:1,
  datasetSchemaVersion:dataset.schemaVersion,columnId:dataset.columns[0].id},options:{bins:2}};
 const snapshot=await worker('statisticalComputation',request);
 const {window}=new JSDOM('<main></main><aside></aside>',{url:'https://pyplot.invalid/'});t.after(()=>window.close());
 const {document}=window,root=document.querySelector('main'),navigator=document.querySelector('aside');
 let calls=0,edit;
 let view;
 view=createResultWorkspaceView({document,root,navigator,reveal(){view.visible(true);},changed(){},
  editProfile(...args){edit=args;},getOwner:()=>null,renderProfile(data,panel){panel.textContent=data.result.histogram.bins.length+' bins';},
  api:{async statisticalComputation(){calls++;throw Error('Synthetic refresh failure');}}});
 view.show(true);
 view.restore({schemaVersion:2,documents:[{id:'hist-1',title:'Reference',kind:'reference-histogram',request:snapshot.request,
  policy:'manual',graph,snapshot}],open:['hist-1'],active:'hist-1',layout});
 view.datasets({datasets:[{id:dataset.id,version:2}]});
 await tick();
 assert.equal(calls,0);
 assert.match(root.textContent,/Reference histogram · Method version 1 · Source version 1/);
 const click=label=>[...root.querySelectorAll('button')].find(button=>button.textContent===label).click();
 const summary=root.querySelector('#pp-result-data-summary');
 assert.equal(summary.hidden,true);
 assert.doesNotMatch(summary.textContent,/2 bins/);
 click('Show data summary');
 assert.equal(summary.hidden,false);
 assert.match(summary.textContent,/2 bins/);
 click('Edit analysis');
 assert.deepEqual(edit,[snapshot.request,'hist-1','reference-histogram']);
 assert.equal(view.canEdit(edit[1],edit[0]),true);
 click('Refresh from current data');
 await tick();
 assert.equal(calls,1);
 assert.match(root.textContent,/Synthetic refresh failure/);
 assert.match(root.textContent,/2 bins/);
 assert.throws(()=>view.record(snapshot.request,{...snapshot,schemaVersion:3},'Invalid','hist-1','reference-histogram'),
  {code:'INVALID_RESULT_CONFIGURATION'});
 const edited=await worker('statisticalComputation',{...request,options:{bins:3}});
 assert.equal(view.record(edited.request,edited,'Edited','hist-1','reference-histogram'),'hist-1');
 const saved=view.capture(layout);
 assert.equal(saved.schemaVersion,17);
 assert.equal(saved.documents[0].showDataSummary,true);
 assert.equal(saved.documents.length,1);
 assert.deepEqual(saved.documents[0].snapshot,edited);
 assert.deepEqual(saved.documents[0].graph,graph);
 assert.equal(view.canEdit(edit[1],edit[0]),false);
 assert.match(root.textContent,/3 bins/);
 click('Hide data summary');
 assert.equal(summary.hidden,true);
 assert.equal(Object.hasOwn(view.capture(layout).documents[0],'showDataSummary'),false);
 const density=await worker('statisticalComputation',{...request,options:{bins:3,scale:'density'}});
 assert.equal(view.record(density.request,density,'Density','hist-1','reference-histogram'),'hist-1');
 const densityArchive=view.capture(layout);
 assert.equal(densityArchive.schemaVersion,19);
 const savedDensity=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:densityArchive}});
 const target=createWorkerService({portableImportsEnabled:true});
 const restored=await target('workspacePersistence',{action:'importPortable',confirmed:true,blob:savedDensity.blob});
 assert.equal(restored.configuration.results.documents[0].request.options.scale,'density');
 const box=await worker('statisticalComputation',{...request,method:'boxplot',options:{points:'hidden'}});
 assert.ok(view.record(box.request,box,'Box Plot',null,'boxplot'));
 const mixedArchive=view.capture(layout);
 assert.equal(mixedArchive.schemaVersion,20);
 const combined=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:mixedArchive}});
 const mixedTarget=createWorkerService({portableImportsEnabled:true});
 const mixed=await mixedTarget('workspacePersistence',{action:'importPortable',confirmed:true,blob:combined.blob});
 assert.deepEqual(mixed.configuration.results,mixedArchive);
});

test('manual refresh preserves the previous output on failure and live refresh coalesces newer versions',async t=>{
 const {createResultWorkspaceView}=await import('../pyplot/core/result-workspace-view.mjs');
 const {window}=new JSDOM('<main></main><aside></aside>',{url:'https://pyplot.invalid/'});
 t.after(()=>window.close());
 const {document}=window,root=document.querySelector('main'),navigator=document.querySelector('aside');
 const calls=[];
 let rejectRefresh=true;
 const data=version=>({datasetId:'input',version,columns:[]});
 let view;
 view=createResultWorkspaceView({document,root,navigator,reveal(){view.visible(true);},changed(){},editProfile(){},
  getOwner:()=>null,renderProfile(result,panel){panel.textContent='Profile version '+result.version;},
  api:{async statisticalProfile(request){calls.push(request.version);if(rejectRefresh)throw Error('Synthetic failure');return data(request.version);}}});
 view.show(true);
 view.datasets({datasets:[{id:'input',version:1}]});
 const key=view.record({datasetId:'input',version:1,kind:'overview',columnIds:[]},data(1),'Overview');
 view.select(key,false);
 view.datasets({datasets:[{id:'input',version:2}]});
 assert.match(root.textContent,/newer dataset version/);
 assert.deepEqual(calls,[]);
 [...root.querySelectorAll('button')].find(button=>button.textContent==='Refresh from current data').click();
 await tick();
 assert.match(root.textContent,/Synthetic failure/);
 assert.match(root.textContent,/Profile version 1/);
 rejectRefresh=false;
 const policy=root.querySelector('[aria-label="Source refresh"]');
 policy.value='live';policy.dispatchEvent(new window.Event('change'));
 view.datasets({datasets:[{id:'input',version:3}]});
 view.datasets({datasets:[{id:'input',version:4}]});
 await new Promise(resolve=>window.setTimeout(resolve,190));
 assert.deepEqual(calls,[2,4]);
 assert.match(root.textContent,/Profile version 4/);
 view.show(false);
 assert.equal(navigator.textContent,'');
 assert.doesNotMatch(root.textContent,/Profile version 4/);
});

test('closing a graph during Plotly rendering releases its detached renderer',async t=>{
 const {createResultChartView}=await import('../pyplot/core/result-chart-view.mjs');
 const {window}=new JSDOM('<div id="host"></div>');t.after(()=>window.close());
 const host=window.document.getElementById('host');
 let finish,target;
 const purged=[];
 const renderer={react(plot){target=plot;return new Promise(resolve=>{finish=resolve;});},purge(plot){purged.push(plot);}};
 const view=createResultChartView({document:window.document,host,loadRenderer:async()=>renderer});
 view.show([{name:'Length',points:[{label:'1 to 2',count:4}]}],graph,()=>assert.fail('Unexpected renderer failure'));
 await tick();
 assert.equal(target.parentElement,host);
 view.clear();
 assert.equal(host.childElementCount,0);
 finish();
 await tick();
 assert.deepEqual(purged,[target]);
});

test('worksheet tab colors are bounded preferences and follow stable dataset IDs through archives',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {normalizeResultWorkspace}=await import('../pyplot/core/result-workspace-contract.mjs');
 const worker=createWorkerService();
 const register=name=>worker('register',{input:{name,source:{kind:'sample'},columns:[{name:'Value',type:'number'}],rows:[[1],[2]]}});
 const first=register('First sheet'),second=register('Second sheet');
 const worksheetTabColors=[{datasetId:first.id,color:'teal'},{datasetId:second.id,color:'purple'}];
 const results={schemaVersion:9,documents:[],open:[],active:null,layout:{...layout,worksheetTabColors}};
 const capture=args=>worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results},...args});
 const restore=blob=>createWorkerService({portableImportsEnabled:true})('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 const whole=await capture({});
 assert.deepEqual((await restore(whole.blob)).configuration.results,results);
 const selected=await capture({mode:'selected',datasetIds:[second.id]});
 assert.deepEqual((await restore(selected.blob)).configuration.results.layout.worksheetTabColors,[worksheetTabColors[1]]);
 assert.equal(normalizeResultWorkspace({schemaVersion:8,documents:[],open:[],active:null,layout}).layout.worksheetTabColors,undefined);
 for(const invalid of [[worksheetTabColors[0],worksheetTabColors[0]],[{...worksheetTabColors[0],color:'#abc'}],[null]]){
  assert.throws(()=>normalizeResultWorkspace({...results,layout:{...layout,worksheetTabColors:invalid}}),
   {code:'INVALID_RESULT_CONFIGURATION'});
 }
});

test('custom scatter tooltips project ordered worksheet fields from the exact displayed row on both Y axes',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {scatterRequest,normalizeScatterRequest}=await import('../pyplot/core/scatterplot.mjs');
 const worker=createWorkerService({portableImportsEnabled:true});
 const dataset=worker('register',{input:{name:'Tooltip sample',source:{kind:'sample'},
  columns:[{name:'X',type:'number'},{name:'Y',type:'number'},{name:'Other Y',type:'number'},
   {name:'Lot',type:'text'},{name:'Day',type:'date'},{name:'Group',type:'text'}],
  rows:Array.from({length:10017},(_,i)=>[i,i%11?i*2:null,-i,String(i).padStart(6,'0'),19723+i%7,i%2?'B':'A'])}});
 const [x,y,other,lot,day,group]=dataset.columns.map(column=>column.id);
 const base=scatterRequest(dataset,x,y,group);
 const legacy=normalizeScatterRequest({...base,options:{...base.options,hover:{columnId:lot,digits:2}}});
 assert.deepEqual(legacy.options.hover,{columnId:lot,digits:2});
 assert.equal((await worker('statisticalComputation',legacy)).result.hover.fields[0].values[0],'000001');
 const custom=normalizeScatterRequest({...base,options:{...base.options,secondaryYColumnId:other,
  hover:{columnIds:[day,lot],digits:2,showX:false,showY:true,showSourceRow:true}}});
 const computed=await worker('statisticalComputation',custom);
 for(const series of [computed.result,computed.result.secondary]){
  const indices=series.alignment.sourceIndices;
  const fields=series.hover.fields;
  assert.deepEqual(fields.map(field=>field.name),['Day','Lot']);
  assert.equal(fields[0].values.length,5000);
  for(const i of [0,2500,4999]){
   const row=indices[Math.floor(i*(indices.length-1)/4999)];
   assert.equal(fields[0].values[i],'2024-01-0'+(1+row%7));
   assert.equal(fields[1].values[i],String(row).padStart(6,'0'));
  }
  assert.deepEqual(fields[1].tableValues,Array.from(indices.slice(0,25),i=>String(i).padStart(6,'0')));
 }
 const saved={schemaVersion:7,documents:[{id:'custom-hover',kind:'scatterplot',title:'Tooltips',request:custom,graph,policy:'manual'}],
  open:['custom-hover'],active:'custom-hover',layout};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:saved}});
 const restored=await createWorkerService({portableImportsEnabled:true})('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(restored.configuration.results,saved);
 for(const hover of [{columnIds:[lot,lot]},{columnIds:null},{columnIds:[lot],columnId:day},
  {showX:false,showY:false},{columnIds:[lot],showSourceRow:'yes'}]){
  assert.throws(()=>normalizeScatterRequest({...base,options:{hover}}),{code:'INVALID_STATISTICAL_REQUEST'});
 }
});

test('tooltip preview uses a pinned worksheet row and ignores a superseded lookup',async()=>{
 const {JSDOM}=require('jsdom');
 const {createScatterHoverView}=await import('../pyplot/core/scatter-hover-view.mjs');
 const dom=new JSDOM('<form></form>'),document=dom.window.document,form=document.querySelector('form');
 const element=(tag)=>document.createElement(tag);
 const field=(name,key,type,options,parent)=>{
  const label=element('label'),input=element('input');
  input.name=key;input.type=type;label.append(name,input);parent.append(label);return input;
 };
 const axis=id=>{
  const select=element('select'),option=element('option');
  option.value=id;select.append(option);form.append(select);return select;
 };
 const columns=[{id:'x',name:'Temperature',type:'number'},{id:'y',name:'Pressure',type:'integer'},
  {id:'lot',name:'Lot',type:'text'},{id:'date',name:'Date',type:'date'}];
 const calls=[];
 const api={range:request=>new Promise(resolve=>calls.push({request,resolve}))};
 const view=createScatterHoverView(document,field,api,axis('x'),axis('y'));
 const results={worksheetColumns:columns,request:{source:{datasetId:'ds',version:3}},
  result:{alignment:{sourceIndices:Uint32Array.of(4)}}};
 try{
  form.append(view.panel);view.panel.open=true;
  view.load(true,results,{columnId:'lot',digits:1});
  const choose=view.panel.querySelectorAll('.pp-hover-columns input');
  choose[3].click();
  assert.equal(calls.length,2);
  assert.deepEqual(calls[1].request,{datasetId:'ds',version:3,offset:4,limit:1,columnIds:['date','lot','x','y']});
  const cellValues={x:1.2,y:9,lot:'00123',date:19723};
  const reply=({request,resolve},lot)=>resolve({...request,rowIds:['row-five'],columns:request.columnIds.map(id=>({
   column:columns.find(column=>column.id===id),values:[id==='lot'?lot:cellValues[id]],
  }))});
  reply(calls[1],'00123');await Promise.resolve();
  view.panel.querySelector('[aria-label="Move up Date"]').click();
  reply(calls[0],'old value');await Promise.resolve();
  assert.deepEqual([...view.panel.querySelectorAll('dt')].map(node=>node.textContent),['X','Y','Date','Lot']);
  assert.deepEqual([...view.panel.querySelectorAll('dd')].map(node=>node.textContent),['1.2','9.0','2024-01-01','00123']);
  assert.deepEqual(view.capture().hover.columnIds,['date','lot']);
  view.suspend();
  assert.equal(view.panel.querySelectorAll('dd').length,0);
 }finally{view.suspend();dom.window.close();}
});

test('grouped marginal histograms share edges and keep independent per-category counts and box statistics',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {normalizeScatterRequest,scatterRequest}=await import('../pyplot/core/scatterplot.mjs');
 const engine=createWorkerService({portableImportsEnabled:true});
 const dataset=engine('register',{input:{name:'Grouped pairs',source:{kind:'sample'},
  columns:[{name:'X',type:'number'},{name:'Y',type:'number'},{name:'Group',type:'text'}],
  rows:[[0,10,'A'],[2,30,'A'],[1,100,'B'],[4,200,'B'],[2,null,'B']]}});
 const [x,y,category]=dataset.columns.map(column=>column.id);
 const base=scatterRequest(dataset,x,y,category);
 const request=normalizeScatterRequest({...base,options:{...base.options,marginals:{top:true,right:true},
  marginalTypes:{right:'box'},marginalBins:{top:2},marginalDetails:{top:{grouped:true},right:{grouped:true}}}});
 const {result}=await engine('statisticalComputation',request);
 assert.deepEqual(result.marginals.top.groups.map(group=>[group.label,group.count]),[['A',2],['B',2]]);
 assert.deepEqual(result.marginals.top.groups.map(group=>group.plot.bins),[
  [{lower:0,upper:2,count:1},{lower:2,upper:4,count:1}],
  [{lower:0,upper:2,count:1},{lower:2,upper:4,count:1}],
 ]);
 assert.deepEqual(result.marginals.right.groups.map(group=>group.plot.box.median),[20,150]);
 assert.deepEqual(result.marginals.right.groups.map(group=>group.plot.box.mean),[20,150]);
 assert.throws(()=>normalizeScatterRequest({...request,options:{...request.options,categoryColumnId:undefined}}),
  {code:'INVALID_STATISTICAL_REQUEST'});
 const saved={schemaVersion:7,documents:[{id:'grouped',kind:'scatterplot',title:'Grouped marginals',request,graph,policy:'manual'}],
  open:['grouped'],active:'grouped',layout};
 const {blob}=await engine('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:saved}});
 const target=createWorkerService({portableImportsEnabled:true});
 const restored=await target('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(restored.configuration.results,saved);
 assert.deepEqual((await target('statisticalComputation',saved.documents[0].request)).result.marginals,result.marginals);
});

test('all roadmap marginal plots produce finite, bounded traces on the shared measurement axes',async()=>{
 const {MARGINAL_CHOICES}=await import('../pyplot/core/scatter-marginal-options.mjs');
 const {computeScatterMarginal}=await import('../pyplot/core/scatter-marginal-statistics.mjs');
 const {addMarginalHistograms}=await import('../pyplot/core/marginal-histograms.mjs');
 const values=[1,1,2,3,4,5,8,10,12];
 const checkpoint=async()=>{};
 assert.equal(MARGINAL_CHOICES.length,12);
 for(const [type] of MARGINAL_CHOICES){
  const marginal=await computeScatterMarginal(Float64Array.from(values),type,checkpoint,null,{distribution:'uniform',showMean:false});
  const layout={xaxis:{},yaxis:{},template:{layout:{font:{color:'#111111'}}}};
  const traces=addMarginalHistograms(layout,{top:marginal,right:marginal},['#112233','#334455']);
  assert.ok(traces.some(trace=>trace.xaxis==='x'&&trace.yaxis==='y2'),type+' top');
  assert.ok(traces.some(trace=>trace.xaxis==='x2'&&trace.yaxis==='y'),type+' right');
  for(const trace of traces){
   assert.equal(trace.x.length,trace.y.length,type);
   assert.ok(trace.x.length<=1026&&[...trace.x,...trace.y].every(value=>value===null||Number.isFinite(value)),type);
  }
  if(marginal.fit){
   layout.xaxis.range=[-2,16];layout.yaxis.range=[0,20];
   const extended=addMarginalHistograms(layout,{top:marginal,right:marginal},['#112233','#334455']);
   const topFit=extended.find(trace=>trace.name.startsWith('Top')&&trace.name.endsWith('fit'));
   const rightFit=extended.find(trace=>trace.name.startsWith('Right')&&trace.name.endsWith('fit'));
   assert.deepEqual([topFit.x[0],topFit.x.at(-1),rightFit.y[0],rightFit.y.at(-1)],[-2,16,0,20]);
  }
  if(type==='box'||type==='raincloud'){
   assert.ok(Math.abs(marginal.box.mean-46/9)<1e-12);
   assert.equal(traces.filter(trace=>trace.name.endsWith('box mean')&&trace.marker.symbol==='diamond').length,2);
  }
  if(type==='ecdf')assert.deepEqual(marginal.curve.slice(0,3),[[1,0],[1,0],[1,2/9]]);
  if(type==='distribution'){
   assert.equal(marginal.fit.distribution,'uniform');
   assert.ok(marginal.fit.curve.every(([x,height])=>x>=1&&x<=12&&height>0));
  }
 }
 const constant=await computeScatterMarginal(Float64Array.of(1,1,1),'violin',checkpoint);
 assert.deepEqual(constant.marks,[[1,0]]);
});

test('Marginal Plot renders and restores two independent layers per axis',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {normalizeScatterRequest,scatterRequest}=await import('../pyplot/core/scatterplot.mjs');
 const {addMarginalHistograms}=await import('../pyplot/core/marginal-histograms.mjs');
 const engine=createWorkerService({portableImportsEnabled:true});
 const dataset=engine('register',{input:{name:'Layered pairs',source:{kind:'sample'},
  columns:[{name:'X',type:'number'},{name:'Y',type:'number'},{name:'Group',type:'text'}],
  rows:[[0,10,'A'],[2,30,'A'],[1,100,'B'],[4,200,'B'],[2,null,'B']]}});
 const [x,y,category]=dataset.columns.map(column=>column.id);
 const base=scatterRequest(dataset,x,y,category);
 const request=normalizeScatterRequest({...base,options:{...base.options,marginalPlot:true,
  marginals:{top:true,right:true},marginalTypes:{top:'histogram',right:'box'},
  outerMarginals:{marginals:{top:true,right:true},marginalTypes:{top:'kde',right:'ecdf'},marginalDetails:{top:{grouped:true}}}
 }});
 assert.throws(()=>normalizeScatterRequest({...request,options:{...request.options,marginalPlot:false}}),
  {code:'INVALID_STATISTICAL_REQUEST'});
 const {result}=await engine('statisticalComputation',request);
 assert.ok(result.marginals.top.bins.length>0);
 assert.equal(result.marginals.right.box.mean,85);
 assert.deepEqual(result.outerMarginals.top.groups.map(group=>[group.label,group.count,group.plot.type]),
  [['A',2,'kde'],['B',2,'kde']]);
 assert.equal(result.outerMarginals.right.type,'ecdf');
 const secondary={overlaying:'y'};
 const plotLayout={xaxis:{},yaxis:{},yaxis3:secondary,template:{layout:{font:{color:'#111111'}}}};
 const traces=addMarginalHistograms(plotLayout,result.marginals,['#112233','#334455'],true,{},result.outerMarginals);
 for(const [xaxis,yaxis] of [['x','y2'],['x','y4'],['x2','y'],['x3','y']]){
  assert.ok(traces.some(trace=>trace.xaxis===xaxis&&trace.yaxis===yaxis));
 }
 assert.equal(plotLayout.yaxis3,secondary);
 for(const [axis,inner,outer] of [['yaxis','yaxis2','yaxis4'],['xaxis','xaxis2','xaxis3']]){
  assert.ok(plotLayout[axis].domain[1]<plotLayout[inner].domain[0]);
  assert.ok(plotLayout[inner].domain[1]<plotLayout[outer].domain[0]);
 }
 const saved={schemaVersion:10,documents:[{id:'layered',kind:'scatterplot',title:'Marginal Plot',request,graph,policy:'manual'}],
  open:['layered'],active:'layered',layout};
 const {blob}=await engine('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:saved}});
 const target=createWorkerService({portableImportsEnabled:true});
 const restored=await target('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(restored.configuration.results,saved);
 assert.deepEqual((await target('statisticalComputation',request)).result.outerMarginals,result.outerMarginals);
});

test('grouped histograms share exact bins across worksheet layouts and persist counts and display settings',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {resultSeries}=await import('../pyplot/core/result-chart-view.mjs');
 const engine=createWorkerService({portableImportsEnabled:true});
 const register=(columns,rows)=>engine('register',{input:{name:'Histogram fixture',source:{kind:'sample'},columns,rows}});
 const wide=register([{name:'A',type:'number'},{name:'B',type:'number'}],[[0,1],[2,3],[4,null]]);
 const tall=register([{name:'Value',type:'number'},{name:'Group',type:'text'}],
  [[0,'A'],[1,'B'],[2,'A'],[4,'A'],[3,'B'],[null,'B'],[5,null]]);
 const request=(dataset,grouping,options={})=>({schemaVersion:1,method:'histogram',methodVersion:1,
  source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:dataset.columns[0].id},
  options:{bins:2,grouping,...options}});
 const columns=await engine('statisticalComputation',request(wide,{kind:'columns',columnIds:wide.columns.map(c=>c.id)}));
 const categoryRequest=request(tall,{kind:'category',columnId:tall.columns[1].id},{scale:'percent',display:'overlay'});
 const category=await engine('statisticalComputation',categoryRequest);
 const withoutKeys=result=>({...result,groups:result.groups.map(({key,normal,...group})=>group)});
 assert.deepEqual(withoutKeys(columns.result),withoutKeys(category.result));
 assert.deepEqual(category.result.histogram.bins,[{lower:0,upper:2,count:2},{lower:2,upper:4,count:3}]);
 assert.deepEqual(withoutKeys(category.result).groups,[{label:'A',included:3,counts:[1,2]},{label:'B',included:2,counts:[1,1]}]);
 assert.equal(columns.observations.total,6);
 assert.equal(category.observations.excluded.missingGroup,1);
 assert.deepEqual(resultSeries(category).map(series=>series.points.map(point=>point.count)),[[100/3,200/3],[50,50]]);
 assert.deepEqual(resultSeries(columns).map(series=>series.points.map(point=>point.count)),[[1,2],[1,1]]);
 const selected=category.result.groups[1].key;
 const histogramView={mode:'single',columns:2,sharedAxis:false,selected,
  styles:[{key:selected,title:'Night inspection',color:'#1144aa',opacity:.7,ranges:{x:[0,4],y:[0,100]},fit:{method:'normal'}}]};
 const saved={schemaVersion:14,documents:[{id:'group-hist',kind:'reference-histogram',title:'Grouped histogram',
  request:category.request,snapshot:category,graph,histogramView,policy:'manual'}],open:['group-hist'],active:'group-hist',layout};
 const {blob}=await engine('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:saved}});
 const target=createWorkerService({portableImportsEnabled:true});
 const restored=await target('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(restored.configuration.results,saved);
 const damaged=structuredClone(saved);
 damaged.documents[0].snapshot.result.groups[0].counts=[2,1];
 await assert.rejects(engine('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:damaged}}),
  {code:'INVALID_RESULT_CONFIGURATION'});
 await assert.rejects(engine('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:{...saved,schemaVersion:11}}}),
  {code:'INVALID_RESULT_CONFIGURATION'});
 const legacy=structuredClone(saved);
 legacy.schemaVersion=11;
 delete legacy.documents[0].histogramView;
 legacy.documents[0].snapshot.result=withoutKeys(category.result);
 const previous=await engine('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:legacy}});
 assert.ok(previous.blob.size>0);
 const recomputed=await engine('statisticalComputation',{...categoryRequest,selection:{start:1,end:6}});
 assert.equal(recomputed.result.groups[0].label,'B');
 assert.equal(recomputed.result.groups.find(group=>group.label==='B').key,selected);
 const constant=register([{name:'Value',type:'number'},{name:'Code',type:'integer'}],[[2,1],[2,2],[null,3]]);
 const {histogramFit}=await import('../pyplot/core/histogram-group-fit.mjs');
 const normal=category.result.groups[0].normal;
 const histogramBins=category.result.histogram.bins;
 const {x,values}=histogramFit({...category.result.groups[0],fit:{method:'normal'}},histogramBins,'percent');
 const maximum=Math.max(...values);
 assert.equal(x[values.indexOf(maximum)],normal.mean);
 const width=(histogramBins.at(-1).upper-histogramBins[0].lower)/histogramBins.length;
 assert.ok(Math.abs(maximum-100*width/(normal.deviation*Math.sqrt(2*Math.PI)))<1e-10);
 const oneBin=await engine('statisticalComputation',request(constant,{kind:'category',columnId:constant.columns[1].id}));
 assert.deepEqual(oneBin.result.histogram,{method:'constant',bins:[{lower:2,upper:2,count:2}]});
 assert.deepEqual(oneBin.result.groups.map(group=>group.counts),[[1],[1],[0]]);
 const tooMany=register([{name:'Value',type:'number'},{name:'Code',type:'integer'}],
  Array.from({length:13},(_,i)=>[i,i]));
 await assert.rejects(engine('statisticalComputation',request(tooMany,{kind:'category',columnId:tooMany.columns[1].id})),
  {code:'STATISTICAL_RESOURCE_LIMIT'});
 const mixedUnits=register([{name:'Length',type:'number',unit:'mm'},{name:'Weight',type:'number',unit:'kg'}],[[1,2]]);
 await assert.rejects(engine('statisticalComputation',request(mixedUnits,{kind:'columns',columnIds:mixedUnits.columns.map(c=>c.id)})),
  {code:'INVALID_STATISTICAL_MEASUREMENT'});
});

test('scatter group panels keep row identity, uncertainty, tooltips and both marginal layers isolated',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {normalizeScatterRequest,scatterRequest}=await import('../pyplot/core/scatterplot.mjs');
 const {scatterGroups}=await import('../pyplot/core/result-group-options.mjs');
 const engine=createWorkerService({portableImportsEnabled:true});
 const dataset=engine('register',{input:{name:'Group panels',source:{kind:'sample'},
  columns:[{name:'X',type:'number'},{name:'Y',type:'number'},{name:'Group',type:'text'},
   {name:'Y2',type:'number'},{name:'Error',type:'number'}],
  rows:[[0,10,'A',12,1],[1,100,'B',102,2],[2,30,'A',32,3],[4,200,'B',202,4],[5,null,'C',300,5]]}});
 const [x,y,group,y2,error]=dataset.columns.map(column=>column.id);
 const base=scatterRequest(dataset,x,y,group);
 const request=normalizeScatterRequest({...base,options:{...base.options,secondaryYColumnId:y2,linearFit:'all',
  errors:{y:{plus:error,minus:null}},hover:{columnIds:[group]},marginalPlot:true,
  marginals:{top:true,right:true},marginalTypes:{right:'box'},
  outerMarginals:{marginals:{top:true,right:true},marginalTypes:{top:'rug',right:'ecdf'}}}});
 const normal=await engine('statisticalComputation',request);
 assert.equal(normal.result.groupPanels,undefined);
 const grouped=await engine('statisticalComputation',{...request,options:{...request.options,groupPanels:true}});
 const [a,b,c]=grouped.result.groupPanels;
 const independent=await engine('statisticalComputation',{...request,options:{...request.options,groupPanels:true,groupFits:[
  {key:a.key,fit:{method:'moving-average',window:2}},{key:b.key,fit:{method:'none'}}]}});
 assert.deepEqual(Array.from(independent.result.groupPanels[0].fits[0].y),[20]);
 assert.equal(independent.result.groupPanels[1].fits,undefined);
 assert.deepEqual([a,b,c].map(panel=>panel.label),['A','B','C']);
 assert.deepEqual([a,b,c].map(panel=>Array.from(panel.alignment.sourceIndices)),[[0,2],[1,3],[]]);
 assert.deepEqual(Array.from(c.secondary.alignment.sourceIndices),[4]);
 assert.deepEqual(Array.from(a.errors.y.plus),[1,3]);
 assert.deepEqual(a.hover.fields[0].values,['A','A']);
 assert.equal(b.marginals.right.box.mean,150);
 assert.deepEqual(a.outerMarginals.top.marks.map(point=>point[0]),[0,2]);
 assert.equal(b.outerMarginals.right.curve.at(-1)[0],200);
 assert.ok(Math.abs(a.fits[0].slope-10)<1e-12);
 assert.deepEqual(scatterGroups(grouped).map(group=>group.key),[a.key,b.key,c.key]);
 const scatterGroupView={mode:'single',columns:2,sharedAxis:true,selected:b.key,
  styles:[{key:b.key,title:'B plot',color:'#1144aa',opacity:.8,symbol:'diamond',markerColor:'#2144aa',markerSize:12,
   lineColor:'#993311',lineWidth:3,dash:'dot',draw:'lines+markers',ranges:{x:[0,3],y:[20,300]},fit:{method:'none'}}]};
 const saved={schemaVersion:14,documents:[{id:'scatter-panels',kind:'scatterplot',title:'Group panels',
  request,graph,policy:'manual',scatterGroupView}],open:['scatter-panels'],active:'scatter-panels',layout};
 const {blob}=await engine('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:saved}});
 const restored=await createWorkerService({portableImportsEnabled:true})('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(restored.configuration.results,saved);
});


test('legend titles use the worksheet columns that define the grouped series',async()=>{
 const {legendSourceTitle}=await import('../pyplot/core/chart-legend-source.mjs');
 const {plotlyLegendOptions,svgLegendSpace}=await import('../pyplot/core/adaptive-chart-format.mjs');
 const columns=[{id:'c1',name:'Shift'},{id:'c2',name:'Product & Grade'},{id:'c3',name:'Operator <A>'}];
 assert.equal(legendSourceTitle('box-histogram',{categoryColumnId:'c1'},columns),'Shift');
 assert.equal(legendSourceTitle('box-plot',{categoryColumnId:'c1',subgroupColumnId:'c2'},columns),'Product & Grade');
 assert.equal(legendSourceTitle('box-plot',{groupingColumnIds:['c1','c3']},columns),'Shift › Operator <A>');
 assert.equal(legendSourceTitle('scatter-3d',{category:'c1',subgroup:'c2'},columns),'Shift › Product & Grade');
 assert.equal(legendSourceTitle('bar-chart',{category:'c1',thenBy:'c2',series:'c3'},columns),'Operator <A>');
 assert.equal(legendSourceTitle('pareto',{category:'c1',comparison:{columnId:'c2'}},columns),'Product & Grade');
 assert.equal(legendSourceTitle('reference-histogram',{grouping:{kind:'category',columnId:'c1'}},columns),'Shift');
 assert.equal(legendSourceTitle('density-plot',{layout:'columns',columnIds:['c1','c2']},columns),'Worksheet columns');
 assert.equal(legendSourceTitle('scatterplot',{categoryColumnId:'unknown'},columns),'');
 const graph={legendTitle:'Product & Grade › Operator <A>'};
 assert.equal(plotlyLegendOptions(graph,700,[{name:'Day'}]).title.text,'Product &amp; Grade › Operator &lt;A&gt;');
 assert.equal(svgLegendSpace(graph,600,3).bottom-svgLegendSpace({},600,3).bottom,21);
});

test('chart tools share the result action row and follow the chart into full screen and Graph Options',async t=>{
 const [{createWorkerService},{createResultWorkspaceView}]=await Promise.all([
  import('../pyplot/core/worker-service.mjs'),import('../pyplot/core/result-workspace-view.mjs'),
 ]);
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Measurement',source:{kind:'sample'},columns:[{name:'Diameter',type:'number'}],rows:[[1],[2],[3]]}});
 const snapshot=await worker('statisticalComputation',{schemaVersion:1,method:'histogram',methodVersion:1,source:{datasetId:dataset.id,version:1,
  datasetSchemaVersion:dataset.schemaVersion,columnId:dataset.columns[0].id},options:{bins:2}});
 const {window}=new JSDOM('<main></main><aside></aside>',{url:'https://pyplot.invalid/'});t.after(()=>window.close());
 const {document}=window,root=document.querySelector('main');
 let fullscreen=null,view;
 Object.defineProperty(document,'fullscreenElement',{get:()=>fullscreen});
 view=createResultWorkspaceView({document,root,navigator:document.querySelector('aside'),reveal(){view.visible(true);},changed(){},
  editProfile(){},getOwner:()=>null,renderProfile(){},api:{}});
 view.show(true);
 view.restore({schemaVersion:2,documents:[{id:'hist-1',title:'Reference',kind:'reference-histogram',request:snapshot.request,
  policy:'manual',graph,snapshot}],open:['hist-1'],active:'hist-1',layout});
 await tick();
 const actions=root.querySelector('.pp-result-actions'),main=root.querySelector('.pp-result-layout > div');
 const size=root.querySelector('.pp-chart-size-options'),axes=root.querySelector('.pp-chart-axis-options');
 const maximize=[...root.querySelectorAll('button')].find(button=>button.textContent==='Maximize chart');
 const place=host=>[size,axes,maximize].map(item=>host.contains(item));
 assert.deepEqual(place(actions),[true,true,true]);
 fullscreen=main;document.dispatchEvent(new window.Event('fullscreenchange'));
 assert.deepEqual(place(main),[true,true,true]);
 assert.equal(maximize.textContent,'Restore chart');
 fullscreen=null;document.dispatchEvent(new window.Event('fullscreenchange'));
 assert.deepEqual(place(actions),[true,true,true]);
 const inspect=root.querySelector('#pp-format-active-result');
 inspect.click();await tick();
 assert.deepEqual(place(root.querySelector('#pp-result-inspector')),[true,true,false]);
 inspect.click();await tick();
 assert.deepEqual(place(actions),[true,true,true]);
 assert.equal(size.nextElementSibling,axes);
 assert.equal(axes.nextElementSibling,maximize);
});

test('the navigator lists each result once, under Analyses or Graphs, with counts and a kept focus',async t=>{
 const {createResultWorkspaceView}=await import('../pyplot/core/result-workspace-view.mjs');
 const {window}=new JSDOM('<main></main><nav id="a"></nav><nav id="g"></nav>',{url:'https://pyplot.invalid/'});t.after(()=>window.close());
 const {document}=window,root=document.querySelector('main');
 const analyses=document.getElementById('a'),graphs=document.getElementById('g');
 const source={datasetId:'data-1',version:1};
 const kinds={overview:['profile'],capability:['capability'],imr:['i-mr'],xbar:['xbar-r'],cchart:['c-chart'],uchart:['u-chart'],
  model:['quantile-model'],line:['scatterplot',{regression:{}}],quantile:['scatterplot',{quantileRegression:{}}],
  scatter:['scatterplot'],fusion:['scatterplot',{fusion:{},regression:{}}],box:['boxplot'],pareto:['pareto'],histogram:['reference-histogram']};
 const expected={analyses:['overview','capability','imr','xbar','cchart','uchart','model','line','quantile'],
  graphs:['scatter','fusion','box','pareto','histogram']};
 let view,counts;
 view=createResultWorkspaceView({document,root,navigator:analyses,graphNavigator:graphs,showResultCounts:value=>{counts=value;},
  reveal(){},changed(){},editProfile(){},getOwner:()=>null,renderProfile(){},api:{}});
 view.show(true);
 view.restore({schemaVersion:2,documents:Object.entries(kinds).map(([id,[kind,options={}]])=>
  ({id,title:id,kind,request:{method:kind,...(kind==='profile'?source:{source}),options},policy:'manual',graph})),open:[],active:null,layout});
 const listed=host=>[...host.querySelectorAll('[data-result]')].map(item=>item.dataset.result);
 assert.deepEqual(listed(analyses),expected.analyses);
 assert.deepEqual(listed(graphs),expected.graphs);
 assert.deepEqual(counts,{analyses:9,graphs:5});
 graphs.querySelector('[data-result="box"]').focus();
 view.datasets({datasets:[{id:'data-1',version:1}]});
 assert.equal(document.activeElement.dataset.result,'box');
 view.datasets({datasets:[]});
 assert.deepEqual(counts,{analyses:0,graphs:0});
});

// The name is kept because CI matches tests by name. Removing no longer asks for a yes: it can be undone instead.
test('the × beside a navigator entry removes that result from the project after a yes',async t=>{
 const {createResultWorkspaceView}=await import('../pyplot/core/result-workspace-view.mjs');
 const {window}=new JSDOM('<main></main><nav id="a"></nav><nav id="g"></nav>',{url:'https://pyplot.invalid/'});t.after(()=>window.close());
 const {document}=window,root=document.querySelector('main');
 const analyses=document.getElementById('a'),graphs=document.getElementById('g');
 let view,counts,edits=0,fallback=0;
 window.confirm=()=>assert.fail('removing asks nothing, because it can be undone');
 const removedHosts=Object.fromEntries(['group','heading','list','notice'].map(key=>[key,document.body.appendChild(document.createElement('div'))]));
 view=createResultWorkspaceView({document,root,removedHosts,navigator:analyses,graphNavigator:graphs,showResultCounts:value=>{counts=value;},
  reveal(){},changed(){edits++;},focusFallback(){fallback++;},editProfile(){},getOwner:()=>null,renderProfile(){},api:{}});
 view.show(true);
 const make=(id,kind)=>({id,title:id+' title',kind,request:{method:kind,source:{datasetId:'data-1',version:1},options:{}},policy:'manual',graph});
 view.restore({schemaVersion:2,documents:[make('cap','capability'),make('box','pareto'),make('bar','bar-chart')],open:['cap','box'],active:null,layout});
 const cross=id=>document.querySelector('[data-remove="'+id+'"]');
 const press=id=>{cross(id).focus();cross(id).click();};
 const saved=()=>{const {documents,open}=view.capture(layout);return [documents.map(item=>item.id),open];};
 assert.equal(cross('cap').getAttribute('aria-label'),'Remove cap title');
 press('box');
 assert.deepEqual(saved(),[['cap','bar'],['cap']]);
 assert.deepEqual(counts,{analyses:1,graphs:1});
 assert.equal(document.activeElement.dataset.result,'bar');
 assert.ok(edits>0);
 // A result whose tab is closed can be removed too.
 edits=0;press('bar');
 assert.deepEqual(saved(),[['cap'],['cap']]);
 assert.ok(edits>0);
 press('cap');
 assert.deepEqual(saved(),[[],[]]);
 assert.deepEqual(counts,{analyses:0,graphs:0});
 assert.ok(fallback>0);
 // The message undoes the last removal, and the list keeps the others. Each result returns to its place, tab included.
 const act=(host,label)=>host.querySelector('[aria-label="'+label+'"]').click();
 const {group,heading,list,notice}=removedHosts;
 assert.equal(heading.textContent,'Removed (3)');
 assert.match(notice.textContent,/^Removed "cap title"\./);
 edits=0;act(notice,'Undo removing cap title');
 assert.deepEqual(saved(),[['cap'],['cap']]);
 assert.ok(edits>0);
 assert.equal(notice.hidden,true);
 act(list,'Restore bar title');act(list,'Restore box title');
 assert.deepEqual(saved()[0],['cap','box','bar']);
 assert.deepEqual(counts,{analyses:1,graphs:2});
 assert.equal(group.hidden,true);
 // A result cannot return without its worksheet, nor into another project.
 press('bar');view.datasets({datasets:[{id:'data-1',version:1}]});
 assert.equal(heading.textContent,'Removed (1)');
 view.datasets({datasets:[{id:'data-2',version:1}]});
 assert.equal(group.hidden,true);
 view.restore({schemaVersion:2,documents:[make('cap','capability')],open:[],active:null,layout});
 press('cap');view.restore({schemaVersion:2,documents:[],open:[],active:null,layout});
 assert.equal(group.hidden,true);assert.equal(notice.hidden,true);
});

test('a full project keeps a removed result until there is room',async()=>{
 const {createRemovedResults}=await import('../pyplot/core/removed-results.mjs');
 const {window}=new JSDOM('');const {document}=window;
 const hosts=Object.fromEntries(['group','heading','list','notice'].map(key=>[key,document.createElement('div')]));
 let answer='A project holds up to 12 results.';
 const removed=createRemovedResults({document,hosts,restore:()=>answer});
 for(const title of ['one','two','three'])removed.add({title},2);
 assert.deepEqual([...hosts.list.querySelectorAll('span')].map(item=>item.textContent),['three','two']);
 hosts.notice.querySelector('button').click();
 assert.match(hosts.notice.textContent,/^A project holds/);
 assert.equal(hosts.list.children.length,2);
 answer=true;hosts.list.querySelector('button').click();
 assert.equal(hosts.list.children.length,1);
 removed.clear();window.close();
});

test('result tabs name the analysis, leave out the worksheet name and stay distinct',async t=>{
 const {createResultWorkspaceView}=await import('../pyplot/core/result-workspace-view.mjs');
 const {window}=new JSDOM('<main></main><aside></aside>',{url:'https://pyplot.invalid/'});t.after(()=>window.close());
 const {document}=window,root=document.querySelector('main');
 const datasets=[{id:'data-1',version:1,name:'heat.csv'},{id:'data-2',version:1,name:'pipe · lab.csv'}];
 let view;
 view=createResultWorkspaceView({document,root,navigator:document.querySelector('aside'),reveal(){},changed(){},
  editProfile(){},getOwner:()=>null,renderProfile(){},api:{async statisticalComputation(){throw Error('Not needed');}}});
 view.show(true);
 const labels=(...items)=>{
  const documents=items.map(([title,kind='capability',datasetId='data-1'],index)=>({id:'r'+index,title,kind,
   request:{method:kind,source:{datasetId,version:1},options:{}},policy:'manual',graph}));
  view.restore({schemaVersion:2,documents,open:documents.map(({id})=>id),active:null,layout});
  view.datasets({datasets});
  const tabs=[...root.querySelectorAll('[role=tab]')];
  tabs.forEach((tab,index)=>assert.equal(tab.title.split('\n')[0],items[index][0]));
  return tabs.map(tab=>tab.textContent);
 };
 assert.deepEqual(labels(['Capability Analysis · Diameter (mm)'],['heat.csv · Diameter (mm) histogram','reference-histogram'],
  ['Bar Chart · heat.csv','bar-chart'],['Bar Chart · pipe · lab.csv','pareto','data-2'],['Line 2 · morning shift'],['Scatterplot · Y vs X','scatterplot']),
 ['Capability Analysis · Diameter (mm)','Diameter (mm) histogram','Bar Chart · heat.csv','Bar Chart · pipe · lab.csv','Line 2 · morning shift','Scatterplot · Y vs X']);
 // Redrawing the strip scrolls it so the open tab's right edge, 90px out of view here, is back in view.
 const strip=root.querySelector('[role=tablist]');
 window.HTMLElement.prototype.getBoundingClientRect=function(){return {left:0,top:0,width:0,height:0,bottom:0,right:this===strip?300:390};};
 view.restore({schemaVersion:2,documents:[{id:'open',title:'Capability Analysis · X',kind:'capability',
  request:{method:'capability',source:{datasetId:'data-1',version:1},options:{}},policy:'manual',graph}],open:['open'],active:'open',layout});
 assert.equal(strip.scrollLeft,90);
 assert.deepEqual(labels(['Bar Chart · heat.csv','bar-chart'],['Pareto Chart · pipe · lab.csv','pareto','data-2']),['Bar Chart','Pareto Chart']);
 assert.deepEqual(labels(['Bar Chart · heat.csv','bar-chart'],['Bar Chart · heat.csv','bar-chart']),['Bar Chart · run 1','Bar Chart · run 2']);
});
