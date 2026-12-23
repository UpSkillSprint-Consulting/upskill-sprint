const {test}=require('node:test');
const assert=require('node:assert/strict');

test('Fusion aligns bubble sizes by source row, uses exact hex counts, and restores two marginal layers',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {bubbleDiameter,FUSION_NAME}=await import('../pyplot/core/scatter-fusion.mjs');
 const {fusionHexCsv}=await import('../pyplot/core/scatter-fusion-aggregate.mjs');
 const {scatterCsv}=await import('../pyplot/core/scatterplot-export.mjs');
 const {FUSION_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const worker=createWorkerService();
 const rows=[[0,0,0,'Day'],[1,2,4,'Day'],[2,3,16,'Night'],[3,null,7,'Night'],[4,6,-1,'Night'],[5,8,null,'Night'],[3,5,3,'Day']];
 const worksheet=worker('register',{input:{name:'Fusion sample',source:{kind:'sample'},
  columns:['X','Y','Volume','Shift'].map((name,i)=>({name,type:i===3?'text':'number'})),rows}});
 const [x,y,size,category]=worksheet.columns.map(column=>column.id);
 const request={schemaVersion:1,method:'paired-alignment',methodVersion:1,source:{
  datasetId:worksheet.id,version:worksheet.version,datasetSchemaVersion:worksheet.schemaVersion,xColumnId:x,yColumnId:y},
  options:{categoryColumnId:category,groupPanels:true,fusion:{mode:'hexbin',sizeColumnId:size,metric:'percent',overlay:'bubble',bins:12,
   marginalAppearance:{top:{color:'#117755',width:3},outerTop:{opacity:.4}}},
  marginals:{top:true,right:false},marginalTypes:{top:'normal'},
  outerMarginals:{marginals:{top:true,right:true},marginalTypes:{top:'kde',right:'box'}},linearFit:'all',fitIntervals:'both'}};
 const output=await worker('statisticalComputation',request);
 const {aggregate,sizes,settings}=output.result.fusion;
 assert.deepEqual([...output.result.alignment.sourceIndices],[0,1,2,4,5,6]);
 assert.deepEqual([...sizes.values],[0,4,16,NaN,NaN,3]);
 assert.equal(sizes.excluded,2);
 assert.equal(bubbleDiameter(0,sizes,settings),5);
 assert.equal(bubbleDiameter(16,sizes,settings),28);
 assert.ok(Math.abs(bubbleDiameter(4,sizes,settings)**2-(5**2+(28**2-5**2)/4))<1e-10);
 assert.equal(output.result.fits[0].n,6);
 assert.equal(output.result.marginals.top.type,'normal');
 assert.equal(output.result.outerMarginals.top.type,'kde');
 assert.equal(output.result.outerMarginals.right.type,'box');
 for(const scope of [aggregate.pooled,...aggregate.groups]){
  assert.equal(scope.cells.reduce((n,cell)=>n+cell.count,0),scope.n);
  assert.ok(Math.abs(scope.cells.reduce((n,cell)=>n+cell.value,0)-100)<1e-9);
 }
 assert.equal(new Set(aggregate.pointBins).size,aggregate.pooled.cells.length);
 assert.ok(aggregate.bins.every(bin=>bin.vertices.length===6&&bin.center.every(Number.isFinite)));
 assert.equal(output.result.groupPanels[0].fusion.sizes.max,16);
 assert.equal(output.result.groupPanels[1].fusion.sizes.excluded,2);
 assert.match(fusionHexCsv(aggregate).join(''),/^scope,center_x,center_y,count,percent/);
 assert.equal((await scatterCsv(output,()=>true,[3])).join(''),'source_row,x,y,bubble_size\r\n3,2,3,16\r\n');
 const saved={schemaVersion:FUSION_WORKSPACE_VERSION,open:['fusion'],active:'fusion',
  layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'fusion',kind:'scatterplot',title:FUSION_NAME,policy:'manual',graph:defaultGraphOptions(),request:output.request}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:saved}});
 const reopened=createWorkerService({portableImportsEnabled:true});
 const payload=await reopened('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(payload.configuration.results,saved);
 assert.deepEqual(await reopened('statisticalComputation',output.request),output);
 await assert.rejects(()=>worker('statisticalComputation',{...request,options:{...request.options,
  fusion:{mode:'bubble',sizeColumnId:x}}}),{code:'INVALID_STATISTICAL_REQUEST'});
});

test('2D density uses every pair, preserves a shared group grid, and responds to bandwidth',async()=>{
 const {computeFusionAggregate}=await import('../pyplot/core/scatter-fusion-aggregate.mjs');
 const x=Float64Array.from({length:5000},(_,i)=>Math.sin(i)*Math.cos(i/79)+i/8000);
 const y=Float64Array.from(x,(value,i)=>value*2+.6*Math.cos(i));
 const categories={labels:['Day','Night'],keys:['a','b'],membership:new Uint8Array(x.length).map((_,i)=>i%2)};
 const make=bandwidth=>computeFusionAggregate({x,y},categories,{mode:'density',bandwidth},async()=>{});
 const narrow=await make(.5),wide=await make(2);
 assert.equal(narrow.pooled.n,x.length);
 assert.equal(narrow.groups.reduce((n,group)=>n+group.n,0),x.length);
 assert.deepEqual(narrow.grid,wide.grid);
 assert.ok(narrow.pooled.max>wide.pooled.max);
 assert.ok(narrow.pooled.values.every(value=>Number.isFinite(value)&&value>=0));
 for(let i=0;i<narrow.pooled.values.length;i++)
  assert.ok(Math.abs(narrow.pooled.values[i]-(narrow.groups[0].values[i]+narrow.groups[1].values[i])/2)<1e-15);
});
