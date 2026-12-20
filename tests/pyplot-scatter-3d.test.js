const assert=require('node:assert/strict');
const {test}=require('node:test');

test('spatial scatter keeps exact source rows, common plane coordinates, full fits and saved formatting',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {scatter3dFigure,scatterBubbleDiameter}=await import('../pyplot/core/scatter-3d-figure.mjs');
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {SCATTER_3D_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Tools',source:{kind:'sample'},columns:[
  ...['X','Y','Z','Size','Color'].map(name=>({name,type:'number'})),{name:'Group',type:'text'},{name:'Subgroup',type:'text'},
  {name:'Note',type:'text'},
 ],rows:[[1,3,12,1,10,'A','North','one'],[2,5,11,4,20,'A','North','two'],[3,7,10,9,30,'A','North','three'],
  [4,9,9,16,40,'B','South','four'],[5,11,8,0,30,'B','South','five'],[6,13,7,-1,50,'B','South','bad size'],
  [7,15,null,2,30,'B','South','bad coordinate']] }});
 const [x,y,z,size,color,category,subgroup,note]=dataset.columns.map(column=>column.id);
 const source={datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:x};
 const request={schemaVersion:1,method:'scatter-3d',methodVersion:1,source,
  options:{x,y,z,size,color,category,subgroup,hover:[note,category],fit:'both'}};
 const result=await worker('statisticalComputation',request);
 assert.deepEqual(result.observations,{total:7,included:5,excluded:{coordinates:1,encoding:1}});
 assert.ok(Math.abs(result.result.fits.xy.pooled.slope-2)<1e-12);
 assert.equal(result.result.fits.xy.pooled.intervals.prediction.x,undefined);
 assert.equal(result.result.fits.xy.pooled.intervals.prediction.upper.length,81);
 const [a,b]=result.result.groups;
 const graph={...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),axisBounds:{z:[7,13]},scatter3d:{
  view:'linked',projection:'orthographic',wallXY:true,guideZ:9,group:b.key,groups:[{key:b.key,fill:'#123456',opacity:.6}],
  camera:{eye:{x:2,y:2,z:1}},fitScope:'group',equation:true,rSquared:true,
 }}};
 const scene=scatter3dFigure(result,graph,{view:'3d',selected:new Set([4])});
 assert.equal(scene.layout.scene.camera.projection.type,'orthographic');
 assert.deepEqual(scene.layout.scene.zaxis.range,[7,13]);
 const wallTraces=scene.traces.filter(trace=>trace.meta?.wall==='XY');
 assert.equal(wallTraces.length,2);
 assert.ok(wallTraces.every(trace=>trace.z.every(value=>value===7)));
 assert.equal(scene.traces.find(trace=>trace.type==='surface').z[0][0],9);
 const plane=scatter3dFigure(result,graph,{view:'xz',groupKey:a.key,selected:new Set([2])});
 const marks=plane.traces.find(trace=>trace.meta?.rows);
 assert.deepEqual(marks.y,[12,11,10]);
 assert.match(marks.customdata[1][1],/Note: two/);
 assert.deepEqual(plane.traces.at(-1).y,[11]);
 assert.equal(scatterBubbleDiameter(25,100,{minSize:0,maxSize:20,sizeScale:'area'}),10);
 const bubble=await worker('statisticalComputation',{...request,options:{mode:'bubble',x,y,z:null,size}});
 assert.equal(bubble.result.points.length,6);
 assert.equal(bubble.result.columns.z,undefined);
 assert.equal((await worker('statisticalComputation',{...request,options:{...request.options,rowPage:0}})).result.rows.length,5);
 const configuration={schemaVersion:SCATTER_3D_WORKSPACE_VERSION,documents:[{id:'space-chart',kind:'scatter-3d',
  title:'Tools',request:result.request,policy:'manual',graph,showDataSummary:true}],open:['space-chart'],active:'space-chart',
  layout:{navigator:24,results:55,navigatorCollapsed:false,worksheetCollapsed:false}};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:configuration}});
 const target=createWorkerService({portableImportsEnabled:true});
 const imported=await target('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.equal(imported.configuration.results.documents[0].graph.formatting.scatter3d.camera.eye.x,2);
 assert.deepEqual(await target('statisticalComputation',result.request),result);
});

test('plane eligibility, group fit traces, manual guides, and bubble encodings agree with the chart',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {scatter3dFigure}=await import('../pyplot/core/scatter-3d-figure.mjs');
 const {scatter3dCsvHeader,scatter3dCsvRows}=await import('../pyplot/core/scatter-3d-render.mjs');
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const worker=createWorkerService();
 const rows=[[1,2,-1,2,4,.3,'A'],[2,3,2,20,6,.4,'A'],[3,6,3,60,9,.5,'A'],[4,7,4,90,11,.6,'A'],
  [5,8,5,18,6,.1,'B'],[6,11,12,30,7,.2,'B'],[7,13,15,45,8,.3,'B'],[8,14,18,92,4,.3,'B']];
 const ds=worker('register',{input:{name:'Spatial audit',source:{kind:'sample'},rows,columns:[
  ...['X','Y','Z','Size','Color','Error'].map(name=>({name,type:'number'})),{name:'Group',type:'text'},
 ]}});
 const [x,y,z,size,color,errorX,category]=ds.columns.map(column=>column.id);
 const request={schemaVersion:1,method:'scatter-3d',methodVersion:1,
  source:{datasetId:ds.id,version:ds.version,datasetSchemaVersion:ds.schemaVersion,columnId:x},
  options:{x,y,z,size,color,category,errorX,fit:'both',confidenceLevel:.9}};
 const data=await worker('statisticalComputation',request);
 const [a,b]=data.result.groups;
 assert.equal(data.result.fits.xy.pooled.intervalLevel,.9);
 const graph={...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),axisBounds:{y:[0,20],z:[1,20]},
  adaptive:{panelAxes:'independent'},scatter3d:{scaleZ:'log',wallXY:true,guideX:2,fitScope:'group',colorMin:0,colorMax:15,
   guides:[{axis:'x',value:5,label:'Target',color:'#ab1234'}],
   groups:[{key:a.key,fitColor:'#123abc',fitBands:'line',bubbleScale:1.3,bounds:{x:[0,5]}},{key:b.key,fitVisible:false}]}}};
 const xy=scatter3dFigure(data,graph,{view:'xy'});
 assert.equal(xy.eligible.length,8);
 const fit=xy.traces.find(trace=>trace.mode==='lines');
 assert.equal(fit.legendgroup,a.key);
 assert.equal(fit.line.color,'#123abc');
 assert.equal(xy.traces.filter(trace=>trace.mode==='lines').length,1);
 assert.equal(xy.layout.shapes.length,2);
 const aPoints=xy.traces.find(trace=>trace.legendgroup===a.key&&trace.meta?.rows);
 assert.equal(aPoints.marker.cmin,0);
 assert.deepEqual(aPoints.error_x.array,[.3,.4,.5,.6]);
 const comparison=scatter3dFigure(data,{...graph,formatting:{...graph.formatting,scatter3d:{}}},{view:'xy'}).traces
  .find(trace=>trace.legendgroup===a.key&&trace.meta?.rows);
 assert.ok(aPoints.marker.size[0]>comparison.marker.size[0]);
 const xz=scatter3dFigure(data,graph,{view:'xz',groupKey:a.key,planeRanges:{x:[1,3]}});
 assert.deepEqual(xz.eligible.map(point=>point.row),[2,3,4]);
 assert.deepEqual(xz.layout.xaxis.range,[1,3]);
 assert.deepEqual(xz.resetAxes.x.range,[0,5]);
 const scene=scatter3dFigure(data,graph,{view:'3d'});
 const guide=scene.traces.find(trace=>trace.type==='surface');
 assert.deepEqual(guide.y,[[0,20],[0,20]]);
 assert.ok(guide.z.flat().every(value=>value>=1&&value<=20.00000001));
 assert.ok(scene.traces.find(trace=>trace.meta?.wall==='XY').z.every(value=>value===1));
 assert.match(scatter3dCsvHeader(data),/Error/);
 assert.match(scatter3dCsvRows(data,[xy.eligible[0]])[0],/,0\.3\r\n$/u);
});

test('composite exports preserve the continuous color key when including a group legend',async()=>{
 const {JSDOM}=require('jsdom');
 const {customizeChartImage,svgDataUrl}=await import('../pyplot/core/chart-image-export.mjs');
 const {window}=new JSDOM();
 window.fetch=fetch;
 const {document}=window,parser=new window.DOMParser();
 const parse=text=>parser.parseFromString(text,'image/svg+xml');
 const panel=parse('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="240"><g class="legend"/><g class="colorbar"/></svg>').documentElement;
 const composite=parse('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="480"><rect data-chart-paper=""/><image/></svg>').documentElement;
 composite.querySelector('image').setAttribute('href',svgDataUrl(document,panel));
 const source=svgDataUrl(document,composite);
 const include=await customizeChartImage(document,source,'svg',{exportLegend:'include',exportBackground:'transparent'},
  [],[['Day','#123abc']],{keepColorScale:true});
 const exported=parse(await fetch(include).then(response=>response.text()));
 const child=parse(await fetch(exported.querySelector('image').getAttribute('href')).then(response=>response.text()));
 assert.ok(exported.querySelector('[data-chart-legend]'));
 assert.equal(exported.querySelector('[data-chart-paper]').getAttribute('fill'),'none');
 assert.equal(child.querySelector('.legend'),null);
 assert.ok(child.querySelector('.colorbar'));
 const hide=await customizeChartImage(document,source,'svg',{exportLegend:'hide'},[],[],{keepColorScale:true});
 const hidden=parse(await fetch(hide).then(response=>response.text()));
 const hiddenChild=parse(await fetch(hidden.querySelector('image').getAttribute('href')).then(response=>response.text()));
 assert.equal(hiddenChild.querySelector('.colorbar'),null);
 window.close();
});

test('display sampling stays bounded and exact full-row pages use the pinned selection',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 const rows=Array.from({length:7100},(_,index)=>[index,index*2,index%8,index%200?'Many':'Rare']);
 const ds=worker('register',{input:{name:'Dense',source:{kind:'sample'},columns:[
  {name:'X',type:'number'},{name:'Y',type:'number'},{name:'Z',type:'number'},{name:'Group',type:'text'},
 ],rows}});
 const [x,y,z,category]=ds.columns.map(col=>col.id);
 const request={schemaVersion:1,method:'scatter-3d',methodVersion:1,
  source:{datasetId:ds.id,version:ds.version,datasetSchemaVersion:ds.schemaVersion,columnId:x},
  selection:{start:50,end:7080},options:{x,y,z,category}};
 const data=await worker('statisticalComputation',request);
 assert.equal(data.observations.included,7030);
 assert.ok(data.result.points.length<6000);
 assert.ok(data.result.points.some(point=>point.group===data.result.groups.find(group=>group.label==='Rare').key));
 assert.deepEqual(data.result.ranges.x,[50,7079]);
 const first=await worker('statisticalComputation',{...request,options:{...request.options,rowPage:0}});
 const second=await worker('statisticalComputation',{...request,options:{...request.options,rowPage:first.result.next}});
 assert.equal(first.result.rows[0].row,51);
 assert.equal(second.result.rows[0].row,1051);
});
