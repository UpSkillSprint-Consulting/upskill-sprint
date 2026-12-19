const assert=require('node:assert/strict');
const {test}=require('node:test');

test('Bar Chart aggregates both layouts with nested labels, exact Other, and full workspace replay',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {BAR_CHART_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {barFigure,barChartCsv}=await import('../pyplot/core/bar-chart-render.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Product quantities',source:{kind:'sample'},
  columns:[{name:'Department',type:'text'},{name:'Product',type:'text'},{name:'Channel',type:'text'},
   {name:'Quantity',type:'number'},{name:'Prior quantity',type:'number'}],
  rows:[['Clothing','Dresses','Store',5,2],['Clothing','Dresses','Store',9,6],['Clothing','Dresses','Web',4,8],
   ['Clothing','Jackets','Store',10,12],['Clothing','Jackets','Web',null,3],['Clothing','Hats','Store',4,1],
   ['Clothing','Scarves','Store',2,3],['Clothing','Scarves','Store',8,7],['Shoes','Boots','Store',0,3],
   ['Shoes','Boots','Web',-2,5],['Shoes','Dresses','Web',3,1],['Shoes','=Clearance','Web',1,0]]}});
 const [category,thenBy,series,value,prior]=dataset.columns.map(column=>column.id);
 const source={datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:value};
 const long={layout:'category',columnIds:[value],category,thenBy,series,aggregation:'sum'};
 const req={schemaVersion:1,method:'bar-chart',methodVersion:1,source};
 const computed=await worker('statisticalComputation',{...req,options:long});
 const {categories}=computed.result;
 const dresses=categories[0],store=computed.result.series.find(item=>item.label==='Store').key;
 assert.deepEqual([dresses.parent.label,dresses.label],['Clothing','Dresses']);
 assert.deepEqual(dresses.entries.map(item=>item.value),[14,4]);
 assert.equal(categories.find(item=>item.label==='Jackets').entries.find(item=>item.key!==store).value,null);
 assert.equal(categories.find(item=>item.label==='Boots').entries[0].value,0);
 assert.equal(categories.filter(item=>item.label==='Dresses').length,2);
 assert.equal(computed.observations.excluded.missing,1);
 const expected={sum:14,valid:2,mean:7,median:7,min:5,max:9,sampleStdDev:Math.sqrt(8),percentile:6};
 for(const [aggregation,want] of Object.entries(expected)){
  const output=await worker('statisticalComputation',{...req,options:{...long,aggregation,percentile:25}});
  assert.ok(Math.abs(output.result.categories[0].entries[0].value-want)<1e-10,aggregation);
 }
 const count=await worker('statisticalComputation',{...req,source:{...source,columnId:category},
  options:{...long,columnIds:[],aggregation:'rows'}});
 assert.equal(count.result.categories[1].entries.find(item=>item.key!==store).value,1);
 const other=await worker('statisticalComputation',{...req,options:{...long,aggregation:'median',top:1,other:true,filter:'Clothing'}});
 assert.equal(other.result.categories[0].label,'Jackets');
 assert.equal(other.result.categories[1].entries.find(item=>item.key===store).value,5);
 const wide=await worker('statisticalComputation',{...req,options:{layout:'columns',columnIds:[value,prior],
  category,thenBy,aggregation:'mean',uncertainty:'ci'}});
 assert.deepEqual(wide.result.series.map(group=>group.label),['Quantity','Prior quantity']);
 assert.equal(wide.result.categories[0].entries[0].value,6);
 assert.ok(wide.result.categories[0].entries[0].error>0);
 const graph={...defaultGraphOptions(),legend:true,formatting:{...defaultPlotFormatting(true),barStyle:{
  selected:store,shared:true,orientation:'horizontal',layout:'grid',labels:'outside',series:[{key:store,color:'#825080'}],
  showTotals:true,labelContent:'both',labelDecimals:2,labelGrouping:true,showAxisTitles:true,showGroupLabels:true,
 }}};
 const grid=barFigure(computed,graph,1000);
 assert.ok(grid.layout.annotations.some(item=>item.text==='Store · Selected'));
 assert.ok(grid.layout.annotations.some(item=>item.text==='<b>Clothing</b>'));
 assert.equal(grid.traces[0].marker.color,'#825080');
 assert.equal(grid.traces[0].orientation,'h');
 assert.deepEqual(grid.layout.xaxis.range,grid.layout.xaxis2.range);
 const single=barFigure(computed,{...graph,formatting:{barStyle:{...graph.formatting.barStyle,layout:'single'}}},1000);
 assert.deepEqual(single.layout.xaxis.range,grid.layout.xaxis.range);
 assert.match(barChartCsv(computed,graph).join(''),/"'=Clearance"/);
 const stacked=barFigure(computed,{...graph,formatting:{barStyle:{layout:'stack'}}},900);
 assert.equal(stacked.layout.barmode,'relative');
 const signed=structuredClone(computed);
 signed.result.categories.find(item=>item.label==='Boots').entries[0].value=1500;
 const signedStack=barFigure(signed,{...graph,formatting:{barStyle:{
  ...graph.formatting.barStyle,layout:'stack',labels:'none',
 }}},320);
 assert.ok(signedStack.layout.width-signedStack.layout.margin.l-signedStack.layout.margin.r>=160);
 assert.ok(signedStack.layout.annotations.some(item=>item.text==='Positive total: 1,500.00'&&item.x===1500));
 assert.ok(signedStack.layout.annotations.some(item=>item.text==='Negative total: -2.00'&&item.x===-2));
 assert.ok(signedStack.traces.every(trace=>trace.textposition==='none'));
 const invalidPercent=barFigure(computed,{...graph,formatting:{barStyle:{layout:'percent'}}},900);
 assert.match(invalidPercent.notice,/nonnegative/);
 const positive=await worker('statisticalComputation',{...req,options:{...long,filter:'Clothing'}});
 const percentGraph={...graph,formatting:{barStyle:{
  ...graph.formatting.barStyle,layout:'percent',orientation:'vertical',
 }}};
 const percent=barFigure(positive,percentGraph,900);
 assert.ok(Math.abs(percent.traces.reduce((sum,trace)=>sum+trace.y[0],0)-100)<1e-10);
 assert.ok(percent.layout.annotations.some(item=>item.text==='Total: 18.00'&&item.y===100));
 assert.equal(percent.traces[0].text[0],'14.00 (77.78%)');
 assert.match(barChartCsv(positive,percentGraph).join(''),/"Share \(%\)"/);
 const meanStack=barFigure(wide,{...graph,formatting:{barStyle:{layout:'stack'}}},900);
 assert.match(meanStack.notice,/counts or sums/);
 const results={schemaVersion:BAR_CHART_WORKSPACE_VERSION,documents:[{id:'bars',title:'Bar Chart',kind:'bar-chart',
  request:computed.request,policy:'manual',graph,showDataSummary:true}],open:['bars'],active:'bars',
  layout:{navigator:24,results:55,navigatorCollapsed:false,worksheetCollapsed:false}};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const replay=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(replay.configuration.results,results);
 assert.deepEqual(await restored('statisticalComputation',computed.request),computed);
 await assert.rejects(()=>worker('statisticalComputation',{...req,options:{...long,thenBy:category}}),{code:'INVALID_STATISTICAL_REQUEST'});
});

test('Bar Chart compares mixed units only within an explicitly selected measurement',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {barFigure,barChartCsv}=await import('../pyplot/core/bar-chart-render.mjs');
 const worker=createWorkerService();
 const dataset=worker('register',{input:{name:'Mixed units',source:{kind:'sample'},columns:[
  {name:'Category',type:'text'},{name:'Weight',type:'number',unit:'kg'},{name:'Length',type:'number',unit:'m'},
 ],rows:[['A',30,1],['B',20,200],['C',10,100]]}});
 const [category,weight,length]=dataset.columns.map(column=>column.id);
 const request={schemaVersion:1,method:'bar-chart',methodVersion:1,
  source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:weight}};
 const options={layout:'columns',category,columnIds:[weight,length],aggregation:'sum'};
 const compute=overrides=>worker('statisticalComputation',{...request,options:{...options,...overrides}});
 await assert.rejects(()=>compute({top:1}),/choose one value column/i);
 await assert.rejects(()=>compute({sort:'descending'}),/choose one value column/i);
 const weightRank=await compute({top:1,rankColumn:weight,other:true});
 const lengthRank=await compute({sort:'descending',rankColumn:length});
 assert.deepEqual(weightRank.result.categories.map(item=>item.label),['A','Other (remaining categories)']);
 assert.deepEqual(weightRank.result.categories[1].entries.map(item=>item.value),[30,300]);
 assert.deepEqual(lengthRank.result.categories.map(item=>item.label),['B','C','A']);
 const graph={...defaultGraphOptions(),verticalLabel:'Measurement',formatting:{barStyle:{
  layout:'stack',range:[0,40],reference:25,showTotals:true,
 }}};
 const figure=barFigure(weightRank,graph,900);
 assert.match(figure.notice,/own value axis/);
 assert.deepEqual(figure.traces.map(trace=>trace.yaxis),['y','y2']);
 assert.equal(figure.layout.yaxis.title.text,'Measurement (kg)');
 assert.equal(figure.layout.yaxis2.title.text,'Measurement (m)');
 assert.equal(figure.layout.yaxis.range,undefined);
 assert.equal(figure.layout.yaxis2.range,undefined);
 assert.equal(figure.layout.shapes.some(shape=>shape.type==='line'),false);
 assert.match(barChartCsv(weightRank,graph).join(''),/"Weight",30,"kg".*"Length",1,"m"/s);
 const valid=await compute({aggregation:'valid',top:1});
 assert.equal(valid.result.mixedUnits,false);
 assert.equal(barFigure(valid,graph,900).layout.barmode,'relative');
});
