const assert=require('node:assert/strict');
const {test}=require('node:test');
const {stockPrice,callCenter}=require('./fixtures/pyplot-time-series-samples.json');

async function fixture(names,rows,types=[]){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 const dataset=await worker('register',{input:{name:'Time series sample',source:{kind:'sample'},
  columns:names.map((name,i)=>({name,type:types[i]??'number'})),rows}});
 const ids=dataset.columns.map(column=>column.id);
 const request=options=>({schemaVersion:1,method:'time-series',methodVersion:1,
  source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:ids[0]},options});
 return {worker,ids,run:options=>worker('statisticalComputation',request(options))};
}

test('StockPrice reproduces Minitab’s 24 monthly observations for both stocks',async()=>{
 const {run,ids}=await fixture(['Company A','Company B'],stockPrice.a.map((value,i)=>[value,stockPrice.b[i]]));
 const single=await run({});
 assert.deepEqual(single.result.traces[0].points.map(p=>p.y),stockPrice.a);
 const multiple=await run({preset:'multiple',series:ids,clock:'calendar',start:'2024-01-31',unit:'month'});
 assert.equal(multiple.observations.included,48);
 assert.deepEqual(multiple.result.traces.map(trace=>trace.points.map(p=>p.y)),[stockPrice.a,stockPrice.b]);
 const dates=multiple.result.traces[0].points.map(p=>new Date(p.x).toISOString().slice(0,10));
 assert.deepEqual(dates.slice(0,3),['2024-01-31','2024-02-29','2024-03-31']);
 assert.equal(dates.at(-1),'2025-12-31');
 const {timeSeriesCsv}=await import('../pyplot/core/time-series-render.mjs');
 assert.equal(timeSeriesCsv(multiple).join('').trim().split('\r\n').length,49);
 const selected=new Map([[multiple.result.traces[0].key,new Set([1,24])]]);
 assert.equal(timeSeriesCsv(multiple,selected).join('').trim().split('\r\n').length,3);
});

test('The published call-center rows preserve both stages, date labels and worksheet row indexes',async()=>{
 const {run,ids:[a,b,stage,stamps]}=await fixture(['Center 1','Center 2','Stage','Date labels'],callCenter.publishedRows,
  ['number','number','number','text']);
 const one=await run({preset:'groups',series:[a],groups:[stage]});
 assert.deepEqual(one.result.traces.map(trace=>trace.groupName),['1','2']);
 const many=await run({preset:'multiple-groups',series:[a,b],groups:[stage],clock:'stamp',stamp:[stamps]});
 assert.deepEqual(many.result.traces.map(trace=>trace.points.map(p=>p.y)),[[281,688],[147,354],[687,717],[775,315]]);
 assert.deepEqual(many.result.traces.map(trace=>trace.points.map(p=>[p.row,p.stamps[0]])),
  [[[1,'Mar 23'],[2,'Mar 24']],[[1,'Mar 23'],[2,'Mar 24']],[[3,'Apr 7'],[4,'Apr 8']],[[3,'Apr 7'],[4,'Apr 8']]]);
});

test('Three groups, missing rows, repeated stages and parallel streams use the intended grouping',async()=>{
 const {run,ids:[a,stage,line,shift]}=await fixture(['Value','Stage','Line','Shift'],
  [[2,'a','X','Day'],[8,'b','X','Day'],[null,'a','X','Day'],[4,'a','X','Day'],[5,'a','Y','Night'],[9,'a','X','Day']],
  ['number','text','text','text']);
 const settings={preset:'groups',series:[a],groups:[stage,line,shift],rowMode:'exclude',rows:'6',facets:[line,shift],facetMode:'individual'};
 const split=await run(settings);
 assert.equal(split.observations.included,4);
 const trace=split.result.traces.find(trace=>trace.groupName==='a / X / Day');
 assert.deepEqual(trace.points.map(p=>[p.row,p.y,p.segment]),[[1,2,0],[3,null,2],[4,4,2],[6,null,2]]);
 const parallel=await run({...settings,stream:'parallel',leaveGaps:false});
 assert.deepEqual(parallel.result.traces[0].points.map(p=>[p.row,p.segment]),[[1,0],[3,0],[4,0]]);
});

test('Workspace round trip restores time scale, styles, guides, panel layout and shared formatting',async()=>{
 const {worker,run,ids:[a,b,stage,stamps]}=await fixture(['Center 1','Center 2','Stage','Date labels'],callCenter.publishedRows,
  ['number','number','number','text']);
 const data=await run({preset:'multiple-groups',series:[a,b],groups:[stage],clock:'stamp',stamp:[stamps,stage],stampStep:2,layout:'panels',scale:'percent-range',
  tickPositions:'1:4/2',outerTicks:[{positions:'1:2/1'}],
  styles:[{key:'Center 1',color:'#553772',dash:'dash'}],guides:[{axis:'y',kind:'band',label:'Normal traffic',color:null,from:100,to:600,opacity:.2}]});
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {TIME_SERIES_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const base=defaultGraphOptions();
 const graph={...base,title:'Calls by stage',formatting:{...defaultPlotFormatting(base.grid),
  chartSize:{width:800,height:500,locked:true},axisBounds:{x:[1,4]},adaptive:{legendPosition:'bottom',decimals:2}}};
 const results={schemaVersion:TIME_SERIES_WORKSPACE_VERSION,layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  open:['time'],active:'time',documents:[{id:'time',kind:'time-series',title:'Call center',request:data.request,graph,policy:'manual',showDataSummary:true,
   timeSeriesView:{panels:[],sizes:[{width:410,height:300,locked:true}],sizeKeys:[JSON.stringify(['[]',a])]}}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const archive=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 const [saved]=archive.configuration.results.documents;
 assert.equal(saved.graph.title,graph.title);
 assert.deepEqual(saved.graph.formatting,graph.formatting);
 assert.deepEqual(saved.request,data.request);
 assert.deepEqual(saved.timeSeriesView,results.documents[0].timeSeriesView);
 assert.deepEqual(await restored('statisticalComputation',saved.request),data);
});

test('Actual timestamp order preserves source rows and CSV keeps signed measurements numeric',async()=>{
 const {run,ids:[columnId,actual]}=await fixture(['Error','Time'],[[-2.125,1704153600000],[4,1704067200000]],
  ['number','datetime']);
 const data=await run({clock:'actual',actual,order:'time'});
 assert.deepEqual(data.result.traces[0].points.map(point=>point.row),[2,1]);
 const {timeSeriesCsv}=await import('../pyplot/core/time-series-render.mjs');
 assert.match(timeSeriesCsv(data).join(''),/1,"2024-01-02T00:00:00.000Z",-2.125,/);
});

test('Chronological ordering defines stage boundaries per panel before creating traces',async()=>{
 const {run,ids:[a,time,stage,facet]}=await fixture(['Value','Time','Stage','Panel'],
  [[30,3,'A','north'],[10,1,'A','north'],[20,2,'B','north'],[21,2,'B','south'],[32,3,'A','south'],[35,3,'A','north']],
  ['number','number','text','text']);
 const options={preset:'groups',series:[a],groups:[stage],facets:[facet],clock:'actual',actual:time,order:'time'};
 const data=await run(options);
 const north=data.result.traces.find(trace=>trace.facetName==='north'&&trace.groupName==='A');
 assert.deepEqual(north.points.map(({row,segment})=>[row,segment]),[[2,0],[1,2],[6,2]]);
 const parallel=await run({...options,stream:'parallel'});
 assert.deepEqual(parallel.result.traces.find(t=>t.facetName==='north'&&t.groupName==='A').points.map(p=>p.segment),[0,0,0]);
});

test('Stamp tiers and stepped tick positions label the full timeline independently',async()=>{
 const {run,ids:[a,s1,s2,s3]}=await fixture(['Value','Shift','Day','Week'],
  [[1,'AM','Mon','W1'],[2,'PM','Mon','W1'],[3,'AM','Tue','W1'],[4,'PM','Tue','W1'],[5,'AM','Mon','W2']],
  ['number','text','text','text']);
 const {timeSeriesAxisTicks,percentOfSeriesRange}=await import('../pyplot/core/time-series-render.mjs');
 const data=await run({series:[a],clock:'stamp',stamp:[s1,s2,s3],stampStep:2,tickPositions:'1:5/2',
  outerTicks:[{start:2,step:2},{}]});
 const points=data.result.traces[0].points;
 assert.deepEqual(points.map(p=>p.x),[1,3,5,7,9]);
 const ticks=timeSeriesAxisTicks(new Map(points.map(p=>[p.x,p])),data.request.options,50);
 assert.deepEqual(ticks.map(({x,labels})=>[x,labels]),[[1,['AM','','W1']],[5,['AM','Tue','']],[9,['AM','','W2']]]);
 await assert.rejects(run({clock:'stamp',stamp:[s1],tickPositions:'5:30/0'}),/tick positions/);
 assert.equal(percentOfSeriesRange(15,[10,20]),50);
 assert.equal(percentOfSeriesRange(8,[8,8]),0);
 assert.equal(percentOfSeriesRange(0,[-Number.MAX_VALUE,Number.MAX_VALUE]),50);
});
