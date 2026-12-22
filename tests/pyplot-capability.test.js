const assert=require('node:assert/strict');
const {test}=require('node:test');
const {JSDOM}=require('jsdom');

async function fixture(rows,extraColumns=[]){
  const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
  const worker=createWorkerService();
  const dataset=worker('register',{input:{name:'Capability reference',source:{kind:'sample'},columns:[
    {name:'Diameter',type:'number'},{name:'Batch',type:'text'},{name:'Period',type:'text'},...extraColumns,
  ],rows}});
  const [measurement,subgroup,period,...replicates]=dataset.columns.map(({id})=>id);
  const run=options=>worker('statisticalComputation',{schemaVersion:1,method:'capability',methodVersion:1,
    source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:measurement},
    options:{specifications:{lsl:7,usl:15,target:11},...options}});
  return {worker,run,measurement,subgroup,period,replicates,createWorkerService};
}

const near=(value,reference)=>assert.ok(Math.abs(value-reference)<1e-8,value+' should match '+reference);

test('normal capability separates overall and pooled within estimates, counts limit boundaries in spec and retains source rows',async()=>{
  const {run,subgroup,period}=await fixture([[7,'A','P'],[9,'A','P'],[11,'B','P'],[13,'B','P'],
    [10,'A','C'],[12,'A','C'],[14,'B','C'],[16,'B','C'],[null,'B','C'],[25,'X','Other']]);
  const {result}=await run({mode:'normal',subgroupColumnId:subgroup,periodColumnId:period,prior:'P',current:'C',
    scenario:{lsl:6,usl:17,target:11}});
  assert.deepEqual([result.excluded,result.otherPeriod],[1,1]);
  const [prior,current]=result.periods;
  near(prior.overall,Math.sqrt(20/3));
  near(prior.variation.within,Math.sqrt(2));
  near(prior.approved.overall.potential,8/(6*Math.sqrt(20/3)));
  near(prior.approved.potential.centered,3/(3*Math.sqrt(2)));
  assert.equal(prior.approved.observed.below,0);
  assert.equal(current.approved.observed.above,1);
  assert.equal(current.scenario.observed.total,0);
  assert.deepEqual([...current.rows],[5,6,7,8]);
  const oneSide=(await run({specifications:{usl:16}})).result.periods[0].approved;
  assert.equal(oneSide.overall.potential,null);
  assert.equal(oneSide.overall.centered,oneSide.overall.upper);
  assert.equal(oneSide.observed.above,1);
  const individual=(await run({periodColumnId:period,prior:'P',current:'C'})).result.periods[0];
  near(individual.variation.within,2/1.1283791670955126);
});

test('between/within capability uses unequal-size random effects rather than overall SD',async()=>{
  const {run,subgroup}=await fixture([[7,'A','P'],[9,'A','P'],[10,'B','P'],[12,'B','P'],[14,'B','P']]);
  const result=(await run({mode:'between-within',subgroupColumnId:subgroup})).result.periods[0];
  // SSE=10, SSB=19.2, n0=2.4 from two groups of sizes 2 and 3.
  near(result.variation.within,Math.sqrt(10/3));
  near(result.variation.between,Math.sqrt((19.2-10/3)/2.4));
  near(result.variation.combined,Math.sqrt(10/3+(19.2-10/3)/2.4));
  await assert.rejects(()=>run({mode:'between-within'}),{code:'INVALID_STATISTICAL_REQUEST'});
  const singleton=(await run({mode:'between-within',subgroupSize:10})).result.periods[0];
  assert.equal(singleton.variation.combined,null);
  assert.equal(singleton.approved.potential,null);
});

test('nonnormal capability computes exponential tail PPM directly and supports both index methods and unavailable fits',async()=>{
  const {run}=await fixture([[1,'A','P'],[2,'A','P'],[3,'A','P'],[4,'A','P'],[5,'A','P']]);
  for(const indexMethod of ['z','iso']){
    const {result}=await run({mode:'nonnormal',distribution:'exponential',indexMethod,specifications:{lsl:1,usl:150}});
    const period=result.periods[0],fit=period.approved.overall;
    near(fit.expected.below,1-Math.exp(-1/3));
    assert.ok(fit.expected.above>0);
    assert.ok(Math.abs(fit.expected.above/Math.exp(-50)-1)<1e-12);
    assert.equal(period.approved.potential,null);
    if(indexMethod==='iso')near(fit.potential,149/(3*(Math.log(.99865)-Math.log(.00135))));
  }
  const constant=await fixture(Array.from({length:5},()=>[4,'A','P']));
  const {result}=await constant.run({mode:'nonnormal'});
  assert.equal(result.periods[0].models.overall,null);
  assert.match(result.periods[0].warnings[0],/No eligible distribution/);
});

test('custom tolerance rescales normal and nonnormal indices while preserving fitted defect rates',async()=>{
  const {run}=await fixture([[1,'A','P'],[2,'A','P'],[3,'A','P'],[4,'A','P'],[5,'A','P']]);
  const specifications={lsl:1,usl:8,target:4};
  for(const options of [{mode:'normal'},{mode:'nonnormal',distribution:'exponential',indexMethod:'z'}]){
    const initial=(await run({...options,specifications})).result.periods[0].approved;
    const custom=(await run({...options,specifications,sigmaMultiple:8})).result.periods[0].approved;
    near(custom.overall.centered,initial.overall.centered*.75);
    assert.deepEqual(custom.overall.expected,initial.overall.expected);
    assert.equal(custom.overall.zBench,initial.overall.zBench);
    if(options.mode==='normal'){
      near(custom.overall.potential,initial.overall.potential*.75);
      near(custom.overall.cpm,initial.overall.cpm*.75);
      near(custom.potential.potential,initial.potential.potential*.75);
    }
  }
  const iso=(await run({mode:'nonnormal',distribution:'exponential',indexMethod:'iso',specifications,sigmaMultiple:4})).result.periods[0].approved;
  const tail=.0227501319481792;
  near(iso.overall.potential,7/(3*(Math.log1p(-tail)-Math.log(tail))));
  await assert.rejects(()=>run({sigmaMultiple:0}),{code:'INVALID_STATISTICAL_REQUEST'});
});

test('confidence level and sidedness determine Wilson and chi-square bounds',async()=>{
  const {run}=await fixture([[8,'A','P'],[10,'A','P'],[15,'A','P']]);
  const specifications={lsl:7,usl:14};
  const result=async(confidenceSide,confidenceLevel=90)=>(await run({specifications,confidenceLevel,confidenceSide})).result.periods[0];
  const lower=await result('lower'),upper=await result('upper'),twoSided=await result('two-sided');
  const p=1/3,z=1.2815515655446004,weight=z*z/3;
  const center=(p+weight/2)/(1+weight),radius=z*Math.sqrt(p*(1-p)/3+weight/12)/(1+weight);
  near(lower.approved.observed.interval[0],center-radius);
  near(upper.approved.observed.interval[1],center+radius);
  assert.equal(lower.approved.observed.interval[1],null);
  assert.equal(upper.approved.observed.interval[0],null);
  const index=twoSided.approved.overall.potential;
  near(lower.spreadIntervals.pp[0],index*Math.sqrt(-Math.log(.9)));
  near(upper.spreadIntervals.pp[1],index*Math.sqrt(-Math.log(.1)));
  assert.equal(lower.spreadIntervals.pp[1],null);
  assert.equal(upper.spreadIntervals.pp[0],null);
  assert.ok(twoSided.approved.observed.interval[0]<lower.approved.observed.interval[0]);
  assert.ok((await result('upper',99)).approved.observed.interval[1]>upper.approved.observed.interval[1]);
  await assert.rejects(()=>result('upper',100),{code:'INVALID_STATISTICAL_REQUEST'});
});

test('nonnormal parameter overrides preserve fixed values and estimate the remaining parameters',async()=>{
  const {run}=await fixture([[1,'A','P'],[2,'A','P'],[3,'A','P'],[4,'A','P'],[5,'A','P']]);
  const options={mode:'nonnormal',distribution:'exponential-2',specifications:{lsl:1,usl:5}};
  const manual=(await run({...options,fitParameters:{source:'manual',values:{threshold:.5}}})).result.periods[0];
  assert.equal(manual.models.overall.parameters.threshold,.5);
  near(manual.models.overall.parameters.scale,2.5);
  near(manual.approved.overall.expected.above,Math.exp(-4.5/2.5));
  const numerical=(await run({...options,distribution:'weibull',fitParameters:{source:'manual',values:{shape:2}}})).result.periods[0];
  assert.equal(numerical.models.overall.parameters.shape,2);
  assert.ok(Math.abs(numerical.models.overall.parameters.scale-Math.sqrt(11))<1e-4);
  assert.ok(Number.isFinite(numerical.models.overall.aicc));
  const fixed=(await run({...options,fitParameters:{source:'historical',values:{scale:2,threshold:0}},diagnostics:true})).result.periods[0];
  assert.equal(fixed.models.overall.historical,true);
  assert.equal(fixed.models.overall.aicc,undefined);
  near(fixed.approved.overall.expected.above,Math.exp(-2.5));
  assert.ok(fixed.diagnostics.pValue>0&&fixed.diagnostics.pValue<=1);
  const invalid=(await run({...options,fitParameters:{source:'manual',values:{threshold:1.1}}})).result.periods[0];
  assert.equal(invalid.models.overall,null);
  assert.match(invalid.warnings[0],/threshold excludes observations/);
  await assert.rejects(()=>run({...options,fitParameters:{source:'historical',values:{threshold:0}}}),{code:'INVALID_STATISTICAL_REQUEST'});
  await assert.rejects(()=>run({...options,distribution:'auto',fitParameters:{source:'manual',values:{threshold:0}}}),{code:'INVALID_STATISTICAL_REQUEST'});
});

test('fitted capability bootstrap honors confidence level, direction, fixed parameters and scenario limits',async()=>{
  const rows=Array.from({length:32},(_,i)=>[-2*Math.log(1-(i+.5)/32),'A','P']);
  const {run}=await fixture(rows);
  const options={mode:'nonnormal',distribution:'exponential',indexNaming:'aiag-vda',processStage:'machine',
    indexMethod:'iso',fittedIndexIntervals:true,specifications:{lsl:.25,usl:6},scenario:{usl:5}};
  const fit=async overrides=>(await run({...options,...overrides})).result.periods[0];
  const central=await fit({confidenceLevel:90});
  const wider=await fit({confidenceLevel:95});
  const lower=await fit({confidenceLevel:95,confidenceSide:'lower'});
  const upper=await fit({confidenceLevel:95,confidenceSide:'upper'});
  const [low,high]=central.approved.fittedIntervals.centered;
  assert.ok(low<central.approved.overall.centered&&central.approved.overall.centered<high);
  const [oneLow,noHigh]=lower.approved.fittedIntervals.centered;
  const [noLow,oneHigh]=upper.approved.fittedIntervals.centered;
  near(oneLow,low);near(oneHigh,high);
  assert.equal(noHigh,null);assert.equal(noLow,null);
  assert.ok(wider.approved.fittedIntervals.centered[0]<low&&wider.approved.fittedIntervals.centered[1]>high);
  assert.equal(central.scenario.fittedIntervals.potential,undefined);
  assert.deepEqual(central.scenario.fittedIntervals.centered,central.scenario.fittedIntervals.upper);
  assert.equal(central.fittedIntervalStatus.replicates,1999);
  const constrained=await fit({distribution:'exponential-2',indexMethod:'z',fitParameters:{source:'manual',values:{threshold:0}}});
  const unconstrained=await fit({indexMethod:'z'});
  assert.deepEqual(constrained.approved.fittedIntervals,unconstrained.approved.fittedIntervals);
  const historical=await fit({fitParameters:{source:'historical',values:{scale:2}}});
  assert.match(historical.fittedIntervalStatus.reason,/All fit parameters are fixed/);
  assert.equal(historical.approved.fittedIntervals,undefined);
  assert.match((await fit({confidenceLevel:99.99})).fittedIntervalStatus.reason,/cannot resolve/);
  const {capabilityCsv,capabilityWorksheet}=await import('../pyplot/core/capability-render.mjs');
  const data=await run({...options,confidenceLevel:95,confidenceSide:'upper'});
  assert.match(capabilityCsv(data,{}).join(''),/"Approved Pmk.G","Percentile bootstrap",95,"upper",,/);
  assert.doesNotMatch(capabilityCsv(data,{formatting:{capability:{fittedConfidence:false}}}).join(''),/Percentile bootstrap/);
  const sheet=capabilityWorksheet(data,{},['fittedConfidence']);
  const names=sheet.columns.map(({name})=>name);
  assert.equal(sheet.rows[0][names.indexOf('Pmk.G lower bound')],null);
  near(sheet.rows[0][names.indexOf('Pmk.G upper bound')],high);
});

test('historical worksheet parameters restore from the pinned revision and AIAG/VDA names flow into storage',async()=>{
  const {worker,run,replicates:[historical],period,createWorkerService}=await fixture(
    [[1,'A','P',2],[2,'A','P',3],[3,'A','P',null],[4,'A','P',null],[5,'A','C',null],[6,'A','C',null]],
    [{name:'Historical estimates',type:'number'}]);
  const options={mode:'nonnormal',distribution:'weibull',indexMethod:'iso',indexNaming:'aiag-vda',processStage:'machine',
    fitParameters:{source:'column',columnId:historical},specifications:{lsl:1,usl:7},scenario:{lsl:.5,usl:8},
    periodColumnId:period,prior:'P',current:'C'};
  const data=await run(options);
  for(const period of data.result.periods)assert.deepEqual(period.models.overall.parameters,{shape:2,scale:3});
  const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
  const {CAPABILITY_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
  const {capabilityCsv,capabilityWorksheet}=await import('../pyplot/core/capability-render.mjs');
  const graph={...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),capability:{defectUnits:'percent'}}};
  const results={schemaVersion:CAPABILITY_WORKSPACE_VERSION,open:['capability'],active:'capability',
    layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},documents:[
      {id:'capability',kind:'capability',title:'Capability',request:data.request,policy:'manual',graph},
    ]};
  const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
  const restored=createWorkerService({portableImportsEnabled:true});
  const archive=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
  const reopened=await restored('statisticalComputation',archive.configuration.results.documents[0].request);
  assert.deepEqual(reopened,data);
  const stored=capabilityWorksheet(reopened,graph,['fit','indices','defects']);
  assert.equal(stored.rows.length,4);
  const names=stored.columns.map(({name})=>name);
  assert.equal(stored.rows[0][names.indexOf('Shape')],2);
  assert.equal(stored.rows[0][names.indexOf('Scale')],3);
  assert.equal(stored.rows[1][names.indexOf('Specifications')],'What-if');
  assert.ok(names.includes('Pmk.G')&&names.includes('Zm.LSL')&&names.includes('Total expected (%)'));
  assert.ok(!names.includes('Mean'));
  assert.match(capabilityCsv(data,graph).join(''),/"Pmk.G"/);
  const worksheet=await worker('register',{input:stored,registrationKey:'test_capability_statistics'});
  assert.equal(worksheet.rowCount,4);
  assert.equal(worksheet.source.parentDatasetId,data.request.source.datasetId);
  for(const [processStage,expected] of [['performance','Ppk.Z'],['capability','Cpk.Z']]){
    const named=await run({...options,indexMethod:'z',processStage});
    assert.ok(capabilityWorksheet(named,graph,['indices']).columns.some(({name})=>name===expected));
  }
});

test('measurements across columns form one subgroup per row and retain exact cell provenance',async()=>{
  const {run,measurement,period,replicates}=await fixture([[7,'A','P',9,null],[10,'A','P',12,14],[2,'B','C',4,20]],
    [{name:'Repeat',type:'number'},{name:'Third',type:'number'}]);
  const options={mode:'between-within',additionalMeasurementIds:replicates,periodColumnId:period,prior:'P',current:'C',
    specifications:{lsl:8,usl:13}};
  const data=await run(options);
  const [prior,current]=data.result.periods;
  assert.equal(data.result.excluded,1);
  assert.deepEqual([...prior.values],[7,9,10,12,14]);
  assert.deepEqual([...prior.rows],[1,1,2,2,2]);
  assert.deepEqual([...prior.measurementIndices],[0,1,0,1,2]);
  assert.deepEqual(data.result.measurementColumns.map(column=>column.id),[measurement,...replicates]);
  near(prior.variation.within,Math.sqrt(10/3));
  near(prior.variation.combined,Math.sqrt(10/3+(19.2-10/3)/2.4));
  assert.equal(current.approved.observed.below,2);
  assert.equal(current.approved.observed.above,1);
  const nonnormal=await run({...options,mode:'nonnormal',distribution:'weibull'});
  assert.equal(nonnormal.result.periods[0].models.overall.id,'weibull');
  await assert.rejects(()=>run({...options,additionalMeasurementIds:[measurement]}),{code:'INVALID_STATISTICAL_REQUEST'});
  await assert.rejects(()=>run({...options,subgroupSize:2}),{code:'INVALID_STATISTICAL_REQUEST'});
  const {renderCapability,capabilityCsv}=await import('../pyplot/core/capability-render.mjs');
  const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
  const graph={...defaultGraphOptions(),formatting:{capability:{defectUnits:'percent',confidence:true}}};
  const csv=capabilityCsv(data,graph).join('');
  assert.match(csv,/"Observed %"/);
  assert.match(csv,/"Prior · P","Performance %","Total",2,40,/);
  assert.match(csv,/"Prior · P","Approved observed defects","Wilson",95,"two-sided"/);
  const {window}=new JSDOM('<main></main>');
  const jumped=[];
  try{
    const host=window.document.querySelector('main');
    const chart=renderCapability(window.document,host,data,graph,(source,row)=>jumped.push([source.columnId,row]));
    [...host.querySelectorAll('button')].find(button=>button.textContent==='Prior · P · Approved · Above USL').click();
    host.querySelector('tbody button').click();
    assert.deepEqual(jumped,[[replicates[1],2]]);
    assert.match(host.querySelector('tbody').textContent,/Third14/);
    chart.dispose();
  }finally{window.close();}
});

test('probability plot exports a finite 95% envelope and a distribution heading',async()=>{
  const {run}=await fixture([[1,'A','P'],[2,'A','P'],[3,'A','P'],[4,'A','P'],[5,'A','P']]);
  const data=await run({mode:'nonnormal',distribution:'exponential'});
  const {betaQuantile}=await import('../pyplot/core/probability-distributions.mjs');
  near(betaQuantile(1,2,.025),1-Math.sqrt(.975));
  near(betaQuantile(2,1,.975),Math.sqrt(.975));
  const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
  const {renderCapability}=await import('../pyplot/core/capability-render.mjs');
  const graph={...defaultGraphOptions(),title:'Diameter capability',formatting:{capability:{probability:true}}};
  const {window}=new JSDOM('<main></main>');
  try{
    const host=window.document.querySelector('main'),chart=renderCapability(window.document,host,data,graph);
    const svg=decodeURIComponent((await chart.image('svg')).split(',')[1]);
    assert.match(svg,/Diameter capability · Exponential/);
    assert.match(svg,/data-qq-band-type="fitted"/);
    assert.match(svg,/fitted Exponential percentiles/);
    assert.match(svg,/aria-label="Exponential · Estimated from sample"/);
    assert.doesNotMatch(svg,/NaN|Infinity/);
    chart.dispose();
  }finally{window.close();}
});

test('fitted percentile bands cover the Capability distribution catalog, including shifted models',async()=>{
  const {DISTRIBUTIONS,modelQuantile}=await import('../pyplot/core/distribution-fit.mjs');
  const {fittedPercentileEnvelope}=await import('../pyplot/core/capability-percentile-envelope.mjs');
  const parameters={location:1,shape:2,scale:.7,threshold:.25};
  for(const definition of DISTRIBUTIONS){
    const model={...definition,parameters:Object.fromEntries(definition.parameters.map(key=>[key,parameters[key]])),
      ...(definition.shifted&&definition.id!=='exponential-2'?{fixed:{threshold:.25}}:{})};
    const values=Array.from({length:32},(_,i)=>modelQuantile(model,(i+.5)/32)),rows=values.map((_,i)=>i+1);
    const band=await fittedPercentileEnvelope(model,values,rows,async()=>{});
    assert.equal(band.points?.length,32,definition.id+': '+band.reason);
    assert.ok(band.points.every(({x,lo,hi})=>Number.isFinite(lo)&&Number.isFinite(hi)&&hi>=lo&&Number.isFinite(x)));
    const median=band.points[16];
    assert.ok(median.lo<median.x&&median.x<median.hi,definition.id);
  }
  const values=Array.from({length:12},(_,i)=>[1+i*.5,'A','P',1.05+i*.5]);
  const {run,replicates}=await fixture(values,[{name:'Replicate',type:'number'}]);
  const {result}=await run({mode:'nonnormal',distribution:'logistic',additionalMeasurementIds:replicates});
  assert.equal(result.periods[0].percentileEnvelope.grouped,true);
  assert.equal(result.periods[0].percentileEnvelope.points.length,24);
});

test('Weibull fitted percentile limits propagate only estimated parameters',async()=>{
  const {weibullPercentileBand}=await import('../pyplot/core/capability-weibull-band.mjs');
  const values=[1,2,3,4,5],rows=[1,2,3,4,5],shape=2,scale=Math.sqrt(11);
  const model={id:'weibull',parameters:{scale,shape},fixed:{shape}};
  const probability=.5,expected=scale*Math.sqrt(Math.log(2)),margin=1.959963984540054/(shape*Math.sqrt(values.length));
  const {limits}=weibullPercentileBand(model,values,rows),{lo,hi}=limits(probability);
  near(lo,expected*Math.exp(-margin));
  near(hi,expected*Math.exp(margin));
  assert.match(weibullPercentileBand({...model,historical:true},values,rows).reason,/both fixed/);
});

test('Minitab percentile equations agree with independent Normal, Lognormal, Weibull and Exponential limits',async()=>{
  const {likelihoodPercentileLimits,percentileConfidenceLimits}=await import('../pyplot/core/fitted-percentile-limits.mjs');
  const {fitDistribution}=await import('../pyplot/core/distribution-fit.mjs');
  const {referencePercentiles}=await import('../pyplot/core/probability-diagnostic-bands.mjs');
  const {distributionRankPosition}=await import('../pyplot/core/probability-plotting-position.mjs');
  const critical=1.959963984540054,p=.8413447460685429,n=5;
  const values=[1,2,3,4,5],rows=[1,2,3,4,5],sigma=Math.sqrt(2);
  const normal=await fitDistribution(values,'normal');
  let {lo,hi}=likelihoodPercentileLimits(normal,values,rows).limits(p);
  const normalMargin=critical*sigma*Math.sqrt(1.5/n);
  const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7*Math.abs(expected),actual+' should match '+expected);
  close(lo,3+sigma-normalMargin);
  close(hi,3+sigma+normalMargin);
  const logs=values.map(Math.exp),lognormal=await fitDistribution(logs,'lognormal');
  ({lo,hi}=likelihoodPercentileLimits(lognormal,logs,rows).limits(p));
  close(lo,Math.exp(3+sigma-normalMargin));
  close(hi,Math.exp(3+sigma+normalMargin));
  const exponential=await fitDistribution(values,'exponential');
  ({lo,hi}=likelihoodPercentileLimits(exponential,values,rows).limits(.5));
  const exponentialMedian=3*Math.log(2),exponentialMargin=critical/Math.sqrt(n);
  assert.ok(Math.abs(lo-exponentialMedian*Math.exp(-exponentialMargin))<1e-6);
  assert.ok(Math.abs(hi-exponentialMedian*Math.exp(exponentialMargin))<1e-6);
  const shifted=await fitDistribution(values,'exponential-2');
  ({lo,hi}=likelihoodPercentileLimits(shifted,values,rows).limits(.5));
  const shiftedMedian=1+2*Math.log(2);
  const shiftedMargin=critical*2*Math.log(2)/Math.sqrt(n)/shiftedMedian;
  near(lo,shiftedMedian*Math.exp(-shiftedMargin));
  near(hi,shiftedMedian*Math.exp(shiftedMargin));
  const weibull=await fitDistribution(values,'weibull',async()=>{},{shape:2});
  ({lo,hi}=likelihoodPercentileLimits(weibull,values,rows).limits(.5));
  const weibullMedian=Math.sqrt(11*Math.log(2)),weibullMargin=critical/(2*Math.sqrt(n));
  const {lo:fixedLo,hi:fixedHi}=likelihoodPercentileLimits({...weibull,parameters:{scale:Math.sqrt(11),shape:2}},values,rows).limits(.5);
  near(fixedLo,weibullMedian*Math.exp(-weibullMargin));
  near(fixedHi,weibullMedian*Math.exp(weibullMargin));
  assert.ok(lo<weibullMedian&&hi>weibullMedian);
  assert.deepEqual(percentileConfidenceLimits(-2,.25,false),{lo:-2-critical/2,hi:-2+critical/2});
  for(const [i,point] of referencePercentiles(normal,n).entries()){
    near(point.probability,(i+.7)/(n+.4));
    near(point.probability,distributionRankPosition(i,i+1,n));
  }
  near(distributionRankPosition(0,2,n),1.2/(n+.4));
});

test('Normal and Between/Within capability render fitted Q–Q and probability-paper bands',async()=>{
  const {run}=await fixture([[1,'A','P'],[2,'A','P'],[3,'B','P'],[4,'B','P'],
    [5,'C','P'],[6,'C','P'],[7,'D','P'],[8,'D','P']]);
  const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
  const {renderCapability}=await import('../pyplot/core/capability-render.mjs');
  const {window}=new JSDOM('<main></main>');
  try{
    const host=window.document.querySelector('main');
    for(const mode of ['normal','between-within']){
      const data=await run({mode,...(mode==='between-within'?{subgroupSize:2}:{})});
      const period=data.result.periods[0];
      near(period.probabilityModel.parameters.scale,Math.sqrt(6));
      assert.equal(period.percentileEnvelope.points.length,8);
      for(const probabilityView of ['qq','probability']){
        const graph={...defaultGraphOptions(),formatting:{capability:{probability:true,probabilityView}}};
        const chart=renderCapability(window.document,host,data,graph);
        assert.match(host.textContent,probabilityView==='qq'?/Probability plot \(Q–Q\) · Normal/:/Cumulative probability/);
        assert.ok(host.querySelector('[data-qq-band-type="fitted"]'));
        const badCoordinate=[...host.querySelector('svg').querySelectorAll('*')].flatMap(node=>
          [...node.attributes].filter(({name,value})=>/^(?:x|y|[cr][xy]|[xy][12]|points|d)$/.test(name)&&/NaN|Infinity/.test(value))
            .map(({name,value})=>node.tagName+' '+name+'='+value));
        assert.deepEqual(badCoordinate,[]);
        chart.dispose();
      }
    }
  }finally{window.close();}
});

test('the published Minitab calcium example matches P1 estimates and displayed fitted limits',async()=>{
  const {fitDistribution,fitProbabilityGammaThreshold,modelQuantile,prepareDistributionSample,probabilityFitModel}=await import('../pyplot/core/distribution-fit.mjs');
  const {likelihoodPercentileLimits}=await import('../pyplot/core/fitted-percentile-limits.mjs');
  // CalciumContent.MWX from the Minitab Individual Distribution Identification example.
  const values=[53.2,49.4,56.5,58.1,50,49.1,52.2,49.5,56,51.5,54.5,53.6,47.4,50.4,48.4,52.6,50.4,
    51.8,49.8,54.6,50.7,51.9,52.3,48.2,47.5,54.9,52.8,47.7,48.4,48.8,50.2,46.8,47.8,50.5,48.5,
    51.8,49.2,48.6,47.5,48.5,50.8,51.8,49.1,46.9,54.2,53.5,47.4,48.5,54.8,50.5].sort((a,b)=>a-b);
  const rows=values.map((_,i)=>i+1);
  const expected=[
    ['normal',44.3502,42.9,45.8],['lognormal',44.7566,43.5,46.1],['lognormal-3',46.5678,45.7,47.4],
    ['exponential',.5104,.4,.7],['exponential-2',46.7596,46.7,46.8],['weibull',40.2775,38,42.7],
    ['weibull-3',46.8668,46.7,47.2],['smallest-extreme',38.611,35.5,41.7],['largest-extreme',46.1898,45.4,47],
    ['gamma',44.6902,43.4,46],['gamma-3',46.5932,46.2,47],
    ['logistic',43.2434,41.4,45],['loglogistic',43.7806,42.3,45.3],['loglogistic-3',46.5059,45.5,47.7],
  ];
  const checkpoint=async()=>{};
  const prepared=await prepareDistributionSample(values,checkpoint);
  for(const [id,percentile,lower,upper] of expected){
    const base=await fitDistribution(values,id);
    const model=probabilityFitModel(await fitProbabilityGammaThreshold(base,prepared,checkpoint),values.length);
    if(id==='gamma-3')assert.ok(Math.abs(model.parameters.threshold-45.88376)<.001);
    assert.ok(Math.abs(modelQuantile(model,.01)-percentile)<.001,id+' percentile');
    const {lo,hi}=likelihoodPercentileLimits(model,values,rows).limits(.01);
    assert.equal(Number(lo.toFixed(1)),lower,id+' lower limit');
    assert.equal(Number(hi.toFixed(1)),upper,id+' upper limit');
  }
  const {run}=await fixture(values.map(value=>[value,'A','P']));
  const data=await run({mode:'nonnormal',distribution:'gamma-3'});
  const period=data.result.periods[0];
  assert.ok(Math.abs(period.probabilityModel.parameters.threshold-45.88376)<.001);
  assert.equal(period.percentileEnvelope.thresholdConditional,true);
});

test('Capability probability paper retains a historical exponential threshold observation',async()=>{
  const {run}=await fixture([[5,'A','P'],[5,'A','P'],[6,'A','P'],[7,'A','P'],[9,'A','P']]);
  const data=await run({mode:'nonnormal',distribution:'exponential-2',
    fitParameters:{source:'historical',values:{threshold:5,scale:2}}});
  const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
  const {renderCapability}=await import('../pyplot/core/capability-render.mjs');
  const {window}=new JSDOM('<main></main>');
  try{
    const host=window.document.querySelector('main');
    const graph={...defaultGraphOptions(),formatting:{capability:{probability:true,probabilityView:'probability'}}};
    const chart=renderCapability(window.document,host,data,graph);
    const boundary=[...host.querySelectorAll('[data-probability-boundary]')];
    assert.equal(boundary.length,2);
    assert.equal(boundary[0].getAttribute('cx'),boundary[1].getAttribute('cx'));
    assert.notEqual(boundary[0].getAttribute('cy'),boundary[1].getAttribute('cy'));
    assert.doesNotMatch(decodeURIComponent((await chart.image('svg')).split(',')[1]),/NaN|Infinity/);
    chart.dispose();
  }finally{window.close();}
});

test('grouped Weibull Q–Q band clips support limits without compressing the points',async()=>{
  const measures=[[98.5,99.2,99.7],[98.8,99.6,100.2],[99.7,100.2,100.7],[100,100.5,101],
    [100.4,100.9,101.3],[101,101.4,102.4],[99.6,100.1,100.6],[98.9,99.4,99.8]];
  const {run,replicates}=await fixture(measures.map(([first,second,third])=>[first,'A','P',second,third]),
    [{name:'Diameter 2',type:'number'},{name:'Diameter 3',type:'number'}]);
  const data=await run({mode:'nonnormal',distribution:'weibull',additionalMeasurementIds:replicates,
    specifications:{lsl:99,usl:102,target:100.5}});
  const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
  const {renderCapability}=await import('../pyplot/core/capability-render.mjs');
  const {window}=new JSDOM('<main></main>');
  try{
    const host=window.document.querySelector('main');
    const graph={...defaultGraphOptions(),formatting:{capability:{probability:true,probabilityBandType:'reference'}}};
    const chart=renderCapability(window.document,host,data,graph);
    const svg=host.querySelector('svg');
    const points=[...svg.querySelectorAll('circle')].filter(point=>point.textContent.startsWith('Fitted quantile'));
    const plottedY=points.map(point=>Number(point.getAttribute('cy')));
    assert.equal(plottedY.length,24);
    assert.ok(Math.max(...plottedY)-Math.min(...plottedY)>50,'Q–Q points should use the plot height');
    assert.match(svg.querySelector('[data-capability-qq-band]').getAttribute('clip-path'),/^url\(#/);
    assert.match(svg.textContent,/Shading extends beyond the displayed range/);
    const reference=svg.querySelector('[data-qq-band-type="reference"]').getAttribute('points');
    chart.dispose();
    graph.formatting.capability.probabilityBandType='fitted';
    const fitted=renderCapability(window.document,host,data,graph);
    assert.match(host.textContent,/95% confidence band for fitted Weibull percentiles/);
    assert.match(host.textContent,/accounts for dependence within rows/);

    assert.notEqual(host.querySelector('[data-qq-band-type="fitted"]').getAttribute('points'),reference);
    fitted.dispose();
    graph.formatting.capability.probabilityView='pp';
    const pp=renderCapability(window.document,host,data,graph);
    assert.match(host.textContent,/Probability plot \(P–P\)/);
    assert.match(host.textContent,/Empirical probability/);
    assert.ok(host.querySelector('[data-qq-band-type="fitted"]'));
    pp.dispose();
  }finally{window.close();}
});

test('saved capability restores the report choice, limits, scenario and comparison with printable SVG and source-row drill-down',async()=>{
  const {worker,run,subgroup,period,createWorkerService}=await fixture([[4,'A','P'],[9,'A','P'],[11,'B','P'],[13,'B','P'],
    [10,'A','C'],[12,'A','C'],[14,'B','C'],[16,'B','C']]);
  const result=await run({mode:'between-within',subgroupColumnId:subgroup,periodColumnId:period,prior:'P',current:'C',
    scenario:{lsl:5,usl:17}});
  const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
  const {CAPABILITY_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
  const {renderCapability,capabilityCsv}=await import('../pyplot/core/capability-render.mjs');
  const graph={...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),capability:{layout:'dashboard',bars:false,barColor:'#164085'},
    chartSize:{width:900,height:700,locked:true}}};
  const results={schemaVersion:CAPABILITY_WORKSPACE_VERSION,open:['capability'],active:'capability',
    layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},documents:[
      {id:'capability',kind:'capability',title:'Capability',request:result.request,policy:'manual',graph},
    ]};
  const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
  const restored=createWorkerService({portableImportsEnabled:true});
  const archive=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
  assert.deepEqual(archive.configuration.results.documents[0].graph,graph);
  const data=await restored('statisticalComputation',archive.configuration.results.documents[0].request);
  assert.deepEqual(data,result);
  const {window}=new JSDOM('<main></main>');
  try{
    const host=window.document.querySelector('main'),chart=renderCapability(window.document,host,data,graph);
    const svg=decodeURIComponent((await chart.image('svg')).split(',')[1]);
    assert.match(svg,/Current − Prior/);
    assert.doesNotMatch(svg,/NaN|Infinity/);
    assert.equal(host.querySelectorAll('[data-capability-drill]').length,0);
    [...host.querySelectorAll('button')].find(button=>button.textContent==='Prior · P · Approved · Below LSL').click();
    assert.match(host.querySelector('tbody').textContent,/14/);
    assert.match(capabilityCsv(data).join(''),/Expected overall PPM/);
    chart.dispose();
  }finally{window.close();}
});

test('normal residual probability bands separate fitted scale from the conditional reference',async()=>{
  const {regressionProbabilityBand}=await import('../pyplot/core/regression-probability-bands.mjs');
  const x=Array.from({length:16},(_,i)=>i),centerX=7.5;
  const xx=x.reduce((sum,value)=>sum+(value-centerX)**2,0);
  const leverage=x.map(value=>1/16+(value-centerX)**2/xx);
  const ols={df:14,regular:true,residualSE:2,xx,centerX,scaleX:1};
  const fitted=regressionProbabilityBand(ols,x,leverage,false,'fitted');
  const reference=regressionProbabilityBand(ols,x,leverage,false,'reference');
  assert.equal(fitted.points.length,x.length);
  assert.match(fitted.label,/fitted normal percentile/);
  assert.match(reference.label,/residual reference/);
  assert.ok(reference.points.every(({lo,hi})=>Number.isFinite(lo)&&Number.isFinite(hi)&&hi>=lo));
  assert.notDeepEqual(fitted.points,reference.points);
  assert.match(regressionProbabilityBand(ols,x,leverage,true,'fitted').reason,/unit scale/);
});
