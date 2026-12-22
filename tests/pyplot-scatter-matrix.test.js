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
  assert.equal(data.result.normalFits[0][0].mean,499.5);
  assert.ok(Math.abs(data.result.normalFits[0][0].deviation-Math.sqrt(1000*1001/12))<1e-10);
  assert.deepEqual(data.result.normalFits[0][1],{mean:1000.5,deviation:Math.SQRT1_2});
  assert.deepEqual(data.result.normalFits[3],[null,null]);
  assert.deepEqual(data.result.boxes[0][0],{q1:249.75,median:499.5,q3:749.25,
    lowerWhisker:0,upperWhisker:999,below:0,above:0,outliers:[]});
  assert.deepEqual(data.result.ecdf[3][0],[[4,0],[4,0],[4,1]]);
  assert.equal(data.result.rugs[0][0].length,160);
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
  const diagonalLayers={
    box:['box'],violin:['violin'],ecdf:['ecdf'],rug:['rug'],'box-violin':['violin','box'],
    'box-histogram':['histogram','box'],'box-density':['density','box'],'box-ecdf':['ecdf','box'],
    'box-normal':['normal','box'],'violin-histogram':['histogram','violin'],'density-rug':['density','rug'],
  };
  for(const [upper,lower,diagonal] of [['correlation','points','density'],['points','points','density'],
    ['points','points','histogram'],['points','points','normal'],['density','fit','both'],['none','points','label'],
    ...Object.keys(diagonalLayers).map(type=>['correlation','points',type])]){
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
    if(diagonalLayers[diagonal]){
      const layers=[...panel(1,1).querySelectorAll('[data-matrix-diagonal-layer]')];
      assert.deepEqual(layers.map(layer=>layer.dataset.matrixDiagonalLayer),diagonalLayers[diagonal]);
      assert.ok(layers.every(layer=>layer.children.length>0));
      if(diagonalLayers[diagonal].includes('box'))assert.match(svg,/Median 499.5/);
      if(diagonalLayers[diagonal].includes('violin')){
        assert.match(panel(3,3).querySelector('[data-matrix-diagonal-layer="violin"]').textContent,/A · Constant value 4/);
      }
      if(diagonalLayers[diagonal].includes('rug')){
        assert.match(layers.at(-1).textContent,/A · 160 rug marks.*B · 2 rug marks/);
      }
    }
    if(diagonal==='normal'){
      assert.equal(panel(0,0).querySelectorAll('[data-normal-fit]').length,1); // The manual X range excludes group B.
      assert.equal(panel(1,1).querySelectorAll('[data-normal-fit]').length,2);
      assert.equal(panel(3,3).querySelectorAll('[data-normal-fit]').length,0);
      assert.match(svg,/Normal fit · mean 499.5/);
    }
    if(lower==='fit')assert.ok(panel(1,0).querySelector('path[fill-opacity="0.19"]'));
    view.dispose();
  }
  assert.match(scatterMatrixCsv(data,defaultGraphOptions()).join(''),/"Measurement X","Measurement Y",1002/);
  window.close();

  const graph={...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),scatterMatrix:{lower:'fit',diagonal:'box-violin',intervals:'both'}}};
  const results={schemaVersion:SCATTER_MATRIX_WORKSPACE_VERSION,open:['matrix'],active:'matrix',
    layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
    documents:[{id:'matrix',kind:'scatter-matrix',title:'Scatter Matrix',request:data.request,policy:'manual',graph}]};
  const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
  const restored=createWorkerService({portableImportsEnabled:true});
  const archive=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
  assert.deepEqual(archive.configuration.results,results);
  assert.deepEqual((await restored('statisticalComputation',data.request)).result,data.result);
});

test('Scatter Matrix sampling preserves alternating bands and group labels report full-data statistics',async()=>{
  const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
  const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
  const {renderScatterMatrix,scatterMatrixSummary}=await import('../pyplot/core/scatter-matrix-render.mjs');
  const worker=createWorkerService();
  const register=async(name,rows,grouped=false)=>{
    const columns=[{name:'X',type:'number'},{name:'Y',type:'number'},...(grouped?[{name:'Group',type:'text'}]:[])];
    const {id,version,schemaVersion,columns:registered}=worker('register',{input:{name,source:{kind:'sample'},columns,rows}});
    const [x,y,group]=registered.map(({id})=>id);
    return worker('statisticalComputation',{schemaVersion:1,method:'scatter-matrix',methodVersion:1,
      source:{datasetId:id,version,datasetSchemaVersion:schemaVersion,columnId:x},
      options:{columnIds:[x,y],...(grouped?{categoryColumnId:group}:{})}});
  };
  const periodic=await register('Alternating bands',Array.from({length:1199},(_,i)=>[i,i%2?100:0]));
  const pair=periodic.result.pairs[1][0],points=pair.samples[0];
  assert.equal(pair.n,1199);
  assert.equal(points.length,600);
  assert.equal(new Set(points.map(point=>point[2])).size,600);
  assert.ok(points.filter(([,y])=>y===100).length>240);
  assert.ok(points.filter(([,y])=>y===0).length>240);
  assert.deepEqual((await worker('statisticalComputation',periodic.request)).result.pairs[1][0].samples,pair.samples);

  const grouped=await register('Pooled and group directions',Array.from({length:24},(_,i)=>{
    const group=Math.floor(i/8),offset=i%8;
    return [group*30+offset,group*30-offset,'Group '+(group+1)];
  }),true);
  const comparison=grouped.result.pairs[1][0];
  assert.ok(comparison.r>.98);
  assert.ok(comparison.withinGroups.every(({r,n,p,q})=>r<-.999999&&n===8&&p<=q));
  assert.equal(grouped.result.groupTestedPairs,3);
  const {window}=new JSDOM('<main></main><aside></aside>');
  try{
    const host=window.document.querySelector('main'),summary=window.document.querySelector('aside');
    const graph={...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),scatterMatrix:{correlationScope:'both',significance:'q',showN:true}}};
    renderScatterMatrix(window.document,host,grouped,graph);
    assert.match(host.querySelector('[data-correlation-scope="pooled"]').textContent,/Pooled: r = 0\.983/);
    assert.deepEqual([...host.querySelectorAll('[data-correlation-scope="group"]')].map(node=>node.firstChild.nodeValue.slice(0,19)),
      ['Group 1: r = -1.000','Group 2: r = -1.000','Group 3: r = -1.000']);
    assert.match(host.querySelector('p').textContent,/adjusted across 3 within-group tests separately/);
    scatterMatrixSummary(window.document,grouped,graph,summary);
    assert.equal(summary.querySelector('details tbody').rows.length,3);
  }finally{window.close();}
});

test('Scatter Matrix density stays with the central cluster and fit bands expand only automatic axes',async()=>{
  const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
  const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
  const {renderScatterMatrix}=await import('../pyplot/core/scatter-matrix-render.mjs');
  const worker=createWorkerService();
  async function analyze(name,rows){
    const dataset=worker('register',{input:{name,source:{kind:'sample'},columns:['X','Y'].map(name=>({name,type:'number'})),rows}});
    const ids=dataset.columns.map(({id})=>id);
    return worker('statisticalComputation',{schemaVersion:1,method:'scatter-matrix',methodVersion:1,options:{columnIds:ids},
      source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:ids[0]}});
  }
  const outlier=await analyze('Central cluster and remote point',[...Array.from({length:99},(_,i)=>[9.5+i/98,i%10]),[10000,5]]);
  const noisy=await analyze('Noisy fit',[[0,0],[1,1],[2,-1],[3,1],[4,-1],[5,0]]);
  const {window}=new JSDOM('<main></main>'),document=window.document,host=document.querySelector('main');
  const render=(data,style)=>{
    host.replaceChildren();
    return renderScatterMatrix(document,host,data,{...defaultGraphOptions(),
      formatting:{...defaultPlotFormatting(true),scatterMatrix:style}});
  };
  try{
    const [x]=outlier.result.variables;
    render(outlier,{axes:[{id:x.id,min:9,max:11,reference:null}]});
    const curve=host.querySelector('[data-row="0"][data-column="0"] path[fill="none"]').getAttribute('d');
    const points=[...curve.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(([,x,y])=>[Number(x),Number(y)]);
    assert.ok(points.length>12);
    const [peak]=points.reduce((a,b)=>a[1]<b[1]?a:b);
    assert.ok(peak>30&&peak<130,curve);
    assert.ok(points.every(([x])=>x>=7&&x<=153));
    assert.ok(outlier.result.density[0][0].base*outlier.result.density[0][0].scale<1);
    const fit={lower:'fit',intervals:'prediction'};
    render(noisy,fit);
    assert.equal(host.querySelector('[data-fit-bands-clipped]'),null);
    const band=host.querySelector('[data-row="1"][data-column="0"] path[fill-opacity="0.1"]').getAttribute('d');
    assert.ok([...band.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].every(([,x,y])=>Number(y)>=7&&Number(y)<=153));
    const y=noisy.result.variables[1].id;
    render(noisy,{...fit,axes:[{id:y,min:-1,max:1,reference:null}]});
    assert.ok(host.querySelector('[data-fit-bands-clipped]'));
    assert.match(host.querySelector('p').textContent,/Fit bands are clipped on 1 panel/);
    render(noisy,{...fit,includeFitBands:false});
    assert.ok(host.querySelector('[data-fit-bands-clipped]'));
  }finally{window.close();}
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
