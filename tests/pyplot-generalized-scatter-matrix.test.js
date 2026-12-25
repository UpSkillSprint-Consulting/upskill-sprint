const assert=require('node:assert/strict');
const {test}=require('node:test');

async function setup(){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 const data=await worker('register',{input:{name:'GPM sample',source:{kind:'sample'},columns:[
  {name:'Sex',type:'text'},{name:'Weight',type:'number'},{name:'Height',type:'number'},
  {name:'Site',type:'text'},{name:'Cohort',type:'text'},
 ],rows:[
  ['A',2,4,'North','Day'],['B',4,8,'South','Night'],['A',6,12,'South','Day'],['B',8,16,'North','Night'],
  ['A',10,20,'North','Day'],['B',12,24,'South','Night'],['A',null,25,'North','Day'],
 ]}});
 const ids=data.columns.map(column=>column.id),columnIds=ids.slice(0,4);
 const source={datasetId:data.id,version:data.version,datasetSchemaVersion:data.schemaVersion,columnId:ids[0]};
 const run=options=>worker('statisticalComputation',{schemaVersion:1,method:'generalized-scatter-matrix',methodVersion:1,source,
  options:{columnIds,categoryColumnId:ids[4],...options}});
 return {worker,ids,run,createWorkerService};
}

test('Mixed matrix computes categorical counts, mixed distributions, and numeric associations from eligible rows',async()=>{
 const {run,ids:[sex,weight,height]}=await setup();
 const data=await run({lower:'fit',fitScope:'both',intervals:'both',hoverColumnIds:[sex],showR:false,includeFitBands:false,showEquation:true,showR2:true,fitColor:'#234567',
  cells:[{row:weight,column:height,type:'kde',variable:'y'}],
  rails:{top1:{type:'normal',grouped:true},top2:{type:'rug'},right1:{type:'box'},right2:{type:'ecdf'}}});
 assert.equal(data.result.eligibleRows,7);
 assert.deepEqual(data.result.diagonal[0].counts,[[4,0],[0,3]]);
 const mixed=data.result.pairs.find(p=>p.i===0&&p.j===1),categorical=data.result.pairs.find(p=>p.i===0&&p.j===3);
 assert.equal(mixed.n,6);
 assert.equal(mixed.plots.upper[0].plots.length,2);
 assert.deepEqual(categorical.table,[[3,1],[1,2]]);
 const numeric=data.result.pairs.find(p=>p.i===1&&p.j===2);
 assert.equal(numeric.correlation[0].n,6);
 assert.ok(Math.abs(numeric.correlation[0].r-1)<1e-12);
 assert.equal(numeric.fits.lower.length,3);
 assert.ok(numeric.fits.lower.every(fit=>fit.ok&&fit.intervalLevel===.95&&fit.intervals.confidence&&fit.intervals.prediction));
 assert.equal(numeric.distributions.upper[0].type,'kde');
 assert.ok(data.result.rails[1].right2.curve.length);
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {gpmFigure,gpmCsv}=await import('../pyplot/core/generalized-scatter-matrix-render.mjs');
 const figure=gpmFigure(data,defaultGraphOptions(),1000,800);
 assert.ok(Object.values(figure.layout).some(axis=>axis?.range?.[0]===1.5&&axis.range[1]===12.5));
 assert.ok(figure.traces.some(trace=>trace.name==='confidence interval'));
 assert.ok(figure.traces.some(trace=>trace.name==='prediction interval'));
 assert.ok(figure.layout.annotations.some(item=>item.text.includes('y = ')&&item.text.includes('R² = ')));
 assert.ok(figure.layout.annotations.every(item=>!item.text.includes('r = ')));
 assert.ok(figure.traces.some(trace=>trace.name.endsWith('linear fit')&&trace.line.color==='#234567'));
 assert.ok(figure.traces.some(trace=>trace.name==='Contingency heatmap'));
 assert.ok(figure.traces.some(trace=>trace.customdata?.some(point=>point?.[0]===1)));
 assert.match(gpmCsv(data).join(''),/"Weight","Height","Pooled",6/);
 assert.equal((await run({missing:'listwise'})).result.eligibleRows,6);
});

test('GPM configuration and selected plot choices survive local archive replay',async()=>{
 const {worker,run,ids:[sex,weight,height],createWorkerService}=await setup();
 const data=await run({cells:[{row:height,column:weight,type:'fit',fitScope:'group',intervals:'prediction',color:'#aa204a'}],
  axes:[{id:weight,min:1,max:15,reference:8}],rails:{top1:{type:'histogram',range:{start:2,end:12,width:2}},right2:{type:'box',showMean:true}},cellSize:180,linkedAxes:false,layout:'lower'});
 assert.equal(data.result.rails[1].top1.bins.length,5);
 const {GPM_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const graph={...defaultGraphOptions(),title:'Mixed relationships',formatting:{...defaultPlotFormatting(true),chartSize:{width:950,height:740,locked:true}}};
 const results={schemaVersion:GPM_WORKSPACE_VERSION,layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  open:['gpm'],active:'gpm',documents:[{id:'gpm',kind:'generalized-scatter-matrix',title:'GPM',request:data.request,graph,policy:'manual'}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const archive=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 const [saved]=archive.configuration.results.documents;
 assert.deepEqual(saved.graph,graph);
 assert.deepEqual(saved.request,data.request);
 assert.deepEqual(await restored('statisticalComputation',saved.request),data);
 await assert.rejects(run({cells:[{row:sex,column:'missing',type:'fit'}]}),/valid chart/);
});
