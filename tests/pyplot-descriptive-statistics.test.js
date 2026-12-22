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
  assert.equal(rows[1].histogram.reduce((sum,count)=>sum+count,0),3);
  assert.deepEqual(result.descriptive.scales[ids[0]].domain,[1,9]);
  assert.equal(rows[0].histogram.length,rows[1].histogram.length);
  assert.equal(result.descriptive.scales[ids[0]].countMax,2);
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

test('the advertised 200 five-level combinations fit with every statistic and both plots selected',async()=>{
  const [{DatasetRegistry},{createStatisticalProfiling}]=await modules;
  const {DESCRIPTIVE_FIELDS,MAX_DESCRIPTIVE_ROWS}=await import('../pyplot/core/descriptive-statistics.mjs');
  const registry=new DatasetRegistry();
  const profiles=createStatisticalProfiling(registry);
  const run=count=>{
    const dataset=registry.register({name:'Large report',source:{kind:'sample'},
      columns:[{name:'Measurement',type:'number'},...['A','B','C','D','E'].map(name=>({name,type:'text'}))],
      rows:Array.from({length:count*8},(_,index)=>[index%8+Math.floor(index/8),
        'N'.repeat(256),'L'.repeat(256),'D'.repeat(256),'O'.repeat(256),('Lot '+Math.floor(index/8)).padEnd(256,'x')])});
    return profiles.run({datasetId:dataset.id,version:dataset.version,kind:'descriptive',columnIds:[dataset.columns[0].id],
      groupIds:dataset.columns.slice(1).map(column=>column.id),metrics:DESCRIPTIVE_FIELDS.map(([key])=>key),graphs:['histogram','box']});
  };
  const {descriptive}=await run(MAX_DESCRIPTIVE_ROWS);
  assert.equal(descriptive.rows.length,MAX_DESCRIPTIVE_ROWS);
  assert.ok(descriptive.rows.every(row=>row.histogram.reduce((sum,count)=>sum+count,0)===8&&row.box));
  await assert.rejects(run(MAX_DESCRIPTIVE_ROWS+1),{code:'OUTPUT_LIMIT'});
});

test('one report table keeps each measurement in its own nested group block',async t=>{
  const [{DatasetRegistry},{createStatisticalProfiling},{createProfileView}]=await modules;
  const {descriptiveSummaryCsv}=await import('../pyplot/core/descriptive-statistics-render.mjs');
  const registry=new DatasetRegistry();
  const dataset=registry.register({name:'Nested groups',source:{kind:'sample'},columns:[
    {name:'Diameter',type:'number'},{name:'Length',type:'number'},{name:'Weight',type:'number',unit:'g'},
    ...['Plant','Line','Shift','Lot','Operator'].map(name=>({name,type:'text'})),
  ],rows:[
    [1,10,100,'Plant A','Line 1','Day','Lot 1','Operator 1'],
    [2,20,200,'Plant A','Line 1','Day','Lot 1','Operator 2'],
    [3,30,300,'Plant A','Line 1','Night','Lot 1','Operator 1'],
    [4,40,400,'Plant A','Line 2','Day','Lot 1','Operator 1'],
    [5,50,500,'Plant B','Line 1','Day','Lot 1','Operator 1'],
  ]});
  const ids=dataset.columns.map(column=>column.id);
  const request={datasetId:dataset.id,version:dataset.version,kind:'descriptive',columnIds:ids.slice(0,2),
    groupIds:ids.slice(3),metrics:['mean']};
  const profiles=createStatisticalProfiling(registry);
  const result=await profiles.run(request);
  const {window}=new JSDOM(readFileSync('pyplot/index.html','utf8'));
  t.after(()=>window.close());
  const {document}=window;
  const view=createProfileView({document,api:{statisticalProfile:profiles.run}});
  view.show('ready');
  view.adopt({...dataset,columnCount:dataset.columns.length});
  view.editResult({...dataset,columnCount:dataset.columns.length},request,'nested-result');
  assert.deepEqual([...document.querySelectorAll('#sp-descriptive select')].map(input=>input.value),request.groupIds);
  const merged=row=>[...row.cells].filter(cell=>cell.rowSpan>1).map(cell=>[cell.textContent,cell.rowSpan]);
  assert.equal(descriptiveSummaryCsv(result.descriptive).split('"Plant A","Line 1","Day","Lot 1",').length-1,4);

  for(const count of [2,3]){
    view.renderResult(await profiles.run({...request,columnIds:ids.slice(0,count)}));
    const measurementTables=[...document.querySelectorAll('#sp-results table')];
    assert.equal(measurementTables.length,1);
    const [measurement]=measurementTables;
    const rows=measurement.tBodies[0].rows;
    assert.deepEqual([...measurement.tHead.rows[0].cells].map(cell=>cell.textContent),['Variable','Plant','Line','Shift','Lot','Operator','Mean']);
    assert.equal(rows.length,count*5);
    for(const [index,name] of ['Diameter','Length','Weight (g)'].slice(0,count).entries()){
      const start=index*5;
      assert.deepEqual(merged(rows[start]),[[name,5],['Plant A',4],['Line 1',3],['Day',2],['Lot 1',2]]);
      assert.equal(rows[start+4].cells[0].textContent,'Plant B');
      assert.equal(rows[start].lastElementChild.textContent,String(10**index));
    }
  }

  view.renderResult(await profiles.run({...request,columnIds:[ids[0]]}));
  const single=document.querySelector('#sp-results');
  assert.equal(single.querySelector('h3').textContent,'Descriptive statistics · Diameter');
  assert.deepEqual([...single.querySelectorAll('thead th')].map(cell=>cell.textContent),['Plant','Line','Shift','Lot','Operator','Mean']);
  const singleRows=[...single.querySelector('table').tBodies[0].rows];
  assert.deepEqual(merged(singleRows[0]),[['Plant A',4],['Line 1',3],['Day',2],['Lot 1',2]]);
  assert.equal(singleRows[4].cells[0].textContent,'Plant B');
});

test('worksheet labels distinguish typed categories and summary CSV preserves numeric precision safely',async()=>{
  const [{DatasetRegistry},{createStatisticalProfiling}]=await modules;
  const {descriptiveSummaryCsv}=await import('../pyplot/core/descriptive-statistics-render.mjs');
  const registry=new DatasetRegistry();
  const dataset=registry.register({name:'Categories',source:{kind:'sample'},columns:[
    {name:'Diameter',type:'number',unit:'mm'},{name:'Date',type:'date'},{name:'Code',type:'mixed'},{name:'Tag',type:'text'}],
    rows:[[-1.234567,20000,1,'=1+1'],[2.345678,20000,'1','=1+1']]});
  const profiles=createStatisticalProfiling(registry);
  const ids=dataset.columns.map(column=>column.id);
  const {descriptive}=await profiles.run({datasetId:dataset.id,version:dataset.version,kind:'descriptive',
    columnIds:ids.slice(0,1),groupIds:ids.slice(1),metrics:['mean','missing']});
  assert.deepEqual(descriptive.rows.map(row=>row.labels),[
    ['2024-10-04','1','=1+1'],['2024-10-04','"1"','=1+1']]);
  const csv=descriptiveSummaryCsv(descriptive);
  assert.match(csv,/"Variable","Date","Code","Tag","Mean","N missing"/);
  assert.match(csv,/"Diameter \(mm\)","2024-10-04","1","'=1\+1",-1\.234567,0/);
  assert.match(csv,/"2024-10-04","""1""","'=1\+1",2\.345678,0/);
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
  assert.deepEqual([...root.querySelectorAll('select')].map(input=>input.value),[...request.groupIds,'']);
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
  assert.equal(output.querySelectorAll('svg').length,0);
  const groups=[...output.querySelectorAll('details > summary')].filter(node=>node.textContent.startsWith('Diameter'));
  for(const label of groups){
    label.parentElement.open=true;
    label.parentElement.dispatchEvent(new window.Event('toggle'));
  }
  assert.match(output.textContent,/Histogram/);
  assert.match(output.textContent,/Box plot/);
  assert.match(output.textContent,/source rows excluded/);
  const charts=groups.map(label=>[...label.parentElement.querySelectorAll('svg')].map(svg=>[...svg.querySelectorAll('text')].map(node=>node.textContent)));
  assert.deepEqual(charts[0],charts[1]);
  assert.ok(charts[0][0].includes('Frequency (count)'));
  assert.ok(charts[0][1].includes('Diameter'));

  view.editResult(dataset,request,'previous-result');
  document.querySelector('#pp-statistical-profile').dispatchEvent(new window.Event('pp-tool-close'));
  view.openStat();
  const newSubmission=next();
  document.querySelector('#sp-form').dispatchEvent(new window.Event('submit',{cancelable:true}));
  assert.equal((await newSubmission).editing,undefined);
});
