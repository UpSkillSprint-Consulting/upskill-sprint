const {test}=require('node:test');
const assert=require('node:assert/strict');
const worker=import('../pyplot/core/worker-service.mjs');
const entry=import('../pyplot/core/worker-entry.mjs');
const register=(dispatch,columns,rows)=>dispatch('register',{input:{name:'Preparation fixture',source:{kind:'sample'},columns,rows}});
const request=(dataset,analysisId,roles,selection={},options)=>{
 const datasetPin={datasetId:dataset.id,version:dataset.version};
 return {providerSchemaVersion:1,selection:{schemaVersion:1,analysisSchemaVersion:1,analysisId,datasetPin,roles,...selection},
  rowSelection:{mode:'all'},output:{kind:'auto',delivery:'bounded'},...(options?{options}:{})};
};
const action=(dispatch,name,args={})=>dispatch('analysisData',{action:name,...args});

test('provider plans, aligns exact rows, and delivers stable bounded pages without editing the pin',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const d=register(dispatch,[{name:'X',type:'number'},{name:'Y',type:'number'},{name:'Plot label',type:'text'}],
  [[1,10,'first'],[2,null,'second'],[null,30,'third'],[4,40,null],[5,50,'fifth']]);
 const [x,y,label]=d.columns.map(c=>c.id);
 const input=request(d,'scatter',{x:[x],y:[y],label:[label]},{pairing:{mode:'one-to-one'},policies:{missingValues:'pairwise-complete'}});
 const plan=await action(dispatch,'plan',{request:input});
 assert.equal(plan.exactness,'unevaluated');
 assert.equal((await action(dispatch,'resources')).handles,0);
 const result=await action(dispatch,'prepare',{request:input});
 assert.equal(result.format,'paired-vectors');
 assert.equal(result.status,'complete');assert.equal(result.exactness,'exact');
 assert.deepEqual(result.diagnostics.outputs.map(({eligible,excluded})=>[eligible,excluded]),[[3,2]]);
 const search=(offset,limit)=>action(dispatch,'page',{handle:result.handle,pairId:'p1',offset,limit});
 const pages=[await search(0,1),await search(1,2)];
 assert.deepEqual(pages.map(page=>page.nextOffset),[1,null]);
 const rows=pages.flatMap(page=>page.rows);
 assert.deepEqual(rows.map(row=>row.sourceRow),[1,4,5]);
 assert.deepEqual(rows[1].values.map(cell=>[cell.state,cell.value]),[['valid',4],['valid',40],['missing',null]]);
 const source=dispatch('range',{datasetId:d.id,version:1,offset:0,limit:5,columnOffset:0,columnLimit:3});
 assert.deepEqual(rows.map(row=>row.rowId),[0,3,4].map(i=>source.rowIds[i]));
 assert.equal(source.rowIds.length,5);
 assert.equal((await action(dispatch,'describe',{handle:result.handle})).selectionIdentity,result.selectionIdentity);
 assert.deepEqual(await action(dispatch,'release',{handle:result.handle}),{status:'released',released:true});
 await assert.rejects(action(dispatch,'page',{handle:result.handle,offset:0}),{code:'STALE_PROVIDER_HANDLE'});
 assert.equal((await action(dispatch,'resources')).retainedBytes,0);
});

test('row ranges, stable IDs, masks and validated Explorer predicates select only the requested pinned scope',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const d=register(dispatch,[{name:'Value',type:'number'},{name:'Filter',type:'text'}],[[1,'a'],[2,null],[3,'c'],[4,null]]);
 const [measure,filter]=d.columns.map(c=>c.id);
 const input=request(d,'histogram',{measurement:[measure]});
 const source=dispatch('range',{datasetId:d.id,version:1,offset:0,limit:4,columnOffset:0,columnLimit:2});
 for(const [rowSelection,expected] of [
  [{mode:'range',offset:1,count:2},[2,3]],[{mode:'ids',ids:[source.rowIds[2],source.rowIds[0]]},[1,3]],
  [{mode:'mask',mask:Uint8Array.of(0,1,0,1)},[2,4]],[{mode:'filter',filter:{columnId:filter,state:'missing'}},[2,4]]
 ]){
  const prepared=await action(dispatch,'prepare',{request:{...input,rowSelection}});
  assert.equal(prepared.diagnostics.excludedByScope,2);
  assert.deepEqual((await action(dispatch,'page',{handle:prepared.handle})).rows.map(r=>r.sourceRow),expected);
  await action(dispatch,'release',{handle:prepared.handle});
 }
 await assert.rejects(action(dispatch,'prepare',{request:{...input,rowSelection:{mode:'ids',ids:[source.rowIds[0],source.rowIds[0]]}}}),
  {code:'INVALID_ROW_SELECTION'});
 await assert.rejects(action(dispatch,'prepare',{request:{...input,rowSelection:{mode:'mask',mask:Uint8Array.of(0,1,4,0)}}}),
  {code:'INVALID_ROW_SELECTION'});
 await assert.rejects(action(dispatch,'plan',{request:{...input,workspaceId:'other'}}),{code:'INVALID_PROVIDER_REQUEST'});
 const before=await action(dispatch,'prepare',{request:input});
 dispatch('manageDatasets',{action:'rename',pin:{id:d.id,version:1},name:'Later version'});
 assert.equal((await action(dispatch,'page',{handle:before.handle})).datasetPin.version,1);
 dispatch('delete',{id:d.id,version:2});
 await assert.rejects(action(dispatch,'page',{handle:before.handle}),{code:'STALE_PROVIDER_HANDLE'});
});

test('independent reasons overlap while primary exclusions conserve complete rows and censoring stays structured',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const d=register(dispatch,[{name:'Detection',type:'number'},{name:'Frequency',type:'number'}],
  [[1,2],['<2',2],[null,1.5],['oops',-1],[5,0]]);
 const [measurement,frequency]=d.columns.map(c=>c.id);
 const input=request(d,'histogram',{measurement:[measurement],frequency:[frequency]},undefined,{censoring:'preserve'});
 const p=await action(dispatch,'prepare',{request:input});
 const count=p.diagnostics.outputs[0];
 assert.equal(count.eligible+count.excluded,5);
 assert.equal(Object.values(count.primaryReasons).reduce((n,v)=>n+v,0),count.excluded);
 assert.ok(Object.values(count.reasons).reduce((n,v)=>n+v,0)>count.excluded);
 const pages=await action(dispatch,'page',{handle:p.handle});
 const censored=pages.rows.find(row=>row.sourceRow===2).values[0];
 assert.equal(censored.state,'censored');assert.equal(censored.value,null);assert.equal(censored.censoring.upperBound,2);
 const revoked=await action(dispatch,'prepare',{request:{...input,options:{},selection:{...input.selection,policies:{censoredValues:'reject'}}}});
 assert.equal(revoked.status,'rejected');assert.equal(revoked.exactness,'exact-diagnostics');
 assert.equal(revoked.handle,undefined);
});

test('cancellation and late cancellation publish no retained analysis handles',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const d=register(dispatch,[{name:'Measure',type:'number'}],Array.from({length:6000},(_,i)=>[i]));
 const req=request(d,'histogram',{measurement:[d.columns[0].id]});
 const abort=new AbortController();
 await assert.rejects(dispatch('analysisData',{action:'prepare',request:req},abort.signal,()=>abort.abort()),{code:'ABORTED'});
 assert.equal((await action(dispatch,'resources')).handles,0);

 const {attachWorker}=await entry;
 let send,listener;
 attachWorker({listen:callback=>{listener=callback;},send:reply=>send(reply)});
 const invoke=(id,operation,args,cancellable=false)=>new Promise(resolve=>{
  send=reply=>{if(reply.id===id&&reply.kind===undefined)resolve(reply);};
  listener({protocol:1,id,operation,args,cancellable});
 });
 const seed=await invoke(1,'register',{input:{name:'Late cancellation',source:{kind:'sample'},columns:[{name:'Age',type:'number'}],rows:[[1]]}});
 const prepared=await invoke(2,'analysisData',{action:'prepare',request:request(seed.value,'histogram',{measurement:[seed.value.columns[0].id]})},true);
 assert.equal(prepared.value.status,'complete');
 listener({protocol:1,id:2,kind:'cancel'});
 await new Promise(resolve=>setImmediate(resolve));
 const resources=await invoke(3,'analysisData',{action:'resources'},true);
 assert.equal(resources.value.handles,0);
});

test('correlation publishes a common matrix only when all measurements share eligibility',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const d=register(dispatch,[{name:'A',type:'number'},{name:'B',type:'number'},{name:'C',type:'number'}],
  [[1,2,3],[2,null,4],[3,4,null],[4,5,6]]);
 const input=request(d,'correlation',{measurement:d.columns.map(c=>c.id)},
  {policies:{missingValues:'listwise-complete'}});
 const exact=await action(dispatch,'prepare',{request:input});
 assert.equal(exact.diagnostics.outputs[0].pairId,'matrix');
 const matrix=await action(dispatch,'page',{handle:exact.handle,pairId:'matrix'});
 assert.deepEqual(matrix.rows.map(row=>row.values.map(cell=>cell.value)),[[1,2,3],[4,5,6]]);
 const pair=await action(dispatch,'page',{handle:exact.handle,pairId:'p1'});
 assert.equal(pair.columns.length,2);
 assert.deepEqual(pair.rows.map(row=>row.rowId),matrix.rows.map(row=>row.rowId));
 const separate=await action(dispatch,'prepare',{request:{...input,selection:{...input.selection,policies:{missingValues:'pairwise-complete'}}}});
 assert.ok(separate.warnings.some(warning=>warning.code==='PAIRWISE_MATRIX_DIFFERENT_SCOPES'));
 assert.deepEqual(separate.diagnostics.outputs.map(output=>[output.pairId,output.eligible]),[['p1',3],['p2',3],['p3',2]]);
});

test('large text uses exact bounded chunks without truncation or crossing preparation membership',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const text='abc🙂'.repeat(75000),d=register(dispatch,[{name:'X',type:'number'},{name:'Y',type:'number'},
  {name:'Label',type:'text'},{name:'Unselected',type:'text'}],[[1,2,text,'private fixture']]);
 const [x,y,label,unselected]=d.columns.map(c=>c.id);
 const prepared=await action(dispatch,'prepare',{request:request(d,'scatter',{x:[x],y:[y],label:[label]})});
 const page=await action(dispatch,'page',{handle:prepared.handle});
 assert.deepEqual(page.rows[0].values[2],{state:'valid',value:null,text:{length:text.length,delivery:'text-chunks'}});
 const args={handle:prepared.handle,pairId:'p1',rowOffset:0,columnId:label};
 let offset=0,reconstructed='';
 while(offset!==null){
  const chunk=await action(dispatch,'text',{...args,offset});
  assert.equal(chunk.rowId,page.rows[0].rowId);
  assert.ok(chunk.value.length<=4096);
  reconstructed+=chunk.value;offset=chunk.nextOffset;
 }
 assert.equal(reconstructed,text);
 await assert.rejects(action(dispatch,'text',{...args,columnId:unselected}),{code:'INVALID_PROVIDER_PAGE'});
});

test('exact boundaries reject resources and constrain columns and handles without changing predecessor APIs',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const d=register(dispatch,Array.from({length:48},(_,i)=>({name:'Variable '+i,type:'number'})),
  [Array.from({length:48},(_,i)=>i)]);
 const ids=d.columns.map(c=>c.id);
 const expanded=await action(dispatch,'plan',{request:request(d,'scatter',{x:ids.slice(0,20),y:ids.slice(20,40)},
  {pairing:{mode:'all-combinations'}})});
 assert.ok(expanded.errors.some(error=>error.code==='PAIRING_LIMIT'));
 const input=request(d,'regression',{response:[ids[0]],continuousPredictor:ids.slice(1,32)});
 const handles=[];
 for(let i=0;i<3;i++)handles.push((await action(dispatch,'prepare',{request:input})).handle);
 await assert.rejects(action(dispatch,'prepare',{request:input}),{code:'PROVIDER_RESOURCE_LIMIT'});
 const wide=await action(dispatch,'page',{handle:handles[0],columnOffset:24,columnLimit:8});
 assert.equal(wide.columnTotal,32);assert.equal(wide.columns.length,8);
 assert.deepEqual(wide.rows[0].values.map(cell=>cell.value),Array.from({length:8},(_,i)=>i+24));
 for(const handle of handles)await action(dispatch,'release',{handle});
 assert.equal((await action(dispatch,'resources')).handles,0);
});
