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
 return dispatch('register',{input:{name,source:{kind:'sample'},columns:columns.map(column=>{
  if(!Array.isArray(column))return {type:'number',...column};
  const [name,type='number']=column;
  return {name,type};
 }),rows}});
}

async function multiply(dispatch,dataset,left,right,outputName,requestKey){
 const expression={type:'call',name:'multiply',args:[left,right].map(index=>({
  type:'column',columnId:dataset.columns[index].id
 }))};
 const specification={schemaVersion:1,operation:'calculate',sourcePins:[pin(dataset)],output:{name:outputName},
  parameters:{expression,outputName,type:'number'}};
 const preview=await dispatch('transform',{action:'preview',specification});
 const result=await dispatch('transform',{action:'execute',token:preview.token,requestKey,confirmed:true});
 assert.equal(result.status,'committed');
 return dispatch('metadata',result.outputPin);
}

function assertRestoredRows(dispatch,dataset,expected){
 const result=dispatch('range',pin(dataset));
 assert.deepEqual(result.columns.map(c=>c.column.id),dataset.columns.map(c=>c.id));
 assert.deepEqual(result.rowIds.map((_,row)=>result.columns.map(c=>c.values[row])),expected);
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

test('SQLite verifies finance dates, assets, returns and weights, restored correlations, and immutable historical values (155)',async t=>{
 const {createWorkerService}=await worker,{pairStatistics}=await profile;
 const rows=[[1,2,4,1735689600000,'Bond',.02,1],[2,1,null,1735776000000,'Equity',-.04,2],
  [3,5,3,1735862400000,'Equity',.08,3],[4,null,2,1735948800000,'Cash',null,1],
  [5,6,10,1736035200000,'Bond',.01,null],[6,4,9,1736121600000,'Cash',0,0],
  [30,31,95,1736208000000,'Equity',-1.6e308,1.6e308]];
 const sql=reference(t,['budget','revenue','cost','trade_time','asset','investment_return','weight'],rows),source=createWorkerService();
 const data=register(source,'Synthetic finance ledgers',[['Budget'],['Revenue'],['Actual cost'],['Transaction date','datetime'],
  ['Asset category','text'],['Return'],['Weight']],rows);
 const {rowIds}=source('range',pin(data));
 const revision=await source('explorerEdit',{...pin(data),rowIndex:2,rowId:rowIds[2],columnId:data.columns[1].id,value:55});
 const ids=data.columns.map(column=>column.id), names=['budget','revenue','cost'];
 const allRows=sql('SELECT budget,revenue,cost,trade_time,asset,investment_return,weight FROM observations ORDER BY row_no');
 for(const missingValues of ['pairwise-complete','listwise-complete']){
  const config=request(data,'correlation',{measurement:[0,1,2]},{policies:{missingValues},rowSelection:{mode:'range',offset:0,count:6}});
  const before=await prepare(source,config,2),{destination,after}=await restore(source,config,before);
  assert.deepEqual(destination('range',{datasetId:data.id,version:revision.version}).columns[1].values,[2,1,55,null,6,4,31]);
  assert.deepEqual(destination('range',pin(data)).columns[1].values,[2,1,5,null,6,4,31]);
  assertRestoredRows(destination,data,allRows.map(row=>Object.values(row)));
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
 const config=request(data,'regression',{response:[5],categoricalPredictor:[4],weight:[6]},{
  rowSelection:{mode:'range',offset:0,count:6},selectionOptions:{weightType:'analytical'},
  options:{aggregates:[{operation:'weighted-mean',columnId:ids[5]}]}
 });
 const before=await prepare(source,config,2),{after}=await restore(source,config,before);
 const accepted=sql('SELECT row_no,investment_return,asset,weight FROM observations WHERE row_no<=6 AND investment_return IS NOT NULL AND weight IS NOT NULL ORDER BY row_no');
 const [weighted]=sql('SELECT sum(weight*investment_return)/sum(weight) AS mean FROM observations WHERE row_no<=6 AND investment_return IS NOT NULL AND weight IS NOT NULL');
 const output=after.outputs.get('main');
 positions(output,accepted.map(row=>row.row_no),rowIds);
 assert.deepEqual(values(output,[ids[5],ids[4],ids[6]]),accepted.map(row=>[row.investment_return,row.asset,row.weight]));
 near(after.summary.outputs[0].aggregates[0].value,weighted.mean);
});

test('SQLite verifies retail demand, product and store groups, inventory, promotions and derived revenue after restore (158)',async t=>{
 const {createWorkerService}=await worker,source=createWorkerService();
 const rows=[[10,'North',2,'Tools',1735689600000,16,'None',12],[20,'North',3,'Tools',1735776000000,18,'Sale',10],
  [30,null,1,'Paint',1735689600000,45,'None',7],[40,'Missing',4,'Paint',1735862400000,26,'Sale',5],
  [50,null,2,'Tools',1735862400000,70,'Bundle',14],[null,'South',1,'Paint',1735776000000,0,'None',8]];
 const sql=reference(t,['quantity','store','frequency','product','sold_at','inventory','promotion','unit_price'],rows);
 const raw=register(source,'Synthetic retail sales',[['Demand'],['Store','text'],['Frequency','integer'],['Product category','text'],
  ['Date','datetime'],['Inventory','integer'],['Promotion','text'],['Unit price']],rows);
 const data=await multiply(source,raw,0,7,'Projected revenue','retail_projected_revenue');
 const [quantity,group,frequency]=data.columns.map(column=>column.id);
 const config=request(data,'histogram',{measurement:[0],group:[1],frequency:[2]},{
  options:{missingGroup:'preserve',groupOrder:'first',groupedAggregates:true,
   aggregates:[{operation:'count'},{operation:'sum',columnId:quantity},{operation:'mean',columnId:quantity},
    {operation:'min',columnId:quantity},{operation:'max',columnId:quantity},{operation:'frequency-total'},
    {operation:'weighted-sum',columnId:quantity,weightColumnId:frequency},{operation:'weighted-mean',columnId:quantity,weightColumnId:frequency}]}
 });
 const before=await prepare(source,config,1),{destination,after}=await restore(source,config,before);
 const expectedRows=sql('SELECT quantity,store,frequency,product,sold_at,inventory,promotion,unit_price,quantity*unit_price AS revenue FROM observations ORDER BY row_no');
 assertRestoredRows(destination,data,expectedRows.map(row=>Object.values(row)));
 assertRestoredRows(destination,raw,rows);
 const expected=sql('SELECT store,group_concat(row_no) AS members,count(*) AS n,sum(quantity) AS total,avg(quantity) AS mean, '+
  'min(quantity) AS lo,max(quantity) AS hi,sum(frequency) AS frequency,sum(quantity*frequency) AS weighted, '+
  'sum(quantity*frequency)/sum(frequency) AS weighted_mean FROM (SELECT * FROM observations WHERE quantity IS NOT NULL ORDER BY row_no) '+
  'GROUP BY store ORDER BY min(row_no)');
 const output=after.outputs.get('main'),{groups,groupedAggregates}=after.summary.outputs[0];
 assert.equal(groups.length,expected.length);
 assert.equal(after.summary.diagnostics.outputs[0].excluded,1);
 assert.deepEqual(values(output,[quantity,group,frequency]),expectedRows.slice(0,-1).map(row=>[row.quantity,row.store,row.frequency]));
 for(const [index,category] of expected.entries()){
  assert.deepEqual(groups[index].values,[category.store]);
  assert.deepEqual(output.rows.filter(row=>row.groupId===groups[index].id).map(row=>row.sourceRow),category.members.split(',').map(Number));
  const observed=groupedAggregates.find(item=>item.groupId===groups[index].id).metrics;
  const metrics=[category.n,category.total,category.mean,category.lo,category.hi,category.frequency,category.weighted,category.weighted_mean];
  observed.forEach((metric,position)=>near(metric.value,metrics[position]));
 }
});

test('SQLite verifies operational wait, service duration, censoring, arrival order and scoped weights (157)',async t=>{
 const {createWorkerService}=await worker,source=createWorkerService();
 const rows=[[10,11,1,21,'Intake',4],[20,12,2,'>40','Imaging',2],[30,13,3,32,'Imaging',1],
  [88,14,100,26,'Intake',7],[20,10,0,13,'Intake',3],[25,12,null,null,'Lab',6],[30,14,-1,35,'Lab',5]];
 const sql=reference(t,['wait','volume','weight','service','department','arrival'],rows);
 const data=register(source,'Synthetic outpatient workload',[['Wait time'],['Daily visits'],['Analytical weight'],
  ['Service duration'],['Department','text'],['Arrival sequence','integer']],rows);
 const {rowIds}=source('range',pin(data)),[wait,volume,weight]=data.columns.map(column=>column.id);
 const config=request(data,'regression',{response:[0],continuousPredictor:[1],weight:[2]},{
  rowSelection:{mode:'ids',ids:[rowIds[6],rowIds[2],rowIds[0],rowIds[4],rowIds[5]]},
  selectionOptions:{weightType:'analytical'},
  options:{aggregates:[{operation:'weight-total'},{operation:'weighted-sum',columnId:wait},{operation:'weighted-mean',columnId:wait}]}
 });
 const before=await prepare(source,config,2),{destination,after}=await restore(source,config,before);
 assertRestoredRows(destination,data,sql('SELECT wait,volume,weight,service,department,arrival FROM observations ORDER BY row_no')
  .map(row=>Object.values(row)));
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
 const order=request(data,'sequence',{measurement:[3],stage:[4],order:[5]},
  {policies:{observationOrder:'column-order',censoredValues:'exclude-and-report'},selectionOptions:{orderDirection:'asc'}});
 const beforeSequence=await prepare(source,order,2),{after:sequence}=await restore(source,order,beforeSequence);
 const outcomes=sql("SELECT row_no,service,department,arrival FROM observations WHERE typeof(service) IN ('integer','real') ORDER BY arrival");
 const sequenceOutput=sequence.outputs.get('main');
 positions(sequenceOutput,outcomes.map(row=>row.row_no),rowIds);
 assert.deepEqual(values(sequenceOutput,data.columns.slice(3).map(column=>column.id)),
  outcomes.map(row=>[row.service,row.department,row.arrival]));
 assert.equal(sequence.summary.diagnostics.outputs[0].reasons.CENSORED,1);
});

test('SQLite verifies manufacturing specifications, derived measurements and ordered subgroup boundaries after persistence (153)',async t=>{
 const {createWorkerService}=await worker,source=createWorkerService();
 const epoch=1735689600000;
 const specifications={Bearing:[2,6,4,'Bearing drawing'],Seal:[4,6,5,'Seal drawing'],Valve:[3,7,5,'Valve drawing']};
 const rows=[[3,40,'Day',12,'Bearing','A'],[7,70,'Night',16,'Seal','D'],[1,10,'Day',14,'Bearing','A'],
  [null,20,'Day',13,'Bearing','A'],[5,50,'Night',15,'Seal','D'],[null,60,'Night',17,'Seal','D'],
  [4,40,'Day','sensor error','Valve','B']].map(([reading,seconds,stage,width,product,lot])=>
  [reading,epoch+seconds*1000,stage,width,product,lot,...specifications[product]]);
 const sql=reference(t,['reading','clock','stage','width','product','lot','lsl','usl','target','basis'],rows);
 const raw=register(source,'Synthetic manufacturing shifts',[{name:'Measurement',unit:'mm'},
  ['Timestamp','datetime'],['Stage','text'],{name:'Width',unit:'mm'},['Product category','text'],['Subgroup lot','text'],
  ['Lower specification'],['Upper specification'],['Target'],['Specification basis','text']],rows);
 const data=await multiply(source,raw,0,3,'Cross section','manufacturing_cross_section');
 const {rowIds}=source('range',pin(data));
 const config=request(data,'subgroup',{measurement:[0],order:[1],stage:[2]},{
  policies:{observationOrder:'column-order'},
  selectionOptions:{orderDirection:'asc',subgroupMode:'fixed',subgroupSize:2,subgroupOrder:'column-order'}
 });
 const before=await prepare(source,config,1),{destination,after}=await restore(source,config,before);
 const expectedRows=sql("SELECT reading,clock,stage,width,product,lot,lsl,usl,target,basis,CASE WHEN typeof(width) IN ('integer','real') THEN reading*width END AS area FROM observations ORDER BY row_no");
 assertRestoredRows(destination,data,expectedRows.map(row=>Object.values(row)));
 assertRestoredRows(destination,raw,rows);
 const columns=destination('metadata',pin(raw)).columns;
 assert.deepEqual([columns[0].unit,columns[3].unit],['mm','mm']);
 const restored=destination('range',pin(data));
 const [readings,lower,upper]=[0,6,7].map(index=>restored.columns[index].values);
 const outside=readings.flatMap((reading,index)=>reading!==null&&(reading<lower[index]||reading>upper[index])?[index+1]:[]);
 assert.deepEqual(outside,sql('SELECT row_no FROM observations WHERE reading<lsl OR reading>usl ORDER BY row_no').map(row=>row.row_no));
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

test('SQLite checks conversion rates and campaign scope after restoring marketing observations',async t=>{
 const {createWorkerService}=await worker,source=createWorkerService();
 const raw=[['Spring','Mail','West',1000,44,9,22,220],['Spring','Search','East',1400,62,13,95,340],
  ['Summer','Social','West',900,29,4,56,130],['Summer','Mail','East',0,0,0,10,0]];
 const sql=reference(t,['campaign','channel','region','impressions','clicks','conversions','cost','revenue'],raw);
 const dataset=register(source,'Campaign reference',[
  ['Campaign','text'],['Channel','text'],['Region','text'],['Impressions'],['Clicks'],['Conversions'],['Cost'],['Revenue'],['Conversion rate']
 ],raw.map(row=>[...row,row[4]===0?null:row[5]/row[4]]));
 const config=request(dataset,'regression',{response:[8],continuousPredictor:[3,6,7],categoricalPredictor:[1]});
 const before=await prepare(source,config,2),{destination,after}=await restore(source,config,before);
 const rows=sql('SELECT row_no, impressions, cost, revenue, channel, 1.0*conversions/nullif(clicks,0) AS rate FROM observations WHERE clicks>0 ORDER BY row_no');
 const result=after.outputs.get('main'),ids=dataset.columns.map(c=>c.id);
 assert.deepEqual(result.rows.map(r=>r.sourceRow),rows.map(r=>r.row_no));
 assert.deepEqual(values(result,[ids[3],ids[6],ids[7],ids[1],ids[8]]),rows.map(r=>[r.impressions,r.cost,r.revenue,r.channel,r.rate]));
 assert.deepEqual(destination('range',pin(dataset)).columns[0].values,raw.map(r=>r[0]));
});

test('SQLite checks mining failure totals, observation spacing and exposure after restore',async t=>{
 const {createWorkerService}=await worker,source=createWorkerService();
 const rows=[['Hauler A',20,1,3,'In use',5,18],['Hauler B',30,0,0,'In use',3,30],
  ['Hauler A',40,3,7,'Service',2,38],['Hauler B',10,1,2,'Service',8,8]];
 const sql=reference(t,['equipment','hours','failures','downtime','stage','spacing','exposure'],rows);
 const data=register(source,'Mining equipment reference',[['Equipment','text'],['Hours'],['Failures','integer'],['Downtime'],
  ['Stage','text'],['Event spacing'],['Exposure']],rows);
 const [,hours,failures,downtime,,spacing,exposure]=data.columns.map(c=>c.id);
 const config=request(data,'count-exposure',{defectCount:[2],exposure:[6],group:[0,4],order:[5]},
  {policies:{observationOrder:'column-order'},selectionOptions:{orderDirection:'asc'}});
 const before=await prepare(source,config,2),{destination,after}=await restore(source,config,before);
 const expected=sql('SELECT row_no, failures, exposure, spacing FROM observations ORDER BY spacing,row_no');
 const output=after.outputs.get('main');
 positions(output,expected.map(row=>row.row_no),source('range',pin(data)).rowIds);
 assert.deepEqual(values(output,[failures,exposure,spacing]),expected.map(r=>[r.failures,r.exposure,r.spacing]));
 const result=destination('range',{...pin(data),columnIds:[hours,downtime]});
 const [totals]=sql('SELECT sum(hours) AS hours,sum(downtime) AS downtime FROM observations');
 assert.deepEqual(result.columns.map(c=>c.values.reduce((a,b)=>a+b)),[totals.hours,totals.downtime]);
});

test('SQLite checks engineering factor and response pairs with units and block metadata',async t=>{
 const {createWorkerService}=await worker,source=createWorkerService();
 const rows=[[10,60,13,5,'Block A',1],[15,65,16,6,'Block A',2],[10,65,14,null,'Block B',1],[15,60,15,5,'Block B',2]];
 const sql=reference(t,['load','heat','strength','deflection','block','replicate'],rows);
 const specs=[{name:'Load',unit:'N'},{name:'Temperature',unit:'°C'},{name:'Strength',unit:'MPa'},
  {name:'Deflection',unit:'mm'},{name:'Block',type:'text'},{name:'Replicate',type:'integer'}];
 const data=source('register',{input:{name:'Engineering reference',source:{kind:'sample'},
  columns:specs.map(column=>({type:'number',...column})),rows}});
 const config=request(data,'scatter',{x:[0,1],y:[2,3],group:[4]},{pairing:{mode:'all-combinations'},policies:{missingValues:'pairwise-complete'}});
 const before=await prepare(source,config,2),{destination,after}=await restore(source,config,before);
 const ids=data.columns.map(c=>c.id),keys=['load','heat','strength','deflection'];
 assert.equal(after.summary.pairs.length,4);
 for(const {x,y,pairId} of after.summary.pairs){
  const xField=keys[ids.indexOf(x)],yField=keys[ids.indexOf(y)];
  const expected=sql('SELECT '+xField+' AS x,'+yField+' AS y FROM observations WHERE '+yField+' IS NOT NULL ORDER BY row_no');
  assert.deepEqual(values(after.outputs.get(pairId),[x,y]),expected.map(row=>[row.x,row.y]));
 }
 assert.deepEqual(destination('metadata',pin(data)).columns.map(c=>c.unit),specs.map(c=>c.unit));
 assert.deepEqual(destination('range',{...pin(data),columnIds:[ids[4],ids[5]]}).columns.map(c=>c.values),
  [rows.map(row=>row[4]),rows.map(row=>row[5])]);
});

test('SQLite checks seasonal environmental observations while retaining non-detect and censoring tokens',async t=>{
 const {createWorkerService}=await worker,source=createWorkerService();
 const rows=[['North',1735689600000,4,2,'Winter'],['South',1736467200000,'<2',2,'Winter'],
  ['North',1751328000000,8,2,'Summer'],['South',1751414400000,'ND',3,'Summer'],
  ['North',1751500800000,null,2,'Summer'],['South',1751587200000,6,3,'Summer']];
 const sql=reference(t,['location','observed','measure','detection_limit','season'],rows);
 const data=register(source,'Environmental monitoring reference',[['Location','text'],['Timestamp','datetime'],
  ['Concentration'],['Limit'],['Season','text']],rows);
 const config=request(data,'histogram',{measurement:[2],group:[4,0]},
  {policies:{censoredValues:'exclude-and-report'},options:{groupOrder:'first'}});
 const before=await prepare(source,config,1),{destination,after}=await restore(source,config,before);
 const dataIds=data.columns.map(c=>c.id),output=after.outputs.get('main');
 const accepted=sql("SELECT row_no, measure, season, location FROM observations WHERE typeof(measure) IN ('integer','real') ORDER BY row_no");
 positions(output,accepted.map(row=>row.row_no),source('range',pin(data)).rowIds);
 assert.deepEqual(values(output,[dataIds[2],dataIds[4],dataIds[0]]),accepted.map(row=>[row.measure,row.season,row.location]));
 assert.deepEqual(destination('range',{...pin(data),columnIds:dataIds.slice(1,4)}).columns.map(c=>c.values),
  [rows.map(row=>row[1]),rows.map(row=>row[2]),rows.map(row=>row[3])]);
 assert.equal(after.summary.diagnostics.outputs[0].excluded,3);
});
