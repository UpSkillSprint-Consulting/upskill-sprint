const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {test} = require('node:test');
const {JSDOM} = require('jsdom');

const modules = Promise.all([
  import('../pyplot/core/dataset.mjs'),
  import('../pyplot/core/statistical-profiling.mjs'),
  import('../pyplot/core/profile-view.mjs'),
]);

const sample={
    name:'Inspection sample',source:{kind:'sample'},
    columns:[
      {name:'Diameter',type:'number'}, {name:'Length',type:'number'},
      ...['Site','Line','Shift','Lot'].map(name=>({name,type:'text'})),
    ],
    rows:[
      [3,2,'North','L1','Day','B'], [1,20,'North','L1','Day','A'], [5,4,'North','L1','Day','B'],
      [null,30,'North','L1','Day','A'], [1,40,'North','L1','Day','A'], [9,6,'North','L1','Day','B'],
      [100,100,'North','L1','Day',null],
    ],
};

async function fixture() {
  const [{DatasetRegistry}, {createStatisticalProfiling,validateStatisticalProfileRequest}, {createProfileView}] = await modules;
  const registry = new DatasetRegistry();
  const registered = registry.register(sample);
  const dataset = {...registered,columnCount:registered.columns.length};
  const ids = dataset.columns.map(column=>column.id);
  const request={datasetId:dataset.id,version:dataset.version,kind:'descriptive',columnIds:ids.slice(0,2),
    groupIds:ids.slice(2),metrics:['mean','q1','q3','mode','mssd','missing','eligible','total','percent','cumulativePercent','cumulativeN'],
    graphs:['histogram','box']};
  return {dataset,ids,request,profiles:createStatisticalProfiling(registry),createProfileView,
    validate:input=>validateStatisticalProfileRequest(input,registry)};
}

test('four ordered grouping levels preserve eligibility, worksheet order, and independent variable denominators',async()=>{
  const {profiles,request,ids,validate}=await fixture();
  const result=await profiles.run(request);
  const {levels,excludedGroups,rows}=result.descriptive;
  assert.deepEqual(levels,['Site','Line','Shift','Lot']);
  assert.equal(excludedGroups.missing,1);
  assert.deepEqual(rows.map(row=>[row.variable,row.labels.at(-1),row.metrics.missing,row.metrics.cumulativeN]),
    [['Diameter','A',1,2],['Diameter','B',0,5],['Length','A',0,3],['Length','B',0,6]]);
  assert.equal(rows[0].metrics.percent,40);
  assert.equal(rows[1].metrics.percent,60);
  assert.equal(rows[1].metrics.cumulativePercent,100);
  assert.equal(rows[2].metrics.percent,50);
  assert.equal(rows[0].metrics.mode.count,2);
  assert.deepEqual(rows[0].metrics.mode.values,[1]);
  assert.ok(Math.abs(rows[1].metrics.mssd.value-5)<1e-12);
  assert.equal(rows[1].metrics.q1,4);
  assert.equal(rows[1].metrics.q3,7);
  assert.equal(rows[1].box.median,5);
  assert.equal(rows[1].histogram.bins.reduce((sum,bin)=>sum+bin.count,0),3);
  assert.equal((await profiles.run(request)).cached,true);
  const pooled=await profiles.run({...request,groupIds:[]});
  assert.equal(pooled.descriptive.rows[0].metrics.eligible,6);
  const reversed=await profiles.run({...request,groupIds:request.groupIds.toReversed()});
  assert.deepEqual(reversed.descriptive.levels,['Lot','Shift','Line','Site']);
  for(const options of [{groupIds:[ids[2],ids[2]]},{groupIds:[...request.groupIds,ids[1]]},
    {groupIds:[ids[0]]},{columnIds:[ids[2]]},{metrics:[]},{graphs:['unsupported']}]) {
    assert.throws(()=>validate({...request,...options}),{name:'DataError'});
  }
});

test('workspace persistence keeps the descriptive request and its four grouping levels pinned',async()=>{
  const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
  const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
  const source=createWorkerService();
  const target=createWorkerService({portableImportsEnabled:true});
  const dataset=source('register',{input:sample});
  const ids=dataset.columns.map(column=>column.id);
  const request={datasetId:dataset.id,version:dataset.version,kind:'descriptive',columnIds:ids.slice(0,2),
    groupIds:ids.slice(2),metrics:['mean','cumulativePercent','mssd'],graphs:['box']};
  const expected=await source('statisticalProfile',request);
  source('revise',{id:dataset.id,version:1,patch:{name:'Later dataset version'}});
  const document={id:'descriptive-1',title:'Descriptive statistics',kind:'profile',policy:'manual',request,
    graph:defaultGraphOptions()};
  const results={schemaVersion:1,documents:[document],open:[document.id],active:document.id,
    layout:{navigator:17,results:62,navigatorCollapsed:false,worksheetCollapsed:false}};
  const {blob}=await source('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
  const restored=await target('workspacePersistence',{action:'importPortable',confirmed:true,blob});
  const replay=restored.configuration.results.documents[0].request;
  assert.deepEqual(replay,request);
  assert.deepEqual((await target('statisticalProfile',replay)).descriptive,expected.descriptive);
});

test('Statistical Profile displays configured columns and graphs and restores the selections for editing',async t=>{
  const {dataset,request,profiles,createProfileView}=await fixture();
  const {window}=new JSDOM(readFileSync('pyplot/index.html','utf8'),{pretendToBeVisual:true});
  t.after(()=>window.close());
  const {document}=window;
  let submit;
  const next=()=>new Promise(resolve=>{submit=resolve;});
  const view=createProfileView({document,api:{statisticalProfile:profiles.run},onResult:(config,result,title,editing)=>{
    submit({config,result,title,editing});
    return 'descriptive-result';
  }});
  view.show('ready');
  view.adopt(dataset);
  view.editResult(dataset,request,'previous-result');
  const root=document.querySelector('#sp-descriptive');
  assert.equal(root.hidden,false);
  assert.deepEqual([...root.querySelectorAll('select')].map(input=>input.value),request.groupIds);
  assert.deepEqual([...root.querySelectorAll('input:checked')].map(input=>input.value).sort(),
    [...request.columnIds,...request.metrics,...request.graphs].sort());
  const submitted=next();
  document.querySelector('#sp-form').dispatchEvent(new window.Event('submit',{cancelable:true}));
  const {config,result,editing}=await submitted;
  assert.equal(editing,'previous-result');
  assert.deepEqual(config.groupIds,request.groupIds);
  view.renderResult(result);
  const output=document.querySelector('#sp-results');
  assert.deepEqual([...output.querySelectorAll('thead th')].slice(0,5).map(cell=>cell.textContent),
    ['Variable','Site','Line','Shift','Lot']);
  assert.match(output.textContent,/Histogram/);
  assert.match(output.textContent,/Box plot/);
  assert.match(output.textContent,/source rows excluded/);
});
