const assert=require('node:assert/strict');
const {test}=require('node:test');
const {JSDOM}=require('jsdom');

test('Scatter Matrix preserves full paired statistics, shared bins, and directional fits when sampling',async()=>{
  const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
  const {SCATTER_MATRIX_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
  const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
  const {renderScatterMatrix,scatterMatrixCsv}=await import('../pyplot/core/scatter-matrix-render.mjs');
  const worker=createWorkerService();
  const headers=['Measurement X','Measurement Y','Measurement Z','Constant','Group'];
  const rows=Array.from({length:1002},(_,i)=>[i,2*i+5,i===0?null:-i,4,i<1000?'A':'B']);
  const registered=worker('register',{input:{name:'Grouped matrix reference',source:{kind:'sample'},
    columns:headers.map((name,i)=>({name,type:i===4?'text':'number'})),rows}});
  const ids=registered.columns.map(({id})=>id);
  const request={schemaVersion:1,method:'scatter-matrix',methodVersion:1,
    source:{datasetId:registered.id,version:registered.version,datasetSchemaVersion:registered.schemaVersion,columnId:ids[0]},
    options:{columnIds:ids.slice(0,4),categoryColumnId:ids[4],hoverColumnIds:[ids[4]],missing:'pairwise'}};
  const data=await worker('statisticalComputation',request);
  const {pairs,groups,histogram}=data.result;
  assert.deepEqual(groups.map(group=>group.label),['A','B']);
  assert.equal(pairs[1][0].n,1002);
  assert.equal(pairs[2][0].n,1001);
  assert.equal(pairs[3][0].r,null);
  assert.ok(pairs[1][0].r>1-1e-12);
  assert.ok(pairs[2][0].r<-1+1e-12);
  assert.equal(pairs[1][0].p,0);
  assert.ok(Math.abs(pairs[1][0].forward.all[0].slope-2)<1e-12);
  assert.ok(Math.abs(pairs[1][0].reverse.all[0].slope-.5)<1e-12);
  assert.ok(pairs[1][0].forward.all[0].intervals.confidence.lower.length>75);
  assert.equal(pairs[1][0].forward.groups[1].n,2);
  assert.equal(pairs[1][0].tiles.reduce((a,b)=>a+b),1002);
  assert.equal(pairs[1][0].samples[0].length,300);
  assert.deepEqual(pairs[1][0].samples[1].map(point=>point[2]),[1001,1002]);
  assert.equal(histogram[2][0].reduce((a,b)=>a+b),999);
  assert.deepEqual(data.result.hoverLabels,['Group']);
  assert.deepEqual(data.result.hoverRows.get(1001),['B']);
  const listwise=await worker('statisticalComputation',{...request,options:{...request.options,missing:'listwise'}});
  assert.equal(listwise.result.pairs[1][0].n,1001);
  await assert.rejects(()=>worker('statisticalComputation',{...request,options:{...request.options,categoryColumnId:ids[0]}}),
    {code:'INVALID_STATISTICAL_REQUEST'});

  const {window}=new JSDOM('<main></main>');
  const host=window.document.querySelector('main');
  for(const [upper,lower,diagonal] of [['correlation','points','density'],['points','points','density'],
    ['points','points','histogram'],['density','fit','both'],['none','points','label']]){
    const graph={...defaultGraphOptions(),legend:true,formatting:{...defaultPlotFormatting(true),
      scatterMatrix:{upper,lower,diagonal,intervals:'both',colors:[{key:groups[1].key,color:'#aa4466'}],
        axes:[{id:ids[0],min:5,max:500,reference:38}]}}};
    const view=renderScatterMatrix(window.document,host,data,graph);
    const panel=(a,b)=>host.querySelector('[data-row="'+a+'"][data-column="'+b+'"]');
    assert.equal(panel(0,0).dataset.panelType,diagonal);
    assert.equal(panel(1,0).dataset.panelType,lower);
    assert.equal(panel(0,1)?.dataset.panelType??'none',upper);
    assert.match(host.querySelector('p').textContent,/sampled by category/);
    const svg=decodeURIComponent((await view.image('svg')).split(',')[1]);
    assert.doesNotMatch(svg,/NaN|Infinity/);
    assert.match(svg,/#aa4466/);
    if(lower==='fit')assert.ok(panel(1,0).querySelector('path[fill-opacity="0.19"]'));
    view.dispose();
  }
  assert.match(scatterMatrixCsv(data,defaultGraphOptions()).join(''),/"Measurement X","Measurement Y",1002/);
  window.close();

  const graph={...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),scatterMatrix:{lower:'fit',intervals:'both'}}};
  const results={schemaVersion:SCATTER_MATRIX_WORKSPACE_VERSION,open:['matrix'],active:'matrix',
    layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
    documents:[{id:'matrix',kind:'scatter-matrix',title:'Scatter Matrix',request:data.request,policy:'manual',graph}]};
  const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
  const restored=createWorkerService({portableImportsEnabled:true});
  const archive=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
  assert.deepEqual(archive.configuration.results,results);
  assert.deepEqual((await restored('statisticalComputation',data.request)).result,data.result);
});

test('Scatter Matrix uses distinct configuration validation and checks variable limits',async()=>{
  const {normalizeScatterMatrixOptions}=await import('../pyplot/core/scatter-matrix.mjs');
  const {normalizeScatterMatrixFormat}=await import('../pyplot/core/scatter-matrix-format.mjs');
  const {defaultGraphOptions,defaultPlotFormatting,normalizeGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
  const columns=Array.from({length:13},(_,i)=>'v'+i);
  assert.throws(()=>normalizeScatterMatrixOptions({columnIds:columns},columns[0]),{code:'INVALID_STATISTICAL_REQUEST'});
  assert.doesNotThrow(()=>normalizeScatterMatrixOptions({columnIds:columns.slice(0,12)},columns[0]));
  assert.throws(()=>normalizeScatterMatrixFormat({upper:'none',lower:'none',diagonal:'none'}),{code:'INVALID_RESULT_CONFIGURATION'});
  assert.throws(()=>normalizeScatterMatrixFormat({axes:[{id:'a',min:2,max:1,reference:null}]}),{code:'INVALID_RESULT_CONFIGURATION'});
  assert.throws(()=>normalizeGraphOptions({...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),
    scatterMatrix:{upper:'density'}}}),{code:'INVALID_RESULT_CONFIGURATION'});
});
