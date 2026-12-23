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

test('Fusion density resists extreme rows and keeps the diffuse group visible on either scale',async()=>{
 const {computeFusionAggregate}=await import('../pyplot/core/scatter-fusion-aggregate.mjs');
 const {fusionBackground}=await import('../pyplot/core/scatter-fusion-render.mjs');
 const {normalizeFusion}=await import('../pyplot/core/scatter-fusion.mjs');
 const {createPlotlyThemeTemplate}=await import('../pyplot/core/plotly-theme-adapter.mjs');
 const pairs=Array.from({length:501},(_,i)=>i===500?[1e6,1e6]:i<100?[.5,.5]:
  [((i-100)%20+.5)/20,(Math.floor((i-100)/20)+.5)/20]);
 const x=Float64Array.from(pairs,pair=>pair[0]),y=Float64Array.from(pairs,pair=>pair[1]);
 const categories={keys:['a','b'],labels:['Concentrated','Spread'],membership:Uint8Array.from(pairs,(_,i)=>Number(i>=100))};
 const settings=normalizeFusion({mode:'density'});
 const fullSettings=normalizeFusion({mode:'density',densityRange:'full',densityScale:'shared'});
 assert.deepEqual(normalizeFusion(fullSettings),fullSettings);
 const auto=await computeFusionAggregate({x,y},categories,settings,async()=>{});
 const full=await computeFusionAggregate({x,y},categories,fullSettings,async()=>{});
 assert.equal(auto.pooled.n,501);
 assert.equal(auto.pooled.outside,1);
 assert.equal(auto.groups[1].outside,1);
 assert.ok(auto.grid.x.at(-1)<2);
 assert.equal(full.pooled.outside,0);
 assert.ok(full.grid.x.at(-1)>1e6);
 const template=createPlotlyThemeTemplate();
 for(const densityScale of [undefined,'shared']){
  const scope=auto.groups[1];
  assert.ok(scope.max<auto.groupMax/8,'old shared cutoff would produce an empty panel');
  const traces=fusionBackground({alignment:{x,y},fusion:{settings:{...settings,densityScale},aggregate:auto,scope}},template);
  assert.ok(traces.some(trace=>trace.name?.startsWith('Density level')));
  assert.equal(traces.at(-1).marker.colorbar.title.text,densityScale==='shared'?'Shared relative density':'Within-group relative density');
 }
});
