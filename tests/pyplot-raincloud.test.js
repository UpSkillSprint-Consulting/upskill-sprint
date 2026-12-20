const assert=require('node:assert/strict');
const {test}=require('node:test');

test('Raincloud preserves paired subjects, gaps, subgroup summaries, and saved settings',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {raincloudFigure}=await import('../pyplot/core/raincloud-render.mjs');
 const {createPlotlyThemeTemplate}=await import('../pyplot/core/plotly-theme-adapter.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {RAINCLOUD_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const worker=createWorkerService();
 const columns=[{name:'Score',type:'number'},{name:'Condition',type:'text'},{name:'Group',type:'text'},{name:'Subject',type:'text'}];
 const rows=[[8,'Post','A','01'],[1,'Pre','A','01'],[4,'Mid','A','01'],[2,'Pre','A','02'],[7,'Post','A','02'],
  [6,'Mid','B','01'],[3,'Pre','B','01'],[9,'Post','B','01'],[4,'Pre','B','02'],[7,'Mid','B','02'],[10,'Post','B','02']];
 const dataset=worker('register',{input:{name:'Repeated measurements',source:{kind:'sample'},columns,rows}});
 const [columnId,categoryColumnId,subgroupColumnId,subjectColumnId]=dataset.columns.map(column=>column.id);
 const source={datasetId:dataset.id,version:1,datasetSchemaVersion:dataset.schemaVersion,columnId};
 const run=options=>worker('statisticalComputation',{schemaVersion:1,method:'raincloud',methodVersion:1,source,options});
 const grouping={layout:'category',categoryColumnId,subgroupColumnId};
 const {result:{levels}}=await run({...grouping,listGroups:true});
 const groupKeys=['Pre','Mid','Post'].map(label=>levels.find(level=>level.label===label).key);
 const options={...grouping,groupKeys,raincloud:{preset:'paired',connector:'both',subjectColumnId,bandwidth:.4}};
 const data=await run(options);
 assert.deepEqual(data.result.stages,groupKeys);
 assert.deepEqual(data.result.paths.map(path=>path.points.map(point=>point?.value??null)),
  [[1,4,8],[2,null,7],[3,6,9],[4,7,10]]);
 assert.deepEqual(data.result.changeSummary.map(({n,mean,median})=>[n,mean,median]),[[1,3,3],[1,4,4],[2,3,3],[2,3,3]]);
 const full=await run({...options,raincloudRead:{kind:'full'}});
 assert.equal(full.result.csv.join('').trim().split('\r\n').length,rows.length+1);
 assert.match(full.result.csv.join(''),/"Post","A","01",1,8/);
 const found=await run({...options,raincloudRead:{kind:'subjects',query:'02'}});
 assert.deepEqual(found.result.matches.map(subject=>subject.points.map(point=>point?.value??null)),[[2,null,7],[4,7,10]]);
 assert.ok(data.result.boxes.filter(box=>box.n>1).every(box=>Math.abs(box.curve.bandwidth-.4)<1e-12));
 const template=createPlotlyThemeTemplate('ocean-analytics',{});
 const figure=raincloudFigure(data,template,String);
 assert.ok(figure.csvEntries.some(item=>item.csv.includes('"Connector endpoint"')));
 assert.ok(figure.traces.some(trace=>trace.name==='Subject'&&trace.y.includes(null)&&trace.connectgaps===false));
 assert.ok(figure.traces.some(trace=>trace.name==='Mean'&&trace.mode==='lines+markers'));
 assert.deepEqual(figure.axes.x.ticktext,['Pre','Mid','Post']);
 const restricted=await run({...options,raincloud:{...options.raincloud,scope:'complete'}});
 assert.equal(restricted.result.paths.length,3);
 assert.equal(restricted.observations.excluded.incompletePair,2);
 const saved={schemaVersion:RAINCLOUD_WORKSPACE_VERSION,open:['rain-1'],active:'rain-1',
  layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'rain-1',kind:'raincloud',title:'Raincloud Plot',request:data.request,policy:'manual',graph:defaultGraphOptions()}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:saved}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const replay=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(await restored('statisticalComputation',replay.configuration.results.documents[0].request),data);
 await assert.rejects(worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{
  results:{...saved,documents:[{...saved.documents[0],request:full.request}]}}}),{code:'INVALID_RESULT_CONFIGURATION'});
});

test('Raincloud display densities change sampled marks and paths without changing statistics or full lookup',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Dense subjects',source:{kind:'sample'},
  columns:[{name:'Pre',type:'number'},{name:'Post',type:'number'}],rows:Array.from({length:600},(_,i)=>[i,i+2])}});
 const [columnId,post]=dataset.columns.map(column=>column.id);
 const source={datasetId:dataset.id,version:1,datasetSchemaVersion:dataset.schemaVersion,columnId};
 const run=(density,raincloudRead)=>worker('statisticalComputation',{schemaVersion:1,method:'raincloud',methodVersion:1,source,
  options:{columnIds:[columnId,post],raincloud:{preset:'paired',cloud:false,pointDensity:density,connectorDensity:density},
   ...(raincloudRead?{raincloudRead}:{})}});
 const [light,auto,full]=await Promise.all(['light','auto','full'].map(density=>run(density)));
 assert.deepEqual([light,auto,full].map(data=>data.result.boxes[0].marks.length),[60,120,500]);
 assert.deepEqual([light,auto,full].map(data=>data.result.paths.length),[45,90,420]);
 assert.deepEqual(light.result.changeSummary,full.result.changeSummary);
 assert.deepEqual((await run('light',{kind:'subjects',query:'600'})).result.matches[0].points.map(point=>point.value),[599,601]);
 assert.equal((await run('light',{kind:'full'})).result.csv.join('').trim().split('\r\n').length,1201);
});

test('Raincloud supports wide paired data and both reference layouts, with duplicate ID validation',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {raincloudFigure}=await import('../pyplot/core/raincloud-render.mjs');
 const {createPlotlyThemeTemplate}=await import('../pyplot/core/plotly-theme-adapter.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Wide',source:{kind:'sample'},
  columns:[{name:'Pre',type:'number'},{name:'Post',type:'number'},{name:'Condition',type:'text'},{name:'Subject',type:'text'}],
  rows:[[1,10,'A','same'],[2,9,'A','same'],[3,null,'B','other'],[2,8,'B','third']]}});
 const [columnId,post,categoryColumnId,subjectColumnId]=dataset.columns.map(column=>column.id);
 const source={datasetId:dataset.id,version:1,datasetSchemaVersion:dataset.schemaVersion,columnId};
 const run=options=>worker('statisticalComputation',{schemaVersion:1,method:'raincloud',methodVersion:1,source,options});
 const paired=await run({columnIds:[columnId,post],raincloud:{preset:'paired'}});
 assert.deepEqual(paired.result.paths.map(path=>path.points.map(point=>point.value)),[[1,10],[2,9],[2,8]]);
 const template=createPlotlyThemeTemplate('ocean-analytics',{});
 for(const preset of ['vertical','horizontal','compact','means']){
  const data=await run({columnIds:[columnId,post],raincloud:{preset}});
  const figure=raincloudFigure(data,template,String);
  assert.equal(figure.horizontal,preset==='horizontal');
  assert.ok(figure.traces.some(trace=>trace.fill==='toself'));
  assert.equal(figure.traces.some(trace=>trace.marker?.opacity!==undefined),preset!=='compact');
 }
 await assert.rejects(run({layout:'category',categoryColumnId,raincloud:{preset:'paired',subjectColumnId}}),/Duplicate Subject ID/);
 await assert.rejects(run({layout:'category',categoryColumnId,raincloud:{preset:'paired'}}),/Subject ID/);
});

test('Raincloud panel grids share measurement bounds and repeat reference guides',async()=>{
 const {raincloudPanels}=await import('../pyplot/core/raincloud-render.mjs');
 const figure={panels:['Control','Treatment'],horizontal:true,measurementExtent:{low:-2,high:8}};
 const base={xaxis:{type:'linear'},yaxis:{range:[1,-1]},
  shapes:[{type:'line',xref:'x',yref:'y domain',x0:-1,x1:-1}],
  annotations:[{xref:'x',yref:'y domain',x:-1,y:1,text:'Minimum'}]};
 const grid=raincloudPanels(figure,base,{formatting:{adaptive:{panelAxes:'shared'}}},String,800);
 assert.deepEqual(grid.xaxis.range,[-2.5,8.5]);
 assert.deepEqual(grid.xaxis2.range,grid.xaxis.range);
 assert.equal(grid.xaxis2.autorange,false);
 assert.deepEqual(grid.shapes.map(({xref,yref})=>[xref,yref]),[['x','y domain'],['x2','y2 domain']]);
 assert.equal(grid.annotations.find(annotation=>annotation.xref==='x2').text,'Minimum');
 const independent=raincloudPanels(figure,base,{formatting:{adaptive:{panelAxes:'independent'}}},String,450);
 assert.equal(independent.xaxis2.range,undefined);
 assert.deepEqual(independent.xaxis2.domain,independent.xaxis.domain);
 assert.ok(independent.yaxis2.domain[1]<independent.yaxis.domain[0]);
});
