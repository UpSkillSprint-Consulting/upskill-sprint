const assert=require('node:assert/strict');
const {test}=require('node:test');
const {JSDOM}=require('jsdom');

async function fixture(rows){
  const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
  const worker=createWorkerService();
  const dataset=worker('register',{input:{name:'Capability reference',source:{kind:'sample'},columns:[
    {name:'Diameter',type:'number'},{name:'Batch',type:'text'},{name:'Period',type:'text'},
  ],rows}});
  const [measurement,subgroup,period]=dataset.columns.map(({id})=>id);
  const run=options=>worker('statisticalComputation',{schemaVersion:1,method:'capability',methodVersion:1,
    source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:measurement},
    options:{specifications:{lsl:7,usl:15,target:11},...options}});
  return {worker,run,subgroup,period,createWorkerService};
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
