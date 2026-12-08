const {test}=require('node:test');
const assert=require('node:assert/strict');
const worker=import('../pyplot/core/worker-service.mjs');
const pin=d=>({datasetId:d.id,version:d.version});
const input=(columns,rows,name='Transformation source')=>({input:{source:{kind:'sample'},name,columns,rows}});
const spec=(operation,sourcePins,parameters,output='Derived data')=>({schemaVersion:1,operation,sourcePins,parameters,output:{name:output}});
const key=(n=1)=>'transformation_native_'+n;

test('exact preview, atomic registration, source protection, idempotency and stale token handling',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const d=dispatch('register',input([{name:'Measurement',type:'number'}],[[1],[3],[null],['<1']]));
 const [column]=d.columns,request=spec('filter',[pin(d)],{predicate:{type:'comparison',columnId:column.id,operator:'gt',value:1}});
 const transform=(args,signal,progress)=>dispatch('transform',args,signal,progress);
 await assert.rejects(transform({action:'execute',token:'missing',confirmed:true,requestKey:key()}),{code:'STALE_PREVIEW'});
 const preview=await transform({action:'preview',specification:request});
 assert.equal(preview.details.unknownRows,2);
 assert.deepEqual(preview.resultRows,[[3]]);
 await assert.rejects(transform({action:'execute',token:preview.token,requestKey:key()}),{code:'CONFIRMATION_REQUIRED'});
 const args={action:'execute',token:preview.token,requestKey:key(),confirmed:true};
 const result=await transform(args);
 assert.equal((await transform(args)).replayed,true);
 assert.equal(dispatch('list').datasets.length,2);
 assert.deepEqual(dispatch('range',{...pin(d),limit:10}).columns[0].values,[1,3,null,'<1']);
 assert.throws(()=>dispatch('delete',{id:d.id,version:1}),{code:'DEPENDENT_DATASETS'});
 const lineage=await transform({action:'lineage',pin:result.outputPin});
 assert.equal(lineage.sources[0].members[0].rowIndex,1);
 assert.equal(lineage.columns[0].origins[0].columnId,column.id);
 const history=await transform({action:'history',pin:result.outputPin});
 assert.equal(history.specification.operation,'filter');
 const profile=await dispatch('statisticalProfile',{...result.outputPin,kind:'overview'});
 assert.equal(profile.overview.rows,1);
 const previous=await transform({action:'preview',specification:request});
 dispatch('manageDatasets',{action:'rename',pin:{id:d.id,version:1},name:'Renamed source'});
 await assert.rejects(transform({action:'execute',token:previous.token,requestKey:key(2),confirmed:true}),{code:'STALE_PREVIEW'});
 dispatch('delete',{id:result.outputPin.datasetId,version:1});
 assert.deepEqual(await transform({action:'status',requestKey:key()}),{status:'deleted'});
});
test('computed read-only requests cancel cooperatively without registering or caching partial outputs',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const d=dispatch('register',input([{name:'Measurement',type:'number'}],Array.from({length:50000},(_,i)=>[i])));
 const specification=spec('sort',[pin(d)],{keys:[{columnId:d.columns[0].id,direction:'desc'}]});
 let observed;
 const control=new AbortController();
 await assert.rejects(dispatch('transform',{action:'preview',specification},control.signal,(done,total)=>{observed={done,total};control.abort();}),{code:'ABORTED'});
 assert.ok(observed.total>5000000);
 assert.equal(dispatch('list').datasets.length,1);
 const preview=await dispatch('transform',{action:'preview',specification});
 const commit=new AbortController(),requestKey=key(3);
 await assert.rejects(dispatch('transform',{action:'execute',token:preview.token,confirmed:true,requestKey},commit.signal,()=>commit.abort()),{code:'ABORTED'});
 assert.deepEqual(await dispatch('transform',{action:'status',requestKey}),{status:'not-found'});
 assert.equal(dispatch('list').datasets.length,1);
});
test('unsupported expression functions and prototype properties fail closed',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const d=dispatch('register',input([{name:'Measure',type:'number'}],[[1]]));
 for(const name of ['constructor','prototype','__proto__','globalThis','window','document','fetch','Function','eval']){
  const expression={type:'call',name,args:[{type:'literal',value:0}]};
  await assert.rejects(dispatch('transform',{action:'preview',specification:spec('calculate',[pin(d)],{expression,outputName:'Calculated'})}),
   {code:'INVALID_TRANSFORMATION'});
 }
 const expression={type:'call',name:'if',args:[{type:'literal',value:true},{type:'literal',value:7},
  {type:'call',name:'divide',args:[{type:'literal',value:1},{type:'literal',value:0}]}]};
 const preview=await dispatch('transform',{action:'preview',specification:spec('calculate',[pin(d)],{expression,outputName:'Calculated'})});
 assert.deepEqual(preview.resultRows,[[1,7]]);
});
test('join amplification fails before commit and multi-parent dependencies survive links and hard quotas',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService({limits:{rows:12}});
 const cols=[{name:'Key',type:'text'}];
 const a=dispatch('register',input(cols,Array.from({length:4},()=>['A']),'A'));
 const b=dispatch('register',input(cols,Array.from({length:4},()=>['A']),'B'));
 const parameters={leftKeys:[a.columns[0].id],rightKeys:[b.columns[0].id]};
 await assert.rejects(dispatch('transform',{action:'estimate',specification:spec('join',[pin(a),pin(b)],parameters)}),{code:'DATASET_LIMIT'});
 assert.equal(dispatch('list').datasets.length,2);
 const c=dispatch('register',input(cols,[['A'],['A'],['C']],'C'));
 const preview=await dispatch('transform',{action:'preview',specification:spec('join',[pin(a),pin(c)],{
  ...parameters,rightKeys:[c.columns[0].id],kind:'full'})});
 const args={action:'execute',token:preview.token,confirmed:true,requestKey:key(5)};
 await assert.rejects(dispatch('transform',args),{code:'CONFIRMATION_REQUIRED'});
 const result=await dispatch('transform',{...args,acceptExpansion:true});
 assert.equal(result.output.rows,9);
 for(const parent of [a,c])assert.throws(()=>dispatch('delete',{id:parent.id,version:1}),{code:'DEPENDENT_DATASETS'});
 const unmatched=await dispatch('transform',{action:'lineage',pin:result.outputPin,row:8});
 assert.equal(unmatched.sources[0].total,0);
 assert.deepEqual(unmatched.sources[0].members,[]);
 assert.equal(unmatched.sources[1].members[0].rowIndex,2);
});
test('unchanged derived cells retain the physical encoding and effective validation policy',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const d=dispatch('register',input([{name:'Measure',type:'number'}],[[1],[2]]));
 const revision=await dispatch('validationRevision',{...pin(d),columnId:d.columns[0].id,change:{type:'date'},apply:true});
 const specification=spec('columns',[pin(revision)],{action:'keep',columnIds:[d.columns[0].id]});
 const preview=await dispatch('transform',{action:'preview',specification});
 const result=await dispatch('transform',{action:'execute',token:preview.token,confirmed:true,requestKey:key(6)});
 const source=await dispatch('validationSummary',pin(revision));
 const derived=await dispatch('validationSummary',result.outputPin);
 assert.equal(source.counts.invalid,2);
 assert.deepEqual(derived.counts,source.counts);
});
test('imputation preserves declared missing indicators and ordered ratios avoid intermediate overflow',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const d=dispatch('register',input([{name:'Measure',type:'number',validationPolicy:{missingTokens:['0']}}],[[-1],[null],[1]]));
 const preview=await dispatch('transform',{action:'preview',specification:spec('impute',[pin(d)],
  {columnId:d.columns[0].id,outputName:'Filled',indicator:'Was filled',method:'mean'})});
 assert.equal(preview.details.imputed,0);assert.equal(preview.details.remainingMissing,1);
 assert.deepEqual(preview.details.estimates,[{group:1,value:0,truncated:false}]);
 assert.ok(preview.warnings.includes('IMPUTATION_POLICY_CONFLICT'));
 assert.deepEqual(preview.resultRows[1],[null,null,false]);
 const e=dispatch('register',input([{name:'Measure',type:'number'}],[[1e308],[-1e308]]));
 const percent=await dispatch('transform',{action:'preview',specification:spec('ordered',[pin(e)],
  {columnId:e.columns[0].id,outputName:'Change',sourceOrder:true,method:'percentage'})});
 assert.equal(percent.resultRows[1][1],-200);
});

test('operation descriptors identify input, parameter, lineage, ordering and resource contracts',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const {operations}=await dispatch('transform',{action:'list'});
 assert.equal(new Set(operations.map(operation=>operation.id)).size,operations.length);
 for(const operation of operations){
  assert.ok(operation.name&&operation.help&&operation.category&&operation.preview);
  assert.ok(operation.inputTypes.length&&Array.isArray(operation.required)&&Array.isArray(operation.optional));
  assert.ok(operation.validation&&operation.outputSchema&&operation.missing&&operation.ordering&&operation.lineage&&operation.resource);
 }
});

test('column projections share immutable buffers while retaining logical charges and row mappings',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const rows=Array.from({length:10000},(_,i)=>[i,i+1]);
 const d=dispatch('register',input([{name:'A',type:'number'},{name:'B',type:'number'}],rows));
 const resources=()=>dispatch('manageDatasets',{action:'list'}).resources;
 const before=resources(),specification=spec('columns',[pin(d)],{action:'reorder',columnIds:d.columns.map(c=>c.id).reverse()});
 const preview=await dispatch('transform',{action:'preview',specification});
 const result=await dispatch('transform',{action:'execute',token:preview.token,confirmed:true,requestKey:key(7)});
 const after=resources();
 assert.equal(after.logicalCells-before.logicalCells,20000);
 assert.equal(after.trackedBytes-before.trackedBytes,rows.length*4+16);
 assert.deepEqual(dispatch('range',{...result.outputPin,limit:1}).columns.map(col=>col.values),[[1],[0]]);
});

test('conversion preview reconciles outcome counts and bounds combined sample text',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const d=dispatch('register',input([{name:'Raw',type:'mixed'}],[[2],['3'],['bad'],[null]]));
 const conversion=spec('convert',[pin(d)],{columnId:d.columns[0].id,outputName:'Parsed',type:'number',onFailure:'null'});
 const preview=await dispatch('transform',{action:'preview',specification:conversion});
 assert.deepEqual(preview.details,{converted:1,unchanged:1,sourceMissing:1,censored:0,failed:1});
 const result=await dispatch('transform',{action:'execute',token:preview.token,confirmed:true,requestKey:key(8)});
 assert.deepEqual(result.details,preview.details);
 const globalNull={...conversion,parameters:{...conversion.parameters,onFailure:'reject'},
  executionPolicy:{invalidValuePolicy:'null'}};
 const reconciled=await dispatch('transform',{action:'preview',specification:globalNull});
 assert.deepEqual(reconciled.details,preview.details);
 assert.equal(reconciled.statistics.invalid,1);
 const replay=await dispatch('transform',{action:'execute',token:reconciled.token,confirmed:true,requestKey:key(9)});
 assert.deepEqual(replay.details,reconciled.details);
 const large='😀'.repeat(1000);
 const wide=dispatch('register',input(Array.from({length:24},(_,i)=>({name:'Text '+i,type:'text'})),
  Array.from({length:12},()=>Array(24).fill(large))));
 const limit=await dispatch('transform',{action:'preview',specification:spec('columns',[pin(wide)],
  {action:'keep',columnIds:wide.columns.map(c=>c.id)})});
 const text=[...limit.sourceRows.flat(),...limit.resultRows.flat()];
 assert.equal(limit.sampleTextLimited,true);
 assert.ok(text.reduce((sum,value)=>sum+value.length,0)<=32000);
 assert.ok(text.every(value=>!value.includes(String.fromCharCode(0xfffd))&&!/[\ud800-\udbff]…$/.test(value)));
});
