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

test('The bubble size key reads typed values, picks round ones, and leaves older settings unchanged',async()=>{
 const {formatBubbleSize,niceSizeValues,normalizeFusion,parseSizeValues}=await import('../pyplot/core/scatter-fusion.mjs');
 assert.deepEqual(parseSizeValues('50k, $100k; 150K 0.2M'),[50000,100000,150000,200000]);
 assert.equal(parseSizeValues('  '),null);
 for(const text of ['50,000','ten','-5'])assert.throws(()=>parseSizeValues(text),{code:'INVALID_STATISTICAL_REQUEST'},text);
 assert.deepEqual(niceSizeValues(302000),[100000,200000,300000]);
 assert.deepEqual(niceSizeValues(1),[.25,.5,.75,1]);
 assert.deepEqual(niceSizeValues(0),[0]);
 assert.deepEqual(niceSizeValues(302000,6),[50000,100000,150000,200000,250000,300000]);
 for(const max of [.037,1,36,99.9,1000,302000,7.3e8])for(let count=1;count<=10;count++){
  const values=niceSizeValues(max,count);
  assert.equal(values.length,count);
  assert.ok(values.at(-1)<=max*(1+1e-9)&&values.at(-1)>max*.75,max+' in '+count);
 }
 assert.deepEqual(normalizeFusion({mode:'bubble',sizeColumnId:'size',sizeKey:{count:6}}).sizeKey,{count:6});
 assert.equal(formatBubbleSize(50000,{prefix:'$',compact:true}),'$50k');
 assert.equal(formatBubbleSize(1250000,{suffix:' kg'}),'1,250,000 kg');
 assert.equal(formatBubbleSize(2500000,{compact:true}),'2.5M');
 const old=normalizeFusion({mode:'bubble',sizeColumnId:'size'});
 for(const key of ['sizeKey','outline','bubbleOpacity','frame','minorGrid'])assert.equal(Object.hasOwn(old,key),false,key);
 assert.deepEqual(normalizeFusion({mode:'bubble',sizeColumnId:'size',sizeKey:{visible:true,title:' ',values:null,position:'auto'}}),old);
 assert.deepEqual(normalizeFusion({mode:'bubble',sizeColumnId:'size',sizeKey:{values:[3,1,3]}}).sizeKey,{values:[1,3]});
 for(const extra of [{sizeKey:{values:[]}},{sizeKey:{count:0}},{sizeKey:{count:11}},{sizeKey:{count:2.5}},{sizeKey:{values:[-1]}},{sizeKey:{prefix:'too long to use'}},{sizeKey:{position:'left'}},{outline:'thick'},{bubbleOpacity:0},{frame:1}])
  assert.throws(()=>normalizeFusion({mode:'bubble',sizeColumnId:'size',...extra}),{code:'INVALID_STATISTICAL_REQUEST'});
});

test('Size key circles match the bubbles, stay clear of the legend, and move above a narrow chart',async()=>{
 const {bubbleDiameter,normalizeFusion}=await import('../pyplot/core/scatter-fusion.mjs');
 const {fusionSizeKey}=await import('../pyplot/core/scatter-fusion-key.mjs');
 const {createPlotlyThemeTemplate}=await import('../pyplot/core/plotly-theme-adapter.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const graph=defaultGraphOptions(),template=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
 const sizes={values:new Float64Array([302000]),max:302000,excluded:0,label:'Earnings'};
 const values=[50000,100000,150000,200000,250000,300000];
 const make=(size,changes={},options=graph)=>{
  const settings=normalizeFusion({mode:'bubble',sizeColumnId:'size',maxSize:70,sizeKey:{values,prefix:'$',compact:true},...changes});
  return {settings,key:fusionSizeKey({fusion:{settings,sizes}},options,template,String,{...size,margin:{l:56,r:22,t:16,b:62},legendCount:3})};
 };
 const {settings,key}=make({width:900,height:600});
 const diameters=shapes=>shapes.map(shape=>shape.x1-shape.x0);
 assert.equal(key.shapes.length,6);
 diameters(key.shapes).forEach((size,i)=>assert.ok(Math.abs(size-bubbleDiameter(values[i],sizes,settings))<1e-9));
 assert.deepEqual(key.annotations.map(item=>item.text),['Earnings','$50k','$100k','$150k','$200k','$250k','$300k']);
 for(let i=1;i<6;i++)assert.ok(key.shapes[i].y1<key.shapes[i-1].y0,'Circles do not overlap');
 assert.ok(key.shapes[0].y1<-60,'The key starts below three legend entries');
 assert.ok(key.margin.r>70);
 assert.ok(-key.shapes[5].y0<=600-16,'The last circle stays inside the chart');
 const tight=make({width:900,height:490}).key;
 assert.equal(tight.shapes.length,6);
 assert.ok(tight.margin.r>70,'The key stays on the right while it fits');
 const narrow=make({width:380,height:700}).key;
 assert.equal(narrow.margin.r,22);
 assert.ok(narrow.margin.t>16);
 assert.match(make({width:380,height:290}).key.note,/Make the chart larger/);
 const far=make({width:900,height:600},{sizeKey:{values:[100000,9e6]}}).key;
 assert.equal(far.shapes.length,1);
 assert.match(far.note,/too far above the largest Earnings/);
 assert.equal(make({width:900,height:600},{sizeKey:{visible:false}}).key,null);
 assert.equal(make({width:900,height:600},{},{...graph,formatting:{adaptive:{legend:'hide'}}}).key,null);
});
