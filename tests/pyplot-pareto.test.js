const assert=require('node:assert/strict');
const {test}=require('node:test');

test('Pareto ranks by frequency or positive weight, preserves the denominator, and restores chart settings',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {paretoFigure,paretoCsv}=await import('../pyplot/core/pareto-render.mjs');
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {PARETO_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {normalizeParetoStyle}=await import('../pyplot/core/pareto-style.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Defects',source:{kind:'sample'},columns:[
  {name:'Shift',type:'text'},{name:'Defect',type:'text'},{name:'Cost',type:'number'},{name:'Rework',type:'number'},
 ],rows:[['Day','Seal',6,2],['Day','Seal',3,1],['Day','Label',1,1],['Day','Scratch',2,1],['Day','Scratch',null,1],
  ['Night','Label',2,1],['Night','Scratch',6,2],['Night','Scratch',1,0],['Returns','=Adjustment',-1,0]]}});
 const [shift,defect,cost,rework]=dataset.columns.map(column=>column.id);
 const req={schemaVersion:1,method:'pareto',methodVersion:1,
  source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:cost},
  options:{columnIds:[cost],category:shift,thenBy:defect,aggregation:'sum',top:1}};
 await assert.rejects(()=>worker('statisticalComputation',req),/nonnegative/);
 const data=await worker('statisticalComputation',{...req,selection:{start:0,end:8}});
 const [day,night]=data.result.panels;
 assert.deepEqual(day.bars.map(({label,value,share,cumulative})=>[label,value,share,cumulative]),[
  ['Seal',9,75,75],['Other (remaining categories)',3,25,100],
 ]);
 assert.deepEqual(night.bars.map(bar=>bar.value),[7,2]);
 const other=day.bars[1];
 const {result:{drilldown}}=await worker('statisticalComputation',{...data.request,options:{...data.request.options,
  drilldown:{category:other.key,series:other.series,offset:0}}});
 assert.deepEqual(drilldown.rows.map(row=>row.row),[3,4]);
 const count=await worker('statisticalComputation',{...req,source:{...req.source,columnId:defect},
  options:{aggregation:'rows',category:defect}});
 assert.equal(count.result.panels[0].total,9);
 assert.match(paretoCsv(count).join(''),/"'=Adjustment"/);
 const wide=await worker('statisticalComputation',{...req,selection:{start:0,end:8},
  options:{layout:'columns',aggregation:'sum',columnIds:[cost,rework]}});
 assert.deepEqual(wide.result.panels[0].bars.map(bar=>[bar.label,bar.value]),[['Cost',21],['Rework',9]]);
 const graph={...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),axisBounds:{value:[0,15],probability:[10,100]},
  paretoStyle:normalizeParetoStyle({orientation:'horizontal',barColor:'#112233',lineColor:'#a63344',lineWidth:4,threshold:75})}};
 const fig=paretoFigure(data,graph,940);
 assert.equal(fig.traces.length,4);
 assert.equal(fig.traces[0].marker.color,'#112233');
 assert.deepEqual(fig.traces[0].x,[9,3]);
 assert.equal(fig.traces[1].line.width,4);
 assert.deepEqual(fig.traces[1].x,[75,100]);
 assert.deepEqual(fig.layout.xaxis.range,[0,15]);
 assert.deepEqual(fig.layout.xaxis2.range,[10,100]);
 assert.ok(fig.layout.shapes.some(shape=>shape.type==='line'&&shape.xref==='x2'&&shape.x0===75));
 assert.equal(paretoFigure(data,graph,390).layout.xaxis.domain[0],paretoFigure(data,graph,390).layout.xaxis3.domain[0]);
 const saved={schemaVersion:PARETO_WORKSPACE_VERSION,documents:[{id:'pareto',kind:'pareto',title:'Defects',
  request:data.request,graph,policy:'manual',showDataSummary:true}],open:['pareto'],active:'pareto',
  layout:{navigator:24,results:55,navigatorCollapsed:false,worksheetCollapsed:false}};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:saved}});
 const target=createWorkerService({portableImportsEnabled:true});
 const replay=await target('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(replay.configuration.results.documents[0].graph.formatting.paretoStyle,graph.formatting.paretoStyle);
 assert.deepEqual(await target('statisticalComputation',data.request),data);
});

test('Pareto cutoff uses all ranked categories and comparison compares both layouts on one order',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {paretoCutoffRank,paretoFigure,paretoCsv,paretoRowsCsv}=await import('../pyplot/core/pareto-render.mjs');
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {PARETO_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const worker=createWorkerService();
 const ds=worker('register',{input:{name:'Defect cost by period',source:{kind:'sample'},
  columns:['Line','Defect','Period','Cost','Seal','Label','Scratch'].map((name,i)=>({name,type:i<3?'text':'number'})),
  rows:[
   ['Day','A','Current',55,55,20,15],['Day','B','Current',20,0,0,null],['Day','C','Current',15,0,0,0],['Day','D','Current',10,0,0,0],
   ['Day','A','Prior',10,10,70,0],['Day','B','Prior',70,0,0,0],['Night','C','Current',4,4,0,0],
   ['Night','B','Prior',2,0,2,0],['Night','A','Other period',500,500,500,500],
  ]}});
 const [group,category,period,cost,seal,label,scratch]=ds.columns.map(item=>item.id);
 const comparison={columnId:period,current:'Current',prior:'Prior',rank:'current'};
 const request={schemaVersion:1,method:'pareto',methodVersion:1,
  source:{datasetId:ds.id,version:ds.version,datasetSchemaVersion:ds.schemaVersion,columnId:cost},
  options:{layout:'category',columnIds:[cost],category:group,thenBy:category,aggregation:'sum',comparison,top:1}};
 const data=await worker('statisticalComputation',request),[day,night]=data.result.panels;
 assert.deepEqual(day.ranked.map(bar=>bar.label),['A','B','C','D']);
 assert.deepEqual(day.bars.map(bar=>[bar.value,bar.prior,Math.round(bar.cumulative),bar.priorCumulative]),[[55,10,55,12.5],[45,70,100,100]]);
 assert.equal(paretoCutoffRank(day,80),3);
 assert.equal(paretoCutoffRank(day,0),0);
 assert.equal(paretoCutoffRank(day,80,true),2);
 assert.equal(night.total,4);
 const byPrior=await worker('statisticalComputation',{...request,options:{...request.options,comparison:{...comparison,rank:'prior'}}});
 assert.equal(byPrior.result.panels[0].bars[0].label,'B');
 const wide={...request,source:{...request.source,columnId:seal},options:{layout:'columns',columnIds:[seal,label,scratch],category:group,
  aggregation:'sum',top:1,comparison}};
 const computed=await worker('statisticalComputation',wide);
 const [wideDay]=computed.result.panels,[first,other]=wideDay.bars;
 assert.deepEqual([first.label,first.value,other.value,other.prior],['Seal',55,35,70]);
 assert.equal(other.rolled,2);
 const read=await worker('statisticalComputation',{...computed.request,options:{...computed.request.options,
  drilldown:{category:other.key,series:other.series,offset:0}}});
 assert.ok(read.result.drilldown.rows.some(row=>row.column==='Scratch'&&row.row===1&&row.value===15));
 assert.ok(read.result.drilldown.rows.some(row=>row.column==='Label'&&row.period==='Prior'&&row.value===70));
 assert.ok(!read.result.drilldown.rows.some(row=>row.column==='Seal'||row.row===2&&row.column==='Scratch'));
 const priorRows=await worker('statisticalComputation',{...computed.request,options:{...computed.request.options,
  drilldown:{category:other.key,series:other.series,offset:0,period:'prior'}}});
 assert.equal(priorRows.result.drilldown.rows.length,4);
 assert.ok(priorRows.result.drilldown.rows.every(row=>row.period==='Prior'));
 const page=await worker('statisticalComputation',{...computed.request,options:{...computed.request.options,rowPage:0}});
 assert.equal(page.result.next,null);
 assert.equal(page.result.rows.length,23);
 assert.match(paretoRowsCsv(page.result.rows).join(''),/"Day","Label","Prior","Label",70/);
 const graph={...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),adaptive:{panelAxes:'independent'},
  paretoStyle:{group:day.key,view:'single',hoverFields:['change','category','prior'],
   groups:[{key:day.key,title:'Day inspection',lineWidth:5,barBorderColor:'#113355',bounds:{value:[0,100]}}],
   guides:[{kind:'line',axis:'y',value:20,label:'Cost limit',color:null,width:1,dash:'dot'},
    {kind:'line',axis:'x',value:90,label:'90 percent',color:null,width:1,dash:'dot'}]}}};
 const figure=paretoFigure(data,graph,920);
 assert.deepEqual(figure.traces.map(trace=>trace.name),['Current','Prior','Current cumulative','Prior cumulative']);
 assert.deepEqual(figure.traces[0].customdata[0][0].split('<br>'),['Change from prior: 45','A','Prior total: 10']);
 assert.deepEqual(figure.layout.yaxis.range,[0,100]);
 assert.equal(figure.traces[2].line.width,5);
 assert.ok(figure.layout.shapes.some(shape=>shape.yref==='y'&&shape.y0===20));
 assert.ok(figure.layout.shapes.some(shape=>shape.yref==='y2'&&shape.y0===90));
 const displayed=paretoCsv(data,{graph,displayed:true}).join('');
 const full=paretoCsv(data).join('');
 assert.match(displayed,/Other \(remaining categories\)/);
 assert.doesNotMatch(displayed,/Night/);
 assert.match(full,/"Day","D"/);
 assert.match(full,/Night/);
 assert.doesNotMatch(full,/Other \(remaining categories\)/);
 const results={schemaVersion:PARETO_WORKSPACE_VERSION,documents:[{id:'periods',kind:'pareto',title:'Current vs Prior',
  request:data.request,graph,policy:'manual',showDataSummary:true}],open:['periods'],active:'periods',
  layout:{navigator:24,results:55,navigatorCollapsed:false,worksheetCollapsed:false}};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const replay=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 const saved=replay.configuration.results.documents[0];
 assert.deepEqual(saved.request.options.comparison,comparison);
 assert.deepEqual(saved.graph.formatting.paretoStyle.hoverFields,['change','category','prior']);
 assert.deepEqual(saved.graph.formatting.paretoStyle.guides,graph.formatting.paretoStyle.guides);
 assert.deepEqual(await restored('statisticalComputation',saved.request),data);
});
