const assert=require('node:assert/strict');
const {test}=require('node:test');
const {JSDOM}=require('jsdom');

const fixture=[
  ['normal',{location:4,scale:2},5,.6914624613],
  ['lognormal',{location:1,scale:.5},Math.exp(1.25),.6914624613],
  ['lognormal-3',{location:1,scale:.5,threshold:7},7+Math.exp(1.25),.6914624613],
  ['gamma',{shape:2,scale:3},3,1-2/Math.E],
  ['gamma-3',{shape:2,scale:3,threshold:7},10,1-2/Math.E],
  ['exponential',{scale:2},2,1-1/Math.E],
  ['exponential-2',{scale:2,threshold:7},9,1-1/Math.E],
  ['smallest-extreme',{location:4,scale:2},4,1-1/Math.E],
  ['weibull',{shape:2.5,scale:3},3,1-1/Math.E],
  ['weibull-3',{shape:2.5,scale:3,threshold:7},10,1-1/Math.E],
  ['largest-extreme',{location:4,scale:2},4,1/Math.E],
  ['logistic',{location:4,scale:2},6,1/(1+Math.exp(-1))],
  ['loglogistic',{shape:3,scale:2},4,8/9],
  ['loglogistic-3',{shape:3,scale:2,threshold:7},11,8/9],
];

test('all 14 distribution CDFs and quantiles agree with analytical and independent reference values',async()=>{
  const {DISTRIBUTIONS,distributionDefinition,modelCdf,modelQuantile,probabilityScore,fitDistribution}=await import('../pyplot/core/distribution-fit.mjs');
  assert.deepEqual(DISTRIBUTIONS.map(d=>d.id),fixture.map(([id])=>id));
  for(const [id,parameters,x,expected] of fixture){
    const {family}=distributionDefinition(id),model={id,family,parameters};
    assert.ok(Math.abs(modelCdf(model,x)-expected)<2e-7,id+' CDF');
    assert.ok(Math.abs(modelQuantile(model,expected)-x)<1e-5,id+' quantile');
    assert.ok(probabilityScore(model,.1)<probabilityScore(model,.9),id+' axis');
    if(parameters.threshold!==undefined)assert.equal(modelCdf(model,parameters.threshold-1),0,id+' support');
    const sample=Float64Array.from({length:180},(_,i)=>modelQuantile(model,(i+.5)/180));
    const fit=await fitDistribution(sample,id);
    assert.equal(fit.reason,undefined,id+' fit: '+fit.reason);
    assert.ok(Number.isFinite(fit.aicc),id+' AICc');
    for(const p of [.1,.5,.9]){
      const actual=modelCdf({...fit},modelQuantile(model,p));
      assert.ok(Math.abs(actual-p)<.04,id+' effective fit at p='+p+' got '+actual);
    }
  }
  const constant=Float64Array.of(3,3,3,3,3);
  assert.match((await fitDistribution(constant,'normal')).reason,/equal/);
  assert.match((await fitDistribution(Float64Array.of(-3,-1,1,3,5),'weibull')).reason,/positive/);
});

test('three chart commands share eligible observations, fitted parameters and a restorable source pin',async()=>{
  const {PLOT_COMMANDS,PLOT_FAMILIES}=await import('../pyplot/core/application-commands.mjs');
  const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
  const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
  const {DISTRIBUTION_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
  const {renderDistributionPlot,distributionCsv,distributionSummary}=await import('../pyplot/core/distribution-render.mjs');
  const methods=['ecdf','probability','ecdf-probability'];
  for(const [method,family] of methods.map((method,index)=>[method,index===2?'PlotFusion':'Distribution Analysis'])){
    const id='graph.'+method;
    assert.deepEqual(PLOT_FAMILIES.filter(entry=>entry.charts.includes(id)).map(entry=>entry.label),[family]);
    assert.equal(PLOT_COMMANDS.filter(command=>command.id===id).length,1);
  }
  assert.equal(PLOT_COMMANDS.find(command=>command.id==='graph.ecdf-probability').label,'ECDF + Probability Plot');
  const worker=createWorkerService();
  const dataset=worker('register',{input:{name:'Observed groups',source:{kind:'sample'},
    columns:[{name:'Value',type:'number'},{name:'Batch',type:'text'}],
    rows:[[1,'A'],[2,'A'],[2,'A'],[3,'A'],[4,'A'],[null,'A'],[7,'B'],[8,'B'],[10,'B'],[11,'B'],[12,'B']]}});
  const [column,category]=dataset.columns;
  const source={datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:column.id};
  const config={schemaVersion:1,methodVersion:1,source};
  const group={layout:'category',columnIds:[column.id],categoryColumnId:category.id};
  const levels=await worker('statisticalComputation',{...config,method:'ecdf',options:{...group,listGroups:true}});
  const selection={...group,groupKeys:levels.result.levels.map(level=>level.key)};
  const settings={...selection,distribution:'normal',confidence:.95,lookup:2,percentile:80,specLimits:{lower:2,upper:3}};
  const outputs=await Promise.all(methods.map(method=>worker('statisticalComputation',{...config,method,options:settings})));
  assert.deepEqual(outputs[0].result,outputs[1].result);
  assert.deepEqual(outputs[1].result,outputs[2].result);
  const [a,b]=outputs[2].result.groups;
  assert.deepEqual(a.ecdf,[[1,.2],[2,.6],[3,.8],[4,1]]);
  assert.equal(a.points[1][2],2);
  assert.deepEqual(a.rankPoints.slice(1,3),[[2,1.7/5.4],[2,2.7/5.4]]);
  assert.equal(a.lookup.empirical,.6);
  assert.equal(a.percentile.empirical,3);
  assert.deepEqual(a.spec,{below:1,above:1});
  assert.equal(b.lookup.empirical,0);
  assert.equal(a.model.parameters.location,2.4);
  assert.equal(outputs[2].observations.excluded.missing,1);
  const {window}=new JSDOM('<main></main>');
  const host=window.document.querySelector('main');
  const {defaultPlotFormatting,normalizeGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
  const format={...defaultPlotFormatting(true),distribution:{step:{color:'#980010',width:3},marker:{color:'#129092',size:4},
    fit:{color:'#1050a0',dash:'solid'},band:{color:'#ed9020',opacity:.3},view:{layout:'single',groupKey:a.key}}};
  const graph=normalizeGraphOptions({...defaultGraphOptions(),legend:true,title:'Group distribution',formatting:format},{distribution:true});
  for(const [i,expected] of [[0,['ecdf']],[1,['probability']],[2,['ecdf','probability']]]){
    const changes=[];
    const chart=renderDistributionPlot(window.document,host,outputs[i],graph,view=>changes.push(view));
    assert.deepEqual([...host.querySelectorAll('[data-distribution-panel]')].map(panel=>panel.dataset.distributionPanel),expected);
    if(i>0)assert.equal(host.querySelectorAll('[data-distribution-mark="marker"]').length,5);
    const svg=decodeURIComponent((await chart.image('svg')).split(',')[1]);
    assert.doesNotMatch(svg,/NaN|Infinity/);
    if(i===2){
      const picker=host.querySelector('select');
      assert.equal(picker.value,'0');
      assert.equal(host.querySelector('[data-distribution-mark="step"]').getAttribute('stroke'),'#980010');
      assert.equal(host.querySelector('[data-distribution-mark="marker"]').getAttribute('fill'),'#129092');
      assert.equal(host.querySelector('[data-distribution-mark="fit"]').hasAttribute('stroke-dasharray'),false);
      assert.equal(host.querySelector('[data-distribution-mark="band"]').getAttribute('fill-opacity'),'0.3');
      assert.equal(host.querySelectorAll('[data-spec-limit]').length,4);
      assert.match(host.textContent,/Outside specification.*2 of 5 \(40%\)/);
      const probe=host.querySelector('input[aria-label="Probe measurement"]');
      probe.value='2';probe.dispatchEvent(new window.Event('input'));
      assert.equal(host.querySelectorAll('[data-distribution-cursor][visibility="visible"]').length,2);
      assert.match(host.querySelector('output').textContent,/observed 60%/);
      picker.value='panels';picker.dispatchEvent(new window.Event('change'));
      assert.deepEqual(changes,[{layout:'panels'}]);
      assert.equal(host.querySelectorAll('[data-distribution-panel="probability"]').length,2);
      const narrowSvg=host.querySelector('svg');
      assert.equal(new Set([...narrowSvg.querySelectorAll('clipPath')].map(clip=>clip.id)).size,4);
    }
    chart.dispose();
  }
  for(const [view,output] of [['qq',outputs[1]],['pp',outputs[2]]]){
    const diagnosticGraph={...graph,formatting:{...graph.formatting,distribution:{...graph.formatting.distribution,
      probabilityView:view,probabilityBand:'none'}}};
    const chart=renderDistributionPlot(window.document,host,output,diagnosticGraph);
    const probe=host.querySelector('input[aria-label="Probe measurement"]');
    probe.value='1';probe.dispatchEvent(new window.Event('input'));
    assert.match(host.querySelector('output').textContent,view==='qq'?/observed 20%, fitted 10\.97%/:
      /observed 20%, ECDF fitted 8\.491%, probability fitted 10\.97%/);
    const cursor=host.querySelector('[data-probability-view="'+view+'"] [data-distribution-cursor]');
    assert.equal(cursor.getAttribute('visibility'),'visible');
    assert.ok(Number.isFinite(Number(cursor.getAttribute('x1'))));
    chart.dispose();
  }
  for(const full of [true,false]){
    const rows=distributionCsv(outputs[2],{full}).join('').split('\r\n');
    const tied=rows.filter(row=>row.startsWith('"A","probability point",2,'));
    assert.deepEqual(tied.map(row=>Number(row.split(',')[3])),[1.7/5.4,2.7/5.4]);
    assert.ok(tied.every(row=>row.split(',')[8]==='1'));
    assert.equal(rows.filter(row=>row.startsWith('"A","empirical CDF",2,')).length,1);
  }
  distributionSummary(window.document,outputs[2],host);
  assert.match(host.textContent,/Anderson–Darling/);
  assert.match(distributionCsv(outputs[2]).join(''),/selected fit/);
  window.close();

  const result={id:'combo',title:'ECDF + Probability Plot',kind:'ecdf-probability',request:outputs[2].request,policy:'manual',graph};
  const results={schemaVersion:DISTRIBUTION_WORKSPACE_VERSION,open:['combo'],active:'combo',
    layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},documents:[result]};
  const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
  const restored=createWorkerService({portableImportsEnabled:true});
  const native=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
  assert.deepEqual(native.configuration.results,results);
  assert.deepEqual((await restored('statisticalComputation',result.request)).result,outputs[2].result);

  const known=await worker('statisticalComputation',{...config,method:'probability',
    options:{...selection,distribution:'weibull-3',historical:{scale:3,shape:2,threshold:2}}});
  assert.equal(known.result.groups[0].model.historical,true);
  assert.equal(known.result.groups[0].support,3);
  assert.equal(known.result.groups[0].ad,null);
  const {distributionSeries}=await import('../pyplot/core/distribution-plot.mjs');
  const large=await distributionSeries(Float64Array.from({length:12000},(_,i)=>i),
    {distribution:'normal',lookup:2999,percentile:50},async()=>{});
  assert.ok(large.ecdf.length<=1602);
  const exportData={result:{groups:[{...large,label:'Large group',n:12000}]}};
  const full=distributionCsv(exportData).join('').split('\r\n');
  const displayed=distributionCsv(exportData,{full:false}).join('').split('\r\n');
  assert.equal(full.filter(row=>row.includes('empirical CDF')).length,12000);
  assert.equal(full.filter(row=>row.includes('probability point')).length,12000);
  assert.equal(displayed.filter(row=>row.includes('empirical CDF')).length,large.ecdf.length);
  assert.equal(displayed.filter(row=>row.includes('probability point')).length,large.rankPoints.length);
  assert.ok(full.some(row=>row.includes('"empirical CDF",2999,0.25,')));
  assert.equal(large.lookup.empirical,.25);
  assert.equal(large.percentile.empirical,5999);
  assert.ok(Math.abs(large.model.parameters.location-5999.5)<1e-8);
  const ranked=await distributionSeries(Float64Array.from({length:70},(_,i)=>(i-34.5)/10),
    {distribution:'auto',lookup:null,percentile:null},async()=>{});
  assert.equal(ranked.ranking.length,14);
  assert.ok(ranked.model?.aicc===ranked.ranking[0].aicc);
  assert.match(ranked.ranking.find(fit=>fit.id==='weibull').reason,/positive/);
  const progress=[];
  const comparison=await worker('statisticalComputation',{...config,method:'ecdf-probability',
    options:{...selection,distribution:'auto',comparisonCandidates:['weibull','normal','gamma']}},
    undefined,(complete,total)=>progress.push([complete,total]));
  assert.equal(comparison.result.groups[0].ranking.length,3);
  assert.ok(progress.some(([step,total])=>step===2&&total===7));
  assert.deepEqual(progress.at(-1),[7,7]);
  assert.deepEqual(comparison.request.options.comparisonCandidates,['normal','gamma','weibull']);
  await assert.rejects(()=>worker('statisticalComputation',{...config,method:'ecdf-probability',
    options:{...selection,distribution:'auto',comparisonCandidates:['normal','normal']}}),{code:'INVALID_STATISTICAL_REQUEST'});
  await assert.rejects(()=>worker('statisticalComputation',{...config,method:'ecdf-probability',
    options:{...selection,distribution:'auto',diagnostics:{level:.95}}}),{code:'INVALID_STATISTICAL_REQUEST'});
  await assert.rejects(()=>worker('statisticalComputation',{...config,method:'ecdf-probability',
    options:{...settings,specLimits:{lower:3,upper:2}}}),{code:'INVALID_STATISTICAL_REQUEST'});
  const previewDom=new JSDOM('<main></main>'),previewHost=previewDom.window.document.querySelector('main');
  const {distributionDefinition}=await import('../pyplot/core/distribution-fit.mjs');
  const {document}=previewDom.window;
  const graphView=renderDistributionPlot(document,previewHost,comparison,graph);
  const groupModel=comparison.result.groups[0],alternate=groupModel.ranking.find(fit=>fit.id!==groupModel.model.id&&!fit.reason);
  const picker=previewHost.querySelector('select');picker.value='panels';picker.dispatchEvent(new previewDom.window.Event('change'));
  const label='Preview '+distributionDefinition(alternate.id).label+' for A';
  const button=previewHost.querySelector('button[aria-label="'+label+'"]');
  assert.ok(button);
  button.click();
  assert.equal(button.getAttribute('aria-pressed'),'true');
  assert.ok(distributionCsv(comparison).join('').includes('"previewed fit",,,"'+alternate.id+'"'));
  assert.equal(previewHost.querySelectorAll('[data-distribution-panel="probability"]').length,2);
  graphView.dispose();
  const restyled=renderDistributionPlot(document,previewHost,comparison,{...graph,title:'Restyled'});
  assert.equal([...previewHost.querySelectorAll('button')].find(element=>element.getAttribute('aria-label')===button.getAttribute('aria-label')).getAttribute('aria-pressed'),'true');
  restyled.dispose();
  previewDom.window.close();
});

test('Anderson–Darling simulation distinguishes close and poor fits and bounds fitted percentiles',async()=>{
  const {distributionSeries}=await import('../pyplot/core/distribution-plot.mjs');
  const {modelQuantile,distributionDefinition}=await import('../pyplot/core/distribution-fit.mjs');
  const model={id:'normal',family:'normal',parameters:{location:10,scale:2}};
  const values=Float64Array.from({length:72},(_,i)=>modelQuantile(model,(i+.5)/72));
  const options={distribution:'normal',lookup:null,percentile:90,diagnostics:{level:.95},specLimits:{lower:7,upper:13}};
  const compute=(sample,changes={})=>distributionSeries(sample,{...options,...changes},async()=>{});
  const result=await compute(values);
  assert.ok(result.diagnostics.pValue>.9);
  assert.equal(result.diagnostics.usable,199);
  const {low,high,level}=result.diagnostics.interval;
  assert.equal(level,.95);
  const truePercentile=modelQuantile(model,.9);
  assert.ok(low>truePercentile-1&&high<truePercentile+1&&low<truePercentile&&truePercentile<high);
  assert.deepEqual((await compute(values)).diagnostics,result.diagnostics);
  const outliers=Float64Array.from(values,(value,i)=>i>60?value+100:value);
  assert.ok((await compute(outliers)).diagnostics.pValue<=.01);
  for(const test of ['ks','cvm']){
    const changes={diagnostics:{level:.95,test}};
    assert.ok((await compute(values,changes)).diagnostics.pValue>.9,test);
    assert.ok((await compute(outliers,changes)).diagnostics.pValue<=.01,test);
  }
  assert.match((await compute(Float64Array.of(0,1,1,3,4))).diagnostics.reason,/Repeated/);
  assert.match((await compute(Float64Array.from({length:1300},(_,i)=>i))).diagnostics.reason,/budget/);
  for(const [id,parameters] of fixture){
    const modeled={id,family:distributionDefinition(id).family,parameters};
    const sample=Float64Array.from({length:24},(_,i)=>modelQuantile(modeled,(i+.5)/24));
    const fit=await compute(sample,{distribution:id,historical:parameters});
    assert.ok(fit.diagnostics.pValue>.6,id);
    assert.equal(fit.diagnostics.interval,undefined,id);
  }
});


test('Distribution Fit Comparison ranks common likelihood families separately and shades the 95% band',async()=>{
  const {PLOT_COMMANDS,PLOT_FAMILIES}=await import('../pyplot/core/application-commands.mjs');
  const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
  const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
  const {renderDistributionPlot,distributionCsv}=await import('../pyplot/core/distribution-render.mjs');
  const {DISTRIBUTION_FIT_COMPARISON:method}=await import('../pyplot/core/distribution-plot-kinds.mjs');
  const {candidateComparisonSets}=await import('../pyplot/core/distribution-fit-candidates.mjs');
  assert.ok(PLOT_COMMANDS.some(command=>command.plotType===method));
  assert.ok(PLOT_FAMILIES.find(family=>family.label==='Distribution Analysis').charts.includes('graph.'+method));
  const worker=createWorkerService();
  const dataset=worker('register',{input:{name:'Observed counts',source:{kind:'sample'},
    columns:[{name:'Count',type:'number'}],rows:[1,1,1,2,2,2,3,3,4,5,6,9,null].map(value=>[value])}});
  const source={datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:dataset.columns[0].id};
  const data=await worker('statisticalComputation',{schemaVersion:1,methodVersion:1,method,source,options:{}});
  assert.equal(data.request.options.confidence,.95);
  const [group]=data.result.groups;
  assert.equal(group.n,12);
  assert.equal(group.ranking.length,30);
  const [continuous,discrete]=candidateComparisonSets(group.ranking);
  for(const candidates of [continuous,discrete]){
    assert.ok(candidates.length>=3);
    assert.ok(candidates.every((candidate,index)=>index===0||candidate.aicc>=candidates[index-1].aicc));
  }
  assert.ok(discrete.some(item=>item.id==='poisson'));
  assert.equal(discrete[0].goodnessOfFit.test,'ks');
  assert.ok(discrete[0].goodnessOfFit.pValue>0&&discrete[0].goodnessOfFit.pValue<=1);
  assert.match(continuous[0].goodnessOfFit.reason,/Repeated measurements/);
  assert.match(group.ranking.find(item=>item.id==='bernoulli').reason,/support/);
  assert.match(group.ranking.find(item=>item.id==='custom-discrete').reason,/user-supplied/);
  assert.ok(continuous.some(item=>Number.isFinite(item.ad)));
  assert.match(distributionCsv(data).join(''),/poisson/);

  const {window}=new JSDOM('<main></main>');
  try{
    const host=window.document.querySelector('main');
    const graph=defaultGraphOptions();
    graph.formatting={distribution:{probabilityBand:'reference'}};
    const chart=renderDistributionPlot(window.document,host,data,graph);
    const panels=()=>[...host.querySelectorAll('[data-distribution-panel="probability"]')];
    assert.equal(panels().length,4);
    assert.ok(panels().every(panel=>panel.querySelector('polygon[data-distribution-mark="band"][fill-opacity]')));
    assert.ok(panels().every(panel=>panel.querySelector('polyline[data-distribution-mark="fit"]:not([stroke-dasharray])')));
    assert.equal(host.querySelectorAll('tbody tr').length,30);
    const picker=host.querySelector('[aria-label="Probability panels"]');
    picker.value='discrete';picker.dispatchEvent(new window.Event('change'));
    assert.equal(panels().length,Math.min(4,discrete.length));
    assert.ok(panels().some(panel=>panel.textContent.includes('Poisson')));
    chart.dispose();
    for(const probabilityView of ['qq','pp']){
      const graph=defaultGraphOptions();
      graph.formatting={distribution:{probabilityView,probabilityBand:'reference'}};
      const diagnostic=renderDistributionPlot(window.document,host,data,graph);
      const panel=host.querySelector('[data-probability-view="'+probabilityView+'"]');
      assert.ok(panel.querySelector('[data-probability-band="reference"]'));
      assert.match(panel.textContent,probabilityView==='qq'?/Fitted quantile/:/Fitted probability/);
      diagnostic.dispose();
    }
    const graphWithFit=defaultGraphOptions();
    graphWithFit.formatting={distribution:{probabilityView:'qq',probabilityBand:'fitted',view:{layout:'overlay',candidateMode:'selected',
      previewFits:[{groupKey:group.key,id:'normal'}]}}};
    const fitted=renderDistributionPlot(window.document,host,data,graphWithFit);
    const exported=decodeURIComponent((await fitted.image('svg')).split(',')[1]);
    assert.match(exported,/data-probability-band="fitted"/);
    fitted.dispose();
  }finally{window.close();}
});

test('probability paper uses shifted log coordinates and retains points at the support boundary',async()=>{
  const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
  const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
  const {renderDistributionPlot}=await import('../pyplot/core/distribution-render.mjs');
  const worker=createWorkerService();
  const dataset=worker('register',{input:{name:'Shifted sample',source:{kind:'sample'},
    columns:[{name:'Value',type:'number'}],rows:[[5],[5],[6],[7],[9],[13]]}});
  const columnId=dataset.columns[0].id;
  const source={datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId};
  const {window}=new JSDOM('<main></main>');
  try{
    const host=window.document.querySelector('main');
    for(const [distribution,historical] of [
      ['exponential-2',{threshold:5,scale:2}],['gamma-3',{threshold:4,shape:2,scale:2}],
    ]){
      const data=await worker('statisticalComputation',{schemaVersion:1,methodVersion:1,method:'probability',source,
        options:{layout:'columns',columnIds:[columnId],distribution,historical}});
      const chart=renderDistributionPlot(window.document,host,data,defaultGraphOptions());
      const panel=host.querySelector('[data-probability-x-scale="log"]');
      const markers=[...panel.querySelectorAll('[data-distribution-mark="marker"]')];
      assert.equal(markers.length,6);
      if(distribution==='exponential-2'){
        assert.equal(panel.querySelectorAll('[data-probability-boundary]').length,2);
        assert.notEqual(markers[0].getAttribute('cy'),markers[1].getAttribute('cy'));
      }else{
        const [a,b,c]=[0,2,4].map(index=>Number(markers[index].getAttribute('cx')));
        assert.ok(Math.abs((b-a)*Math.log(5)-(c-a)*Math.log(2))<1e-8);
      }
      assert.doesNotMatch(decodeURIComponent((await chart.image('svg')).split(',')[1]),/NaN|Infinity/);
      chart.dispose();
    }
    const boundarySheet=worker('register',{input:{name:'Threshold only',source:{kind:'sample'},
      columns:[{name:'Value',type:'number'}],rows:[[5],[5],[5],[5]]}});
    const boundaryColumn=boundarySheet.columns[0].id;
    const boundary=await worker('statisticalComputation',{schemaVersion:1,methodVersion:1,method:'probability',
      source:{datasetId:boundarySheet.id,version:boundarySheet.version,datasetSchemaVersion:boundarySheet.schemaVersion,columnId:boundaryColumn},
      options:{layout:'columns',columnIds:[boundaryColumn],distribution:'exponential-2',historical:{threshold:5,scale:2}}});
    const chart=renderDistributionPlot(window.document,host,boundary,{...defaultGraphOptions(),
      formatting:{distribution:{probabilityBand:'none'}}});
    const markers=[...host.querySelectorAll('[data-probability-boundary]')];
    assert.equal(markers.length,4);
    assert.equal(new Set(markers.map(node=>node.getAttribute('cx'))).size,1);
    assert.equal(new Set(markers.map(node=>node.getAttribute('cy'))).size,4);
    assert.equal(host.querySelectorAll('[data-probability-band]').length,0);
    assert.doesNotMatch(decodeURIComponent((await chart.image('svg')).split(',')[1]),/NaN|Infinity/);
    chart.dispose();
  }finally{window.close();}
});

test('additional numerical candidates recover known distribution curves or discrete parameters',async()=>{
  const {createProbabilityModel,probabilityQuantile}=await import('../pyplot/core/probability-distributions.mjs');
  const {prepareDistributionSample}=await import('../pyplot/core/distribution-fit.mjs');
  const {fitAdditionalCandidate,candidateCdf}=await import('../pyplot/core/distribution-fit-candidates.mjs');
  const checkpoint=async()=>{};
  for(const [id,parameters] of [['beta',[2,4]],['chi-square',[5]],['student-t',[5]],['f',[6,10]],['cauchy',[1,2]],
    ['triangular',[0,1,4]],['binomial',[12,.4]],['negative-binomial',[5,.5]]]){
    const expected=createProbabilityModel(id,parameters);
    const values=Float64Array.from({length:240},(_,i)=>probabilityQuantile(expected,(i+.5)/240));
    const fit=await fitAdditionalCandidate(await prepareDistributionSample(values,checkpoint),id,checkpoint);
    assert.equal(fit.reason,undefined,id);
    assert.ok(Number.isFinite(fit.aicc),id);
    for(const p of [.15,.5,.85]){
      const x=probabilityQuantile(expected,p);
      assert.ok(Math.abs(candidateCdf(fit,x)-expected.cdf(x))<.025,id+' · '+p);
    }
    if(expected.discrete)assert.equal(fit.parameters.values[0],parameters[0],id);
  }
});
