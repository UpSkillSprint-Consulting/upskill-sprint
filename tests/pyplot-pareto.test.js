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
 assert.equal(fig.layout.shapes[0].x0,75);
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
