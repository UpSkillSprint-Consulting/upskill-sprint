const {test}=require('node:test');
const assert=require('node:assert/strict');
const structures=import('../pyplot/core/analysis-data-structures.mjs');

const observed=(source)=>(row,id)=>{
 const value=source[row][id];
 return value&&typeof value==='object'?value:value===null?{state:'missing',value}:{state:'valid',value};
};
const invalid={state:'invalid',value:null};
const scope=(rowCount)=>Uint32Array.from({length:rowCount},(_,index)=>index);

test('typed compound groups keep numeric, text, boolean, and missing values distinct',async()=>{
 const {partitionAnalysisRows}=await structures;
 const rows=[
  {department:1,region:'US'}, {department:'1',region:'US'}, {department:'001',region:'US'},
  {department:true,region:'US'}, {department:null,region:'US'}, {department:'Missing',region:'US'},
  {department:'A|B',region:'C'}, {department:'A',region:'B|C'}, {department:'A|B',region:'C'}
 ];
 const eligible=[0,1,2,3,4,5,6,7];
 const result=await partitionAnalysisRows(scope(rows.length),eligible,{roles:{group:['department','region']}},observed(rows));
 assert.equal(result.groups.length,8);
 assert.equal(new Set(result.groups.map(group=>group.key)).size,8);
 assert.deepEqual(result.groups[4].values,[null,'US']);
 assert.deepEqual(result.groups[5].values,['Missing','US']);
 assert.deepEqual(Array.from(result.groupIds),[1,2,3,4,5,6,7,8]);
 assert.deepEqual(result.groups[6].examples,[6]);
 assert.equal(result.groups[6].sourceCount,2);
 assert.equal(result.groups[6].eligibleCount,1);
 assert.equal(result.groups[6].excludedCount,1);
 assert.equal(result.groups.reduce((count,group)=>count+group.eligibleCount,0),eligible.length);
 const ordered=await partitionAnalysisRows(scope(3),[0,1,2],{
  roles:{group:['department']},groupOrder:'declared',categoryLevels:new Map([['department',['001',1,'1']]])
 },observed(rows));
 assert.deepEqual(ordered.groups.map(group=>group.values[0]),['001',1,'1']);
 assert.deepEqual(ordered.groups.map(group=>group.id),[3,1,2]);
});

test('facets, ordered colour and graphical labels preserve assignments without visual encoding',async()=>{
 const {partitionAnalysisRows}=await structures;
 const rows=[
  {level:'middle',shape:'A',x:'N',y:'U',label:'<outside>',size:0},
  {level:'first',shape:'B',x:'S',y:'U',label:null,size:4},
  {level:null,shape:'A',x:'S',y:'U',label:'é',size:4}
 ];
 const result=await partitionAnalysisRows(scope(3),scope(3),{
  roles:{colour:['level'],symbol:['shape'],facetRow:['x'],facetColumn:['y'],label:['label'],size:['size'],tooltip:['label','size']},
  options:{colourMode:'ordered'},categoryLevels:new Map([['level',['first','middle']]])
 },observed(rows));
 assert.deepEqual(result.facets.map(facet=>facet.values),[['N','U'],['S','U']]);
 assert.deepEqual(Array.from(result.facetIds),[1,2,2]);
 assert.deepEqual(result.graphical.colour.categories.map(category=>category.values[0]),['first','middle',null]);
 assert.deepEqual(Array.from(result.colourIds),[1,2,3]);
 assert.deepEqual(Array.from(result.symbolIds),[1,2,1]);
 assert.deepEqual(result.graphical.label,['label']);
 assert.deepEqual(result.graphical.tooltip,['label','size']);
 assert.equal(result.trackedBytes>=result.facetIds.byteLength,true);
});

test('order uses stable source ties, explicit secondary time and missing-last placement',async()=>{
 const {orderAnalysisRows}=await structures;
 const rows=[{time:2,secondary:1},{time:1,secondary:4},{time:1,secondary:3},
  {time:null,secondary:0},{time:invalid,secondary:0}];
 const source=scope(rows.length);
 const criteria={keys:[{columnId:'time',direction:'asc'},{columnId:'secondary',direction:'asc'}],
  primaryTimeId:'time',secondaryTimeId:'secondary',tiePolicy:'require-secondary'};
 const sorted=await orderAnalysisRows(source,criteria,observed(rows));
 assert.deepEqual(Array.from(sorted.rows),[2,1,0,3,4]);
 assert.deepEqual(Array.from(source),[0,1,2,3,4]);
 assert.deepEqual(sorted.diagnostics,{duplicateKeys:1,unresolvedTies:0,missingKeys:1,invalidKeys:1});
 const ascending=await orderAnalysisRows(source,{keys:[{columnId:'time',direction:'asc'}],primaryTimeId:'time',tiePolicy:'warn'},observed(rows));
 assert.deepEqual(Array.from(ascending.rows),[1,2,0,3,4]);
 assert.ok(ascending.warnings.some(item=>item.code==='DUPLICATE_TIME'));
 const descending=await orderAnalysisRows(source,{keys:[{columnId:'time',direction:'desc'}]},observed(rows));
 assert.deepEqual(Array.from(descending.rows),[0,1,2,3,4]);
 await assert.rejects(orderAnalysisRows(source,{primaryTimeId:'time',tiePolicy:'reject'},observed(rows)),{code:'DUPLICATE_TIME'});
 rows[2].secondary=4;
 await assert.rejects(orderAnalysisRows(source,criteria,observed(rows)),{code:'UNRESOLVED_TIME_TIES'});
 rows[2].secondary=null;
 await assert.rejects(orderAnalysisRows(source,criteria,observed(rows)),{code:'UNRESOLVED_TIME_TIES'});
});

test('bounded cooperative merging remains stable across native sort runs',async()=>{
 const {orderAnalysisRows}=await structures;
 const source=scope(9000);
 let checkpoints=0;
 const result=await orderAnalysisRows(source,{keys:[{columnId:'order'}]},
  (row)=>({state:'valid',value:row%3}),()=>{checkpoints++;});
 assert.deepEqual(Array.from(result.rows),[...source].sort((a,b)=>a%3-b%3||a-b));
 assert.ok(checkpoints>4);
});

test('fixed subgroups retain pre-exclusion slots and ordered stages limit membership',async()=>{
 const {partitionAnalysisRows}=await structures;
 const rows=Array.from({length:6},()=>({stage:'A'}));
 const result=await partitionAnalysisRows(scope(6),[0,2,3,4,5],{
  roles:{stage:['stage']},options:{subgroupMode:'fixed',subgroupSize:3}
 },observed(rows));
 assert.deepEqual(Array.from(result.subgroupIds),[1,1,2,2,2]);
 assert.deepEqual(Array.from(result.sequencePositions),[1,3,4,5,6]);
 assert.deepEqual(Array.from(result.sequenceGaps),[0,1,0,0,0]);
 assert.deepEqual(result.subgroups.map(({expectedSize,sourceCount,eligibleCount,excludedCount,incomplete,empty})=>
  [expectedSize,sourceCount,eligibleCount,excludedCount,incomplete,empty]),[[3,3,2,1,true,false],[3,3,3,0,false,false]]);
 rows[2].stage='B';rows[3].stage='B';rows[4].stage='B';rows[5].stage='B';
 const split=await partitionAnalysisRows(scope(6),[2,3,4,5],{
  roles:{stage:['stage']},options:{subgroupMode:'fixed',subgroupSize:3}
 },observed(rows));
 assert.deepEqual(split.stages.map(({eligibleCount,sourceCount,empty})=>[eligibleCount,sourceCount,empty]),[[0,2,true],[4,4,false]]);
 assert.deepEqual(split.subgroups.map(({stageId,sourceCount,eligibleCount})=>[stageId,sourceCount,eligibleCount]),[[1,2,0],[2,3,3],[2,1,1]]);
 const reordered=await partitionAnalysisRows([3,4,5,0,1,2],[3,4,5,0,2],{
  roles:{},options:{subgroupMode:'fixed',subgroupSize:3,subgroupOrder:'column-order'}
 },observed(rows));
 assert.deepEqual(Array.from(reordered.subgroupIds),[1,1,1,2,2]);
});

test('a repeated noncontiguous subgroup identifier remains in separate runs',async()=>{
 const {partitionAnalysisRows}=await structures;
 const rows=['A','A','B','A',null,'A'].map(batch=>({batch}));
 const result=await partitionAnalysisRows(scope(6),[0,1,3,5],{roles:{subgroup:['batch']}},observed(rows));
 assert.deepEqual(result.subgroups.map(entry=>[entry.values[0],entry.sourceCount,entry.eligibleCount,entry.empty]),
  [['A',2,2,false],['B',1,0,true],['A',1,1,false],['A',1,1,false]]);
 assert.deepEqual(Array.from(result.subgroupIds),[1,1,3,4]);
});

test('frequencies retain row counts and bounded weights report invalid and preserved-zero counts',async()=>{
 const {partitionAnalysisRows,summarizeAnalysisRows}=await structures;
 const rows=[
  {x:10,frequency:2,weight:0}, {x:20,frequency:3,weight:1.5}, {x:30,frequency:1,weight:2.5},
  {x:50,frequency:1000000,weight:invalid}, {x:60,frequency:1.5,weight:null}
 ];
 const get=observed(rows);
 const result=await partitionAnalysisRows(scope(rows.length),[0,1,2],{
  roles:{frequency:['frequency'],weight:['weight']},options:{weightType:'analytical'}
 },get);
 assert.deepEqual([result.frequencies.sourceCount,result.frequencies.eligibleCount,result.frequencies.total,result.frequencies.invalidCount],[5,3,6,1]);
 assert.deepEqual([result.weights.sourceCount,result.weights.eligibleCount,result.weights.total,result.weights.zeroCount,
  result.weights.invalidCount,result.weights.missingCount],[5,3,4,1,1,1]);
 const metrics=await summarizeAnalysisRows([0,1,2],[
  {operation:'count'},{operation:'valid-count',columnId:'x'},{operation:'frequency-total',columnId:'frequency'},
  {operation:'weighted-sum',columnId:'x',weightColumnId:'frequency'},
  {operation:'weighted-mean',columnId:'x',weightColumnId:'frequency'}
 ],get);
 assert.deepEqual(metrics.map(metric=>metric.value),[3,3,6,110,110/6]);
 const large=await summarizeAnalysisRows([3],[{operation:'frequency-total',columnId:'frequency'}],get);
 assert.equal(large[0].value,1000000);
});

test('exact sums, weighted products, empty means, and unsafe frequencies stay explicit',async()=>{
 const {summarizeAnalysisRows,validateRoleValue,validateCountPair,analysisOutputKind}=await structures;
 const source=[{x:1e308,weight:1e308,frequency:Number.MAX_SAFE_INTEGER},
  {x:1,weight:1e308,frequency:2},{x:-1e308,weight:1e308,frequency:0}];
 const results=await summarizeAnalysisRows([0,1,2],[
  {operation:'sum',columnId:'x'},{operation:'mean',columnId:'x'},
  {operation:'weighted-mean',columnId:'x',weightColumnId:'weight'},
  {operation:'weighted-sum',columnId:'x',weightColumnId:'weight'},
  {operation:'frequency-total',columnId:'frequency'},{operation:'weight-total',columnId:'weight'}
 ],observed(source));
 assert.deepEqual(results.map(entry=>entry.value),[1,1/3,1/3,1e308,null,null]);
 assert.equal(results[4].reason,'UNSAFE_FREQUENCY_TOTAL');
 assert.equal(results[5].reason,'NUMERIC_OVERFLOW');
 const empty=await summarizeAnalysisRows([],[{operation:'mean',columnId:'x'}],observed(source));
 assert.equal(empty[0].reason,'NO_OBSERVATIONS');
 assert.equal(validateRoleValue('nonnegative',Infinity),false);
 assert.equal(validateRoleValue('nonnegative',0),true);
 assert.equal(validateCountPair(9,8),false);
 assert.equal(validateCountPair(0,1),true);
 assert.equal(validateCountPair(4,0),false);
 assert.equal(validateRoleValue('nonnegative-integer',1.5),false);
 assert.equal(validateRoleValue('positive',0.2),true);
 assert.equal(analysisOutputKind('regression'),'matrix');
 assert.equal(analysisOutputKind('scatter','paired-vectors'),'paired-vectors');
 assert.throws(()=>analysisOutputKind('sequence','matrix'),{code:'INVALID_ANALYSIS_OUTPUT'});
});

test('large category keys and subgroup expansion fail through bounded resource outcomes',async()=>{
 const {partitionAnalysisRows}=await structures;
 await assert.rejects(partitionAnalysisRows([0],[0],{roles:{group:['group']}},
  ()=>({state:'valid',value:'x'.repeat(262145)})),{code:'ANALYSIS_GROUP_LIMIT'});
 await assert.rejects(partitionAnalysisRows(scope(20001),[],{roles:{},options:{subgroupMode:'fixed',subgroupSize:1}},
  ()=>({state:'valid',value:0})),{code:'ANALYSIS_GROUP_LIMIT'});
});

const worker=import('../pyplot/core/worker-service.mjs');
const workspaceFixture=async(columns,rows)=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const dataset=dispatch('register',{input:{name:'Provider structure integration fixture',source:{kind:'sample'},columns,rows}});
 return {dispatch,dataset,ids:dataset.columns.map(column=>column.id)};
};
const providerRequest=(dataset,analysisId,roles,policies={},options={})=>({
 providerSchemaVersion:1,selection:{schemaVersion:1,analysisSchemaVersion:1,analysisId,
  datasetPin:{datasetId:dataset.id,version:dataset.version},roles,policies},
 output:{kind:'auto',delivery:'bounded'},options
});

test('mandatory selection rejection takes precedence over preserved groups and missing subgroup exclusion',async()=>{
 const {dataset,dispatch,ids:[measurement,group]}=await workspaceFixture(
  [{name:'Measurement',type:'number'},{name:'Batch',type:'text'}],[[1,'A'],[2,null],[3,'B']]);
 const prepare=(request)=>dispatch('analysisData',{action:'prepare',request});
 const missingValues='reject';
 const grouped=await prepare(providerRequest(dataset,'histogram',{measurement:[measurement],group:[group]},
  {missingValues},{missingGroup:'preserve'}));
 assert.equal(grouped.status,'rejected');
 assert.equal(grouped.handle,undefined);
 assert.equal(grouped.diagnostics.outputs[0].reasons.MISSING_GROUP,1);
 const subgrouped=await prepare(providerRequest(dataset,'subgroup',{measurement:[measurement],subgroup:[group]},{missingValues}));
 assert.equal(subgrouped.status,'rejected');
 assert.equal(subgrouped.handle,undefined);
 assert.equal(subgrouped.diagnostics.outputs[0].reasons.MISSING_SUBGROUP,1);
 assert.equal((await dispatch('analysisData',{action:'resources'})).handles,0);
});

test('default source-order time auditing reports duplicate times while preserving row order',async()=>{
 const {dataset,dispatch,ids:[measurement,time]}=await workspaceFixture(
  [{name:'Reading',type:'number'},{name:'Time',type:'date'}],[[1,'2026-12-02'],[2,'2026-12-01'],[3,'2026-12-01']]);
 const result=await dispatch('analysisData',{action:'prepare',request:
  providerRequest(dataset,'sequence',{measurement:[measurement],time:[time]})});
 assert.equal(result.status,'complete');
 assert.equal(result.diagnostics.order.duplicateKeys,1);
 assert.ok(result.warnings.some(item=>item.code==='DUPLICATE_TIME'));
 const page=await dispatch('analysisData',{action:'page',handle:result.handle});
 assert.deepEqual(page.rows.map(row=>row.sourceRow),[1,2,3]);
});

test('sparse ordering and subgroup indices preserve high absolute row offsets',async()=>{
 const {orderAnalysisRows,partitionAnalysisRows}=await structures;
 const rows=[12,460000,499999];
 const values=new Map([[12,{order:2,stage:'A',weight:1}],[460000,{order:3,stage:'A',weight:0}],
  [499999,{order:1,stage:'B',weight:2}]]);
 const get=(row,id)=>({state:'valid',value:values.get(row)[id]});
 const sorted=await orderAnalysisRows(rows,{keys:[{columnId:'order'}]},get);
 assert.deepEqual(Array.from(sorted.rows),[499999,12,460000]);
 const result=await partitionAnalysisRows(sorted.rows,[499999,460000],{
  roles:{stage:['stage'],weight:['weight']},options:{subgroupMode:'fixed',subgroupSize:2,subgroupOrder:'column-order'}
 },get);
 assert.deepEqual(Array.from(result.stageIds),[1,2]);
 assert.deepEqual(Array.from(result.subgroupIds),[1,2]);
 assert.deepEqual(Array.from(result.sequenceGaps),[0,1]);
 assert.deepEqual([result.weights.sourceCount,result.weights.eligibleCount,result.weights.total],[3,2,2]);
});
