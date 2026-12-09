const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {DatabaseSync} = require('node:sqlite');
const worker = import('../pyplot/core/worker-service.mjs');
const profile = import('../pyplot/core/profile-paired.mjs');

const analysis = (dispatch,action,fields={})=>dispatch('analysisData',{action,...fields});
const workspace = (dispatch,action,fields)=>dispatch('workspacePersistence',{action,...fields});
const pin = ({id,version})=>({datasetId:id,version});

function reference(t,fields,rows){
 const database=new DatabaseSync(':memory:');
 t.after(()=>database.close());
 // Fixture-only fixed field names, no production data or code reaches SQL.
 database.exec('CREATE TABLE observations (row_no INTEGER PRIMARY KEY, '+fields.join(', ')+')');
 const insert=database.prepare('INSERT INTO observations VALUES ('+Array(fields.length+1).fill('?').join(',')+')');
 rows.forEach((row,index)=>insert.run(index+1,...row));
 return sql=>database.prepare(sql).all().map(row=>({...row}));
}

function request(data,analysisId,roles,extras={}){
 const {pairing,policies,selectionOptions,options,rowSelection={mode:'all'}}=extras;
 const roleIds=Object.fromEntries(Object.entries(roles).map(([role,fields])=>[role,fields.map(i=>data.columns[i].id)]));
 return {providerSchemaVersion:1, selection:{schemaVersion:1,analysisSchemaVersion:1,analysisId,datasetPin:pin(data),
  roles:roleIds,...(pairing&&{pairing}),...(policies&&{policies}),...(selectionOptions&&{options:selectionOptions})},
 rowSelection,output:{kind:'auto',delivery:'bounded'},...(options&&{options})};
}

function register(dispatch,name,columns,rows){
 return dispatch('register',{input:{name,source:{kind:'sample'},columns:columns.map(([name,type='number'])=>({name,type})),rows}});
}

async function readOutput(dispatch,summary,pairId,batch){
 let offset=0;
 const read=await analysis(dispatch,'page',{handle:summary.handle,pairId,offset,limit:batch});
 const rows=[...read.rows];
 offset=read.nextOffset;
 while(offset!==null){
  const page=await analysis(dispatch,'page',{handle:summary.handle,pairId,offset,limit:batch});
  assert.equal(page.exactness,'exact-page');
  assert.equal(page.total,read.total);
  assert.deepEqual(page.columns,read.columns);
  rows.push(...page.rows);
  offset=page.nextOffset;
 }
 assert.equal(rows.length,read.total);
 assert.equal(new Set(rows.map(row=>row.rowId)).size,rows.length);
 return {columns:read.columns.map(column=>column.id),rows};
}

async function prepare(dispatch,config,batch){
 const summary=await analysis(dispatch,'prepare',{request:config});
 assert.equal(summary.status,'complete',JSON.stringify(summary.errors));
 assert.equal(summary.exactness,'exact');
 try{
  const outputs=new Map();
  for(const {pairId} of summary.outputs)outputs.set(pairId,await readOutput(dispatch,summary,pairId,batch));
  const {handle,...result}=summary;
  return {summary:result,outputs};
 }finally{
  await analysis(dispatch,'release',{handle:summary.handle});
 }
}

async function verifyManifest(saved,config){
 const magic=Buffer.from('PYPLOTWS1\n'), headerBytes=magic.length+4+32;
 const archive=Buffer.from(await saved.blob.arrayBuffer());
 const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
 assert.deepEqual(archive.subarray(0,magic.length),magic);
 const manifestEnd=headerBytes+archive.readUInt32BE(magic.length);
 const manifestBytes=archive.subarray(headerBytes,manifestEnd);
 assert.equal(digest(manifestBytes),archive.subarray(magic.length+4,headerBytes).toString('hex'));
 assert.equal(saved.fingerprint,digest(manifestBytes));
 const manifest=JSON.parse(manifestBytes.toString('utf8'));
 assert.equal(manifest.version,2);
 assert.equal(manifest.mode,'complete');
 assert.deepEqual(manifest.dependencies,[config.selection.datasetPin]);
 assert.deepEqual(manifest.configuration,saved.configuration);
 assert.ok(manifest.frames.length>0);
 let offset=manifestEnd;
 for(const {size,sha256} of manifest.frames){
  assert.equal(digest(archive.subarray(offset,offset+size)),sha256);
  offset+=size;
 }
 assert.equal(offset,archive.length);
}

async function restore(source,config,before){
 const {createWorkerService}=await worker;
 const saved=await workspace(source,'capture',{confirmed:true,configuration:{selector:config.selection,provider:config}});
 await verifyManifest(saved,config);
 const destination=createWorkerService({portableImportsEnabled:true});
 const restored=await workspace(destination,'importPortable',{confirmed:true,blob:saved.blob});
 assert.equal(restored.status,'restored');
 assert.deepEqual(restored.configuration,saved.configuration);
 assert.deepEqual(restored.configuration.provider.rowSelection,config.rowSelection);
 assert.deepEqual(restored.configuration.provider.selection.datasetPin,config.selection.datasetPin);
 assert.equal((await analysis(destination,'resources')).handles,0);
 const after=await prepare(destination,restored.configuration.provider,3);
 assert.deepEqual(after,before);
 const replay=await workspace(destination,'capture',{confirmed:true,configuration:restored.configuration});
 assert.equal(replay.fingerprint,saved.fingerprint);
 return {destination,after};
}

const values = (output,ids)=>output.rows.map(row=>ids.map(id=>row.values[output.columns.indexOf(id)].value));
const near = (actual,expected)=>assert.ok(Number.isFinite(actual)&&
 Math.abs(actual-expected)<=1e-12+4e-15*Math.abs(expected),'Expected '+expected+' and received '+actual);
function positions(output,expected,rowIds){
 assert.deepEqual(output.rows.map(row=>row.sourceRow),expected);
 assert.deepEqual(output.rows.map(row=>row.rowId),expected.map(row=>rowIds[row-1]));
}

test('SQLite verifies restored finance correlations, pairwise and listwise scope, and immutable historical values',async t=>{
 const {createWorkerService}=await worker,{pairStatistics}=await profile;
 const rows=[[1,2,4],[2,1,null],[3,5,3],[4,null,2],[5,6,10],[6,4,9],[30,31,95]];
 const sql=reference(t,['budget','revenue','cost'],rows),source=createWorkerService();
 const data=register(source,'Synthetic finance ledgers',[['Budget'],['Revenue'],['Actual cost']],rows);
 const {rowIds}=source('range',pin(data));
 const revision=await source('explorerEdit',{...pin(data),rowIndex:2,rowId:rowIds[2],columnId:data.columns[1].id,value:55});
 const ids=data.columns.map(column=>column.id), names=['budget','revenue','cost'];
 for(const missingValues of ['pairwise-complete','listwise-complete']){
  const config=request(data,'correlation',{measurement:[0,1,2]},{policies:{missingValues},rowSelection:{mode:'range',offset:0,count:6}});
  const before=await prepare(source,config,2),{destination,after}=await restore(source,config,before);
  assert.deepEqual(destination('range',{datasetId:data.id,version:revision.version}).columns[1].values,[2,1,55,null,6,4,31]);
  assert.deepEqual(destination('range',pin(data)).columns[1].values,[2,1,5,null,6,4,31]);
  assert.equal(after.summary.diagnostics.selectedRows,6);
  assert.equal(after.summary.diagnostics.excludedByScope,1);
  assert.deepEqual(after.summary.pairs.map(({x,y})=>[x,y]),[[ids[0],ids[1]],[ids[0],ids[2]],[ids[1],ids[2]]]);
  for(const {x,y,pairId} of after.summary.pairs){
   const [left,right]=[x,y].map(id=>names[ids.indexOf(id)]);
   const used=missingValues==='listwise-complete'?names:[left,right];
   const filter='WHERE row_no<=6 AND '+used.map(key=>key+' IS NOT NULL').join(' AND ');
   const selected=sql('SELECT row_no, '+left+' AS x, '+right+' AS y FROM observations '+filter+' ORDER BY row_no');
   const output=after.outputs.get(pairId);
   positions(output,selected.map(row=>row.row_no),rowIds);
   const pairs=values(output,[x,y]);
   assert.deepEqual(pairs,selected.map(row=>[row.x,row.y]));
   const {eligible,excluded}=after.summary.diagnostics.outputs.find(item=>item.pairId===pairId);
   assert.deepEqual([eligible,excluded],[selected.length,6-selected.length]);
   const [moment]=sql('WITH selected AS (SELECT '+left+' AS x, '+right+' AS y FROM observations '+filter+'), '+
    'average AS (SELECT avg(x) AS mx,avg(y) AS my FROM selected) SELECT sum((x-mx)*(y-my)) AS cross, '+
    'sum((x-mx)*(x-mx)) AS xx,sum((y-my)*(y-my)) AS yy FROM selected CROSS JOIN average');
   const coefficient=await pairStatistics(Float64Array.from(pairs,row=>row[0]),Float64Array.from(pairs,row=>row[1]),async()=>{});
   near(coefficient.pearson.value,moment.cross/Math.sqrt(moment.xx*moment.yy));
  }
 }
});

test('SQLite verifies grouped retail frequency metrics and distinguishes null from a category named Missing after restore',async t=>{
 const {createWorkerService}=await worker,source=createWorkerService();
 const rows=[[10,'North',2],[20,'North',3],[30,null,1],[40,'Missing',4],[50,null,2],[null,'South',1]];
 const sql=reference(t,['quantity','store','frequency'],rows);
 const data=register(source,'Synthetic retail sales',[['Quantity'],['Region','text'],['Frequency','integer']],rows);
 const [quantity,group,frequency]=data.columns.map(column=>column.id);
 const config=request(data,'histogram',{measurement:[0],group:[1],frequency:[2]},{
  options:{missingGroup:'preserve',groupOrder:'first',groupedAggregates:true,
   aggregates:[{operation:'count'},{operation:'sum',columnId:quantity},{operation:'mean',columnId:quantity},
    {operation:'min',columnId:quantity},{operation:'max',columnId:quantity},{operation:'frequency-total'},
    {operation:'weighted-sum',columnId:quantity,weightColumnId:frequency},{operation:'weighted-mean',columnId:quantity,weightColumnId:frequency}]}
 });
 const before=await prepare(source,config,1),{after}=await restore(source,config,before);
 const expected=sql('SELECT store,group_concat(row_no) AS members,count(*) AS n,sum(quantity) AS total,avg(quantity) AS mean, '+
  'min(quantity) AS lo,max(quantity) AS hi,sum(frequency) AS frequency,sum(quantity*frequency) AS weighted, '+
  'sum(quantity*frequency)/sum(frequency) AS weighted_mean FROM (SELECT * FROM observations WHERE quantity IS NOT NULL ORDER BY row_no) '+
  'GROUP BY store ORDER BY min(row_no)');
 const output=after.outputs.get('main'),{groups,groupedAggregates}=after.summary.outputs[0];
 assert.equal(groups.length,expected.length);
 assert.equal(after.summary.diagnostics.outputs[0].excluded,1);
 assert.deepEqual(values(output,[quantity,group,frequency]),rows.slice(0,-1));
 for(const [index,category] of expected.entries()){
  assert.deepEqual(groups[index].values,[category.store]);
  assert.deepEqual(output.rows.filter(row=>row.groupId===groups[index].id).map(row=>row.sourceRow),category.members.split(',').map(Number));
  const observed=groupedAggregates.find(item=>item.groupId===groups[index].id).metrics;
  const metrics=[category.n,category.total,category.mean,category.lo,category.hi,category.frequency,category.weighted,category.weighted_mean];
  observed.forEach((metric,position)=>near(metric.value,metrics[position]));
 }
});

test('SQLite verifies restored analytical weights without counting rows outside the stable row-ID scope',async t=>{
 const {createWorkerService}=await worker,source=createWorkerService();
 const rows=[[10,11,1],[20,12,2],[30,13,3],[88,14,100],[20,10,0],[25,12,null],[30,14,-1]];
 const sql=reference(t,['wait','volume','weight'],rows);
 const data=register(source,'Synthetic outpatient workload',[['Wait time'],['Daily visits'],['Analytical weight']],rows);
 const {rowIds}=source('range',pin(data)),[wait,volume,weight]=data.columns.map(column=>column.id);
 const config=request(data,'regression',{response:[0],continuousPredictor:[1],weight:[2]},{
  rowSelection:{mode:'ids',ids:[rowIds[6],rowIds[2],rowIds[0],rowIds[4],rowIds[5]]},
  selectionOptions:{weightType:'analytical'},
  options:{aggregates:[{operation:'weight-total'},{operation:'weighted-sum',columnId:wait},{operation:'weighted-mean',columnId:wait}]}
 });
 const before=await prepare(source,config,2),{after}=await restore(source,config,before);
 const where='WHERE row_no IN (1,3,5,6,7) AND weight>=0';
 const expected=sql('SELECT row_no,wait,volume,weight FROM observations '+where+' ORDER BY row_no');
 const [totals]=sql('SELECT sum(weight) AS weight,sum(weight*wait) AS weighted,sum(weight*wait)/sum(weight) AS mean '+
  'FROM observations '+where);
 const output=after.outputs.get('main'),result=after.summary.outputs[0];
 positions(output,expected.map(row=>row.row_no),rowIds);
 assert.deepEqual(values(output,[wait,volume,weight]),expected.map(row=>[row.wait,row.volume,row.weight]));
 assert.deepEqual(result.aggregates.slice(0,2).map(item=>item.value),[totals.weight,totals.weighted]);
 near(result.aggregates[2].value,totals.mean);
 assert.equal(result.weights.zeroCount,1);
 assert.equal(after.summary.diagnostics.excludedByScope,2);
 assert.equal(after.summary.diagnostics.outputs[0].excluded,2);
});

test('SQLite verifies ordered manufacturing subgroup and stage boundaries before and after persistence',async t=>{
 const {createWorkerService}=await worker,source=createWorkerService();
 const rows=[[3,40,'Day'],[7,70,'Night'],[1,10,'Day'],[null,20,'Day'],[5,50,'Night'],[null,60,'Night'],[4,40,'Day']];
 const sql=reference(t,['reading','clock','stage'],rows);
 const data=register(source,'Synthetic manufacturing shifts',[['Measurement'],['Order'],['Stage','text']],rows);
 const {rowIds}=source('range',pin(data));
 const config=request(data,'subgroup',{measurement:[0],order:[1],stage:[2]},{
  policies:{observationOrder:'column-order'},
  selectionOptions:{orderDirection:'asc',subgroupMode:'fixed',subgroupSize:2,subgroupOrder:'column-order'}
 });
 const before=await prepare(source,config,1),{after}=await restore(source,config,before);
 const expected=sql('WITH ordered AS (SELECT *, (row_number() OVER (PARTITION BY stage ORDER BY clock,row_no)-1)/2 AS slot '+
  'FROM observations ORDER BY clock,row_no) SELECT stage,slot,count(*) AS source_count,count(reading) AS eligible_count, '+
  'group_concat(CASE WHEN reading IS NOT NULL THEN row_no END) AS eligible FROM ordered GROUP BY stage,slot ORDER BY min(clock),min(row_no)');
 const output=after.outputs.get('main'),{subgroups,stages}=after.summary.outputs[0];
 positions(output,sql('SELECT row_no FROM observations WHERE reading IS NOT NULL ORDER BY clock,row_no').map(row=>row.row_no),rowIds);
 assert.equal(subgroups.length,expected.length);
 for(const [index,row] of expected.entries()){
  const actual=subgroups[index];
  assert.equal(stages.find(stage=>stage.id===actual.stageId).values[0],row.stage);
  assert.deepEqual([actual.sourceCount,actual.eligibleCount],[row.source_count,row.eligible_count]);
  assert.deepEqual(output.rows.filter(member=>member.subgroupId===actual.id).map(member=>member.sourceRow),
   row.eligible?.split(',').map(Number)??[]);
  assert.equal(actual.incomplete,row.source_count!==2||row.eligible_count!==row.source_count);
 }
});
