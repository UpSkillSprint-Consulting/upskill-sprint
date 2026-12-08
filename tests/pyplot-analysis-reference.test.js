const {test} = require('node:test');
const assert = require('node:assert/strict');
const verification = require('./fixtures/pyplot-reference/phase110-sqlite.json');
const numerical = require('./fixtures/pyplot-reference/phase110-r.json');
const {datasets} = verification;
const service = import('../pyplot/core/worker-service.mjs');

const pin = data => ({datasetId:data.id,version:data.version});
const choose = (data, roles) => Object.fromEntries(Object.entries(roles).map(([role, keys]) => [
  role, keys.map(key => data.ids.get(key))
]));
const open = async () => (await service).createWorkerService();
const call = (dispatch,action,fields,signal,onProgress) =>
  dispatch('analysisData',{action,...fields},signal,onProgress);

function register(dispatch,input) {
  const data = dispatch('register',{input:{
    name: input.domain, source:{kind:'sample'}, columns:input.columns.map(({key,...column}) => column),rows:input.rows
  }});
  return {...data, ids:new Map(input.columns.map(({key},index) => [key,data.columns[index].id]))};
}

function specification(data,analysisId,roles,extras={}) {
  const {pairing,policies,options}=extras;
  return {schemaVersion:1,analysisSchemaVersion:1,analysisId,datasetPin:pin(data),roles:choose(data,roles),
    ...(pairing&&{pairing}),...(policies&&{policies}),...(options&&{options})};
}

function request(selection,{rowSelection,options,kind='auto'}={}) {
  return {providerSchemaVersion:1,selection,rowSelection:rowSelection??{mode:'all'},output:{kind,delivery:'bounded'},
    ...(options&&{options})};
}

const prepare = (dispatch,selection,opts) => call(dispatch,'prepare',{request:request(selection,opts)});

async function pages(dispatch,result,pairId,limit=80) {
  if (!result.handle) return [];
  const rows=[];
  for (;;) {
    const page=await call(dispatch,'page',{handle:result.handle,pairId,offset:rows.length,limit});
    assert.equal(page.exactness,'exact-page');
    assert.equal(page.offset,rows.length);
    assert.equal(page.total,result.diagnostics.outputs.find(output=>output.pairId===pairId).eligible);
    for (const row of page.rows) rows.push({...row, columns:page.columns.map(column=>column.id)});
    if (rows.length===page.total) break;
    assert.ok(page.rows.length>0,'Bounded delivery must advance until its exact total');
    assert.ok(rows.length<page.total,'Bounded delivery cannot exceed the exact total');
  }
  assert.equal(new Set(rows.map(row=>row.rowId)).size,rows.length,'Each output contains unique registry row IDs');
  return rows;
}

function assertAlignment(dispatch,data,rows,expected) {
  assert.deepEqual(rows.map(row=>row.sourceRow),expected);
  // A separate pre-existing data-access route resolves the immutable pin. It
  // supplies identity mappings only. External SQL supplies eligibility/order.
  const source=dispatch('range',{...pin(data),limit:Math.max(1,data.rowCount)});
  const columns=new Map(source.columns.map(column=>[column.column.id,column.values]));
  for(const row of rows) {
    const index=row.sourceRow-1;
    assert.equal(row.rowId,source.rowIds[index]);
    for(const [i,id] of row.columns.entries()){
      assert.ok(columns.has(id),'Every output column is present in the same pinned version');
      const value=row.values[i];
      if(value.state==='valid')assert.deepEqual(value.value,columns.get(id)[index]);
      else assert.equal(value.value,null);
    }
  }
}

async function release(dispatch,result) {
  if(result.handle) await call(dispatch,'release',{handle:result.handle});
}

test('Phase 1.10 SQLite A–C and O verify exact row identities, pair ordering, optional-role states and scope conservation',async t=>{
  for(const item of verification.pairCases)await t.test(item.id,async()=>{
    const dispatch=await open(),data=register(dispatch,datasets[item.dataset]);
    const spec=specification(data,'scatter',{x:item.x,y:item.y,...item.companions},{
      pairing:{mode:item.mode},policies:{missingValues:item.policy}
    });
    const source=dispatch('range',{...pin(data),limit:Math.max(1,data.rowCount)});
    const result=await prepare(dispatch,spec,item.range&&{rowSelection:{mode:'range',...item.range}});
    assert.equal(result.status,item.expected.pairs.some(pair=>pair.rows.length)?'complete':'empty');
    assert.deepEqual(result.datasetPin,pin(data));
    assert.equal(result.diagnostics.sourceRows,source.total);
    assert.equal(result.diagnostics.selectedRows,item.expected.scoped.length);
    assert.equal(result.diagnostics.excludedByScope,source.total-item.expected.scoped.length);
    assert.deepEqual(result.pairs.map(pair=>[pair.x,pair.y]),item.expected.pairs.map(pair=>[data.ids.get(pair.x),data.ids.get(pair.y)]));
    for (const [index,expected] of item.expected.pairs.entries()) {
      const {pairId}=result.pairs[index], diagnostics=result.diagnostics.outputs.find(output=>output.pairId===pairId);
      assert.equal(diagnostics.eligible,expected.rows.length);
      assert.equal(diagnostics.excluded,item.expected.scoped.length-expected.rows.length);
      assert.equal(Object.values(diagnostics.primaryReasons).reduce((a,b)=>a+b,0),diagnostics.excluded);
      const rows=await pages(dispatch,result,pairId,2);
      assertAlignment(dispatch,data,rows,expected.rows);
      if(item.id==='C-optional-label-and-tooltip'){
        assert.equal(diagnostics.reasons.MISSING_GROUP,1);
        const labelId=data.ids.get('annotation'), tooltipId=data.ids.get('tooltip');
        const read=(row,id)=>row.values[row.columns.indexOf(id)].state;
        assert.deepEqual(rows.map(row=>[read(row,labelId),read(row,tooltipId)]),[
          ['valid','missing'],['missing','valid'],['missing','missing']
        ]);
      }
    }
    assert.deepEqual(dispatch('range',{...pin(data),limit:Math.max(1,data.rowCount)}),source);
    await release(dispatch,result);
  });
});

test('Phase 1.10 SQLite E–F preserve mixed typed identities and collision-safe compound keys',async t=>{
  for(const item of verification.groupQueries)await t.test(item.id,async()=>{
    const dispatch=await open(),data=register(dispatch,datasets[item.dataset]);
    const spec=specification(data,'histogram',{measurement:[item.values],group:item.keys});
    const result=await prepare(dispatch,spec,{kind:'grouped',options:{
      missingGroup:item.preserve?'preserve':'exclude',groupOrder:'first'
    }});
    assert.equal(result.status,'complete');
    const output=result.outputs[0], rows=await pages(dispatch,result,output.pairId);
    assert.deepEqual(output.groups.map(group=>rows.filter(row=>row.groupId===group.id).map(row=>row.sourceRow)),item.expected);
    assert.deepEqual(output.groups.map(group=>group.eligibleCount),item.expected.map(group=>group.length));
    assert.equal(rows.reduce((count,row)=>count+Number(row.groupId>0),0),output.groups.reduce((count,group)=>count+group.eligibleCount,0));
    if(item.preserve)assert.ok(output.groups.some(group=>group.values[0]==='Missing')&&output.groups.some(group=>group.values[0]===null));
    await release(dispatch,result);
  });
});

test('Phase 1.10 D distinguishes bounded censoring preservation, reporting, and exact rejection',async()=>{
  const dispatch=await open(),data=register(dispatch,datasets.environment);
  const spec=specification(data,'histogram',{measurement:['assay']});
  const expected=verification.censoring;
  const excluded=await prepare(dispatch,spec);
  const kept=await pages(dispatch,excluded,'main');
  assertAlignment(dispatch,data,kept,expected.kept);
  assert.deepEqual(excluded.diagnostics.outputs[0].reasons,{CENSORED:3,INVALID:1,MISSING:1});
  await release(dispatch,excluded);
  const preserved=await prepare(dispatch,spec,{options:{censoring:'preserve'}});
  const rows=await pages(dispatch,preserved,'main',1);
  assertAlignment(dispatch,data,rows,expected.preserved);
  assert.deepEqual(rows.map(row=>row.values[0].state),expected.states);
  assert.deepEqual(rows.map(row=>row.values[0].censoring?.upperBound??row.values[0].censoring?.lowerBound??null),expected.limits);
  assert.deepEqual(rows.slice(1).map(row=>[row.values[0].censoring.kind,row.values[0].censoring.source]),[
    ['left','explicit-operator'],['right','explicit-operator'],['left','configured-indicator']
  ]);
  await release(dispatch,preserved);
  const rejected=await prepare(dispatch,specification(data,'histogram',{measurement:['assay']},{policies:{censoredValues:'reject'}}));
  assert.equal(rejected.status,'rejected');
  assert.ok(!rejected.handle);
});

test('Phase 1.10 SQLite G keeps stable ordering, with exact exclusion and secondary key policies',async t=>{
  for(const [ordering,expected] of Object.entries(verification.order))await t.test(ordering,async()=>{
    const dispatch=await open(),data=register(dispatch,datasets.projects);
    const spec=specification(data,'sequence',{measurement:['actual'],time:['time']},{
      policies:{observationOrder:'column-order'},
      options:{orderColumnId:data.ids.get('time'),orderDirection:ordering==='reverse'?'desc':'asc',
        ...(ordering==='primary'?{}:{secondaryOrderColumnId:data.ids.get('tie')}),timeTies:'warn'}
    });
    const result=await prepare(dispatch,spec);
    const rows=await pages(dispatch,result,'main',2);
    assertAlignment(dispatch,data,rows,expected);
    assert.equal(result.diagnostics.outputs[0].excluded,1);
    await release(dispatch,result);
  });
});

test('Phase 1.10 SQLite H fixes membership before exclusions and separates stages and repeated subgroup runs',async t=>{
  for(const [grouping,expected] of Object.entries(verification.subgroups))await t.test(grouping,async()=>{
    const dispatch=await open(),data=register(dispatch,datasets.manufacturing);
    const spec=specification(data,'subgroup',{measurement:['measure'],stage:['stage'],
      ...(grouping==='runs'?{subgroup:['batch']}:{})},{
      options: grouping==='fixed'?{subgroupMode:'fixed',subgroupSize:2,subgroupOrder:'source-order'}:
        {subgroupMode:'identifier',missingSubgroup:'exclude-and-report'}
    });
    const result=await prepare(dispatch,spec);
    assert.equal(result.status,'complete');
    const output=result.outputs[0],rows=await pages(dispatch,result,'main');
    const membership=output.subgroups.map(group=>rows.filter(row=>row.subgroupId===group.id).map(row=>row.sourceRow));
    assert.deepEqual(membership,expected.map(group=>group.eligible));
    assert.deepEqual(output.subgroups.map(group=>group.sourceCount),expected.map(group=>group.members.length));
    assert.deepEqual(output.subgroups.map(group=>group.empty),expected.map(group=>group.eligible.length===0));
    assert.deepEqual(output.stages.map(stage=>[stage.sourceCount,stage.eligibleCount]),[[4,3],[5,grouping==='fixed'?3:2]]);
    assert.ok(rows.every(row=>output.subgroups.find(group=>group.id===row.subgroupId).stageId===row.stageId));
    await release(dispatch,result);
  });
});

const near = (actual,expected) => {
  if (expected===null)return assert.equal(actual,null);
  assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=1e-12+4e-15*Math.abs(expected),
    'Expected '+expected+' within the declared tolerance, got '+actual);
};

test('Phase 1.10 Base R and SQLite I–J agree on compact weighting, exact totals, and overflow behavior',async t=>{
  for(const [name,expected] of Object.entries(numerical.cases))await t.test(name,async()=>{
    const dispatch=await open(),isFrequency=name==='frequency', hasWeights=expected.weights!==null;
    const synthetic={
      domain:'Synthetic numerical reference '+name,
      columns:[{key:'value',name:'Value',type:'number'},{key:'context',name:'Other measurement',type:'number'},
        ...(hasWeights?[{key:'weight',name:'Represented weight',type:isFrequency?'integer':'number'}]:[])],
      rows:expected.values.map((value,index)=>[value,index+1,...(hasWeights?[expected.weights[index]]:[])])
    };
    const data=register(dispatch,synthetic), value=data.ids.get('value'), weights=data.ids.get('weight');
    const spec=isFrequency?specification(data,'histogram',{measurement:['value'],frequency:['weight']}):
      hasWeights?specification(data,'regression',{response:['value'],continuousPredictor:['context'],weight:['weight']},
        {options:{weightType:'analytical'}}):specification(data,'histogram',{measurement:['value']});
    const required=[
      ['count',undefined,undefined,expected.values.length], ['valid-count',value,undefined,expected.values.length],
      ['sum',value,undefined,expected.sum],['mean',value,undefined,expected.mean],
      ['min',value,undefined,expected.minimum],['max',value,undefined,expected.maximum],
      ...(hasWeights?[[isFrequency?'frequency-total':'weight-total',weights,undefined,expected.totalWeight],
        ['weighted-sum',value,weights,expected.weightedSum],['weighted-mean',value,weights,expected.weightedMean]]:[])
    ];
    const aggregates=required.map(([operation,columnId,weightColumnId])=>({
      operation,...(columnId&&{columnId}),...(weightColumnId&&{weightColumnId})
    }));
    const result=await prepare(dispatch,spec,{options:{aggregates}});
    assert.equal(result.status,'complete');
    const rows=await pages(dispatch,result,'main',1);
    assert.equal(rows.length,expected.values.length,'Frequency is a compact column, never duplicated rows');
    const observed=result.outputs[0].aggregates;
    assert.equal(observed.length,required.length);
    for(const [index,entry] of observed.entries()){
      assert.equal(entry.operation,required[index][0]);
      near(entry.value,required[index][3]);
      if(entry.operation==='sum'&&expected.sumOverflow)assert.ok(entry.reason,'Overflow receives a distinct reason');
    }
    if(isFrequency||name==='analytical'){
      const independent=verification.totals[isFrequency?'frequency':'weights'];
      assert.equal(observed[6].value,independent.denominator);
      assert.equal(observed[7].value,independent.numerator);
      near(observed[8].value,independent.mean);
    }
    await release(dispatch,result);
  });
});

test('Phase 1.10 SQLite K rejects invalid count relationships and preserves positive continuous exposure',async t=>{
  const types={
    binomial:{roles:{defectiveCount:['defective'],sampleSize:['sample']},reasons:['DEFECTIVES_EXCEED_SAMPLE_SIZE','INVALID_SAMPLE_SIZE']},
    'count-exposure':{roles:{defectCount:['defects'],exposure:['exposure']},reasons:['INVALID_EXPOSURE']}
  };
  for(const [id,config] of Object.entries(types))await t.test(id,async()=>{
    const dispatch=await open(),data=register(dispatch,datasets.counts);
    const result=await prepare(dispatch,specification(data,id,config.roles));
    const rows=await pages(dispatch,result,'main');
    assertAlignment(dispatch,data,rows,verification.counts[id==='binomial'?'binomial':'exposure']);
    for(const reason of config.reasons)assert.ok(result.diagnostics.outputs[0].reasons[reason]>0);
    if(id==='binomial')assert.equal(result.diagnostics.outputs[0].reasons.DEFECTIVES_EXCEED_SAMPLE_SIZE,1,
      'An out-of-domain or zero denominator must not be counted as a valid binomial comparison');
    assert.equal(result.diagnostics.outputs[0].eligible+result.diagnostics.outputs[0].excluded,data.rowCount);
    await release(dispatch,result);
  });
});

test('Phase 1.10 J and O preserve true zero weights separately from missing and invalid weights',async t=>{
  const cases=[
    {source:datasets.weightMissingZero,reference:verification.totals.weightMissingZero,positions:[1,3]},
    {source:datasets.allWeightsZero,reference:verification.totals.allWeightsZero,positions:[1,2]},
    {source:{...datasets.weightMissingZero,rows:[[1,2,-1],[3,4,1],[5,6,2]]},
      reference:{denominator:3,numerator:13,mean:13/3},positions:[2,3],invalid:true}
  ];
  for (const {source,reference,positions,invalid} of cases) await t.test(source.domain+(invalid?' with a negative weight':''), async step=>{
    const dispatch=await open(),data=register(dispatch,source);
    const selected=specification(data,'regression',{response:['wait'],continuousPredictor:['volume'],weight:['weight']},
      {options:{weightType:'analytical'}});
    const columnId=data.ids.get('wait'),weightColumnId=data.ids.get('weight');
    const result=await prepare(dispatch,selected,{options:{aggregates:[
      {operation:'weight-total',columnId:weightColumnId},{operation:'weighted-sum',columnId,weightColumnId},
      {operation:'weighted-mean',columnId,weightColumnId}
    ]}});
    step.after(()=>release(dispatch,result));
    const rows=await pages(dispatch,result,'main',2);
    assertAlignment(dispatch,data,rows,positions);
    const {aggregates,weights}=result.outputs[0];
    assert.deepEqual(aggregates.slice(0,2).map(metric=>metric.value),[reference.denominator,reference.numerator]);
    near(aggregates[2].value,reference.mean);
    assert.equal(weights.total,reference.denominator);
    assert.equal(weights.zeroCount,rows.filter(row=>row.values[row.columns.indexOf(weightColumnId)].value===0).length);
    if(reference.denominator===0)assert.equal(aggregates[2].reason,'ZERO_TOTAL_WEIGHT');
    if(invalid)assert.equal(result.diagnostics.outputs[0].reasons.INVALID_WEIGHT,1);
  });
});

test('Phase 1.10 L preserves exact historical values after editing and changing the active dataset',async t=>{
  const dispatch=await open(), before=register(dispatch,datasets.history);
  const historical=specification(before,'scatter',{x:['before'],y:['actual']});
  const source=dispatch('range',pin(before));
  const original=await prepare(dispatch,historical);
  t.after(()=>release(dispatch,original));
  const latest=await dispatch('explorerEdit',{...pin(before),rowIndex:1,rowId:source.rowIds[1],columnId:before.ids.get('actual'),value:8});
  assert.equal(latest.version,before.version+1);
  const renamed=await dispatch('manageDatasets',{action:'rename',pin:{id:latest.id,version:latest.version},name:'Revised synthetic project'});
  const latestData={...before,version:renamed.dataset.version};
  const foreign=register(dispatch,datasets.marketing);
  await dispatch('activate',{id:foreign.id});
  const replay=await prepare(dispatch,historical);
  t.after(()=>release(dispatch,replay));
  const revised=await prepare(dispatch,specification(latestData,'scatter',{x:['before'],y:['actual']}));
  t.after(()=>release(dispatch,revised));
  const prior=await pages(dispatch,original,'p1',1), repeated=await pages(dispatch,replay,'p1',2);
  const updated=await pages(dispatch,revised,'p1',3);
  assert.deepEqual(prior,repeated);
  assert.deepEqual(replay.datasetPin,pin(before));
  assert.deepEqual(revised.datasetPin,pin(latestData));
  assert.notEqual(revised.selectionIdentity,replay.selectionIdentity);
  assert.deepEqual(updated.map(row=>row.rowId),prior.map(row=>row.rowId));
  assert.deepEqual(updated.map(row=>row.columns),prior.map(row=>row.columns));
  assert.deepEqual(prior.map(row=>row.values[1].value),[3,6,9]);
  assert.deepEqual(updated.map(row=>row.values[1].value),[3,8,9]);
  assert.deepEqual(dispatch('range',pin(before)),source);
});

test('Phase 1.10 SQLite M verifies values and source-row lineage across five real transformations',async t=>{
  const dispatch=await open(),data=register(dispatch,datasets.derived),lookup=register(dispatch,datasets.lookup);
  const id=name=>data.ids.get(name), field=columnId=>({type:'column',columnId});
  const recipe={
    filtered:{operation:'filter',parameters:{predicate:{type:'comparison',columnId:id('base'),operator:'gte',value:2}},columns:['Base']},
    sorted:{operation:'sort',parameters:{keys:[{columnId:id('base'),direction:'asc'}]},columns:['Base']},
    calculated:{operation:'calculate',parameters:{expression:{type:'call',name:'multiply',args:[field(id('base')),field(id('factor'))]},
      type:'number',outputName:'Result'},columns:['Result']},
    aggregate:{operation:'aggregate',parameters:{groupIds:[id('code')],metrics:[{name:'Sum',method:'sum',columnId:id('base')}]},columns:['Code','Sum']},
    joined:{operation:'join',parameters:{kind:'inner',leftKeys:[id('code')],rightKeys:[lookup.ids.get('code')]},
      columns:['Base','Lookup score'],parents:[data,lookup]}
  };
  const sourcesBefore=[data,lookup].map(item=>dispatch('range',pin(item)));
  for(const [key,configuration] of Object.entries(recipe))await t.test(key,async step=>{
    const {operation,parameters,columns,parents=[data]}=configuration;
    const record={schemaVersion:1,operation,parameters,sourcePins:parents.map(pin),output:{name:'Reference '+key}};
    const preview=await dispatch('transform',{action:'preview',specification:record});
    const saved=await dispatch('transform',{action:'execute',requestKey:'phase110_reference_'+key,token:preview.token,confirmed:true,acceptExpansion:true});
    assert.equal(saved.status,'committed');
    const derived=dispatch('metadata',saved.outputPin);
    const indexed={...derived,ids:new Map(derived.columns.map(column=>[column.name,column.id]))};
    const roles=key==='aggregate'?{group:[columns[0]],measurement:[columns[1]]}:{measurement:columns};
    const result=await prepare(dispatch,specification(indexed,'histogram',roles));
    step.after(()=>release(dispatch,result));
    assert.equal(result.status,'complete');
    assert.equal(result.provenance.sourceKind,'derived');
    assert.deepEqual(result.provenance.parentPin,pin(data));
    assert.deepEqual(result.datasetPin,saved.outputPin);
    const first=await pages(dispatch,result,'main',1), all=await pages(dispatch,result,'main',80);
    assert.deepEqual(first,all);
    assertAlignment(dispatch,indexed,all,verification.derived[key].map((_,position)=>position+1));
    for(const [position,row] of all.entries()){
      const values=columns.map(name=>row.values[row.columns.indexOf(indexed.ids.get(name))].value);
      assert.deepEqual(values,[verification.derived[key][position]].flat());
      const lineage=await dispatch('transform',{action:'lineage',pin:saved.outputPin,row:position});
      assert.equal(lineage.rowId,row.rowId);
      assert.deepEqual(lineage.sources.map(parent=>parent.members.map(member=>member.rowIndex)),verification.derivedLineage[key][position]);
    }
  });
  assert.deepEqual([data,lookup].map(item=>dispatch('range',pin(item))),sourcesBefore);
});

test('Phase 1.10 N range, explicit stable IDs, typed masks and filters agree across chunk sizes',async()=>{
  const dispatch=await open(),data=register(dispatch,datasets.marketing);
  const spec=specification(data,'scatter',{x:['cost'],y:['revenue']});
  const raw=dispatch('range',{...pin(data)});
  const scopes=[
    [{mode:'range',offset:1,count:2},[2,3]],
    [{mode:'ids',ids:[raw.rowIds[2],raw.rowIds[1]]},[2,3]],
    [{mode:'mask',mask:Uint8Array.from([0,1,1,0])},[2,3]],
    [{mode:'filter',filter:{columnId:data.ids.get('campaign'),state:'valid'}},[1,2,4]],
    [{mode:'range',offset:0,count:0},[]]
  ];
  for(const [rowSelection,expected] of scopes){
    const result=await prepare(dispatch,spec,{rowSelection});
    const one=await pages(dispatch,result,'p1',1), two=await pages(dispatch,result,'p1',2);
    assertAlignment(dispatch,data,one,expected);
    assert.deepEqual(one,two);
    assert.equal(result.diagnostics.selectedRows,expected.length);
    assert.equal(result.status,expected.length?'complete':'empty');
    await release(dispatch,result);
  }
});

test('Phase 1.10 SQLite generated patterns verify exact set intersection without shifting data',async()=>{
  const dispatch=await open();
  for(const [index,pattern] of verification.properties.entries()){
    const data=register(dispatch,{domain:'Generated reference '+index,columns:datasets.empty.columns,rows:pattern.rows});
    const result=await prepare(dispatch,specification(data,'scatter',{x:['x'],y:['y']}));
    assertAlignment(dispatch,data,await pages(dispatch,result,'p1',2),pattern.eligible);
    assert.equal(result.diagnostics.outputs[0].eligible,pattern.eligible.length);
    await release(dispatch,result);
    dispatch('delete',{id:data.id,version:data.version});
  }
});
