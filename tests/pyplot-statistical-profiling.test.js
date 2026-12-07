const {test}=require('node:test');
const assert=require('node:assert/strict');
const worker=import('../pyplot/core/worker-service.mjs');
const client=import('../pyplot/core/worker-client.mjs');
const base=(columns,rows,name='Profile fixture')=>({name,source:{kind:'sample'},columns,rows});
const pin=d=>({datasetId:d.id,version:d.version});

test('profiles reconcile Phase 1.5 outcomes and distinguish typed eligibility from compatibility',async()=>{
 const {createWorkerService}=await worker;
 const dispatch=createWorkerService();
 const d=dispatch('register',{input:base([{name:'Assay',type:'number',validationPolicy:{
  missingTokens:['NA'],nonDetectTokens:['ND'],detectionLimit:0.02
 }}],[[1],[3],['2'],['<0.01'],['ND'],['NA'],[null],['bad'],['1,234'],[0]])});
 const args={...pin(d),columnIds:[d.columns[0].id]};
 const first=await dispatch('statisticalProfile',args);
 const c=first.columns[0];
 assert.deepEqual(c.counts,{valid:4,missing:2,invalid:1,censored:2,unresolved:1});
 assert.equal(c.eligible,3);
 assert.equal(c.compatibleText,1);
 assert.equal(c.excluded,7);
 assert.equal(c.profile.metrics.mean.value,4/3);
 assert.ok(c.warnings.includes('CENSORED_EXCLUDED'));
 assert.equal(c.profile.histogram.bins.reduce((n,bin)=>n+bin.count,0),3);
 assert.equal((await dispatch('statisticalProfile',args)).cached,true);
 const short=await dispatch('statisticalProfile',{...args,selection:{start:1,end:3}});
 assert.equal(short.cached,false);
 assert.equal(short.columns[0].profile.metrics.mean.value,3);
 const historical=await dispatch('range',{...pin(d),limit:10});
 assert.deepEqual(historical.columns[0].values,[1,3,'2','<0.01','ND','NA',null,'bad','1,234',0]);
});

test('categorical profiles preserve exact typed identity, whitespace, signed zero and bounded output',async()=>{
 const {createWorkerService}=await worker;
 const dispatch=createWorkerService();
 const values=['A','a',' A','A ','É','E\u0301','01',1,true,'true','__proto__',-0,0,'A','',null];
 const d=dispatch('register',{input:base([{name:'Segment',type:'mixed',roles:['nominal'],
  validationPolicy:{blankIsMissing:false}}],values.map(v=>[v]))});
 const result=(await dispatch('statisticalProfile',{...pin(d),columnIds:[d.columns[0].id]})).columns[0];
 assert.equal(result.profile.distinct,14);
 assert.equal(result.profile.modes.values[0].value,'A');
 assert.equal(result.profile.modes.count,2);
 assert.ok(result.profile.frequencies.some(entry=>Object.is(entry.value,-0)));
 assert.ok(result.profile.frequencies.some(entry=>Object.is(entry.value,0)));
 assert.equal(result.profile.frequencies.reduce((n,item)=>n+item.count,0),15);
 assert.equal(result.profile.frequencies[0].validFraction,2/15);
 assert.equal(result.profile.frequencies[0].totalFraction,2/16);
 const simple=dispatch('register',{input:base([{name:'Control group',type:'text'}],[['A'],['A']])});
 const summary=(await dispatch('statisticalProfile',{...pin(simple),columnIds:[simple.columns[0].id],detail:'summary'})).columns[0];
 assert.equal(summary.warnings.includes('HIGH_CARDINALITY'),false);
 assert.equal(summary.profile.modes.values[0].value,'A');
 assert.deepEqual(summary.profile.frequencies,[]);
 const high=dispatch('register',{input:base([{name:'Identifier',type:'text'}],
  Array.from({length:20001},(_,i)=>['SID'+i]))});
 const highResult=(await dispatch('statisticalProfile',{...pin(high),columnIds:[high.columns[0].id]})).columns[0];
 assert.equal(highResult.profile.limited,true);
 assert.equal(highResult.profile.distinct,null);
 assert.equal(highResult.profile.otherCount,20001);
});

test('Boolean and temporal profiles follow explicit policies and preserve canonical extrema',async()=>{
 const {createWorkerService}=await worker;
 const dispatch=createWorkerService();
 const d=dispatch('register',{input:base([
  {name:'Passed',type:'boolean',validationPolicy:{booleanWords:true,booleanBinary:true}},
  {name:'Visit',type:'date',validationPolicy:{dateFormat:'dmy'}},
  {name:'Elapsed',type:'duration'}
 ],[[true,'01/02/2026',-Number.MAX_SAFE_INTEGER],['No','2026-01-01',Number.MAX_SAFE_INTEGER-1],
  [1,'2026-01-01',0],['Yes',null,null],['unknown','2025-02-29',null]])});
 const r=await dispatch('statisticalProfile',{...pin(d),columnIds:d.columns.map(c=>c.id)});
 assert.deepEqual(r.columns.map(c=>c.format),['boolean','temporal','temporal']);
 assert.equal(r.columns[0].profile.trueCount,3);
 assert.equal(r.columns[0].profile.falseCount,1);
 assert.equal(r.columns[0].counts.invalid,1);
 assert.equal(r.columns[1].profile.earliest,20454);
 assert.equal(r.columns[1].profile.latest,20485);
 assert.equal(r.columns[1].profile.distinct,2);
 assert.deepEqual(r.columns[1].profile.groups,[{label:'2026',count:3}]);
 assert.equal(r.columns[2].profile.span,null);
 assert.equal(r.columns[2].profile.spanReason,'UNREPRESENTABLE_SPAN');
 assert.equal(r.columns[2].profile.groupingReason,'SPAN_EXCEEDS_SAFE_INTEGER_GROUPING');
});

test('relationship and duplicate profiles use aligned source rows and explicit tuple identity',async()=>{
 const {createWorkerService}=await worker;
 const dispatch=createWorkerService();
 const columns=[{name:'X',type:'number'},{name:'Y',type:'number'},{name:'Group',type:'mixed'}];
 const expected=[[10,20,'01'],[null,25,'01'],[30,40,1],[30,40,1],['<0.1',50,-0],[60,'65',0],['bad',3,0]];
 const d=dispatch('register',{input:base(columns,expected)});
 const [x,y,group]=d.columns.map(c=>c.id);
 const relation=(await dispatch('statisticalProfile',{...pin(d),kind:'pair',columnIds:[x,y]})).pair;
 assert.equal(relation.eligible,3);
 assert.deepEqual(relation.exclusions,{missing:1,invalid:1,censored:1,unresolved:0,compatibleText:1});
 assert.ok(Math.abs(relation.metrics.pearson.value-1)<1e-14);
 assert.ok(Math.abs(relation.metrics.spearman.value-1)<1e-14);
 assert.ok(Math.abs(relation.metrics.sampleCovariance.value-400/3)<1e-12);
 const duplicates=(await dispatch('statisticalProfile',{...pin(d),kind:'duplicates',columnIds:[x,y,group]})).duplicates;
 assert.equal(duplicates.eligible,4);
 assert.equal(duplicates.groups,1);assert.equal(duplicates.rows,2);assert.equal(duplicates.extra,1);
 const categories=(await dispatch('statisticalProfile',{...pin(d),kind:'duplicates',columnIds:[group]})).duplicates;
 assert.equal(categories.distinct,4);
 assert.equal(categories.extra,3);
});

test('overview is lazy, pinned history is immutable, mutations invalidate cache and requests remain bounded',async()=>{
 const {createWorkerService}=await worker;
 const dispatch=createWorkerService();
 const d=dispatch('register',{input:base([{name:'Process',type:'number'},{name:'Region',type:'text'}],
  [[2,'A'],[2,'A'],[null,'A']])});
 const overview=await dispatch('statisticalProfile',{...pin(d),kind:'overview'});
 assert.equal(overview.columns.length,0);
 assert.equal(overview.overview.cells,6);
 assert.equal(overview.overview.constantColumns,2);
 assert.equal(overview.overview.missingColumns,1);
 const args={...pin(d),columnIds:[d.columns[0].id],detail:'summary'};
 assert.equal((await dispatch('statisticalProfile',args)).columns[0].profile.histogram,null);
 const rowId=dispatch('range',{...pin(d),limit:1}).rowIds[0];
 await dispatch('explorerEdit',{...pin(d),columnId:d.columns[0].id,rowIndex:0,rowId,value:99});
 assert.equal((await dispatch('statisticalProfile',args)).cached,false);
 assert.equal((await dispatch('statisticalProfile',args)).columns[0].profile.metrics.mean.value,2);
 assert.equal((await dispatch('statisticalProfile',{...args,version:2})).columns[0].profile.metrics.mean.value,50.5);
 for(const bad of [{...args,bins:81},{...args,percentiles:Array(25).fill(.5)},
  {...args,selection:{start:0,end:4}},{...args,workspaceId:'foreign'},{...args,columnIds:[d.columns[0].id,d.columns[0].id]}]){
  await assert.rejects(dispatch('statisticalProfile',bad),{code:'INVALID_PROFILE_REQUEST'});
 }
 dispatch('delete',{id:d.id,version:2});
 await assert.rejects(dispatch('statisticalProfile',args),{code:'UNKNOWN_DATASET'});
});

test('profile cancellation prevents cache publication and late read results are discarded',async()=>{
 const {createWorkerService}=await worker;
 const dispatch=createWorkerService();
 const d=dispatch('register',{input:base([{name:'Quality',type:'number'}],Array.from({length:50000},(_,i)=>[i]))});
 const args={...pin(d),columnIds:[d.columns[0].id]};
 const control=new AbortController();
 let calls=0;
 await assert.rejects(dispatch('statisticalProfile',args,control.signal,()=>{calls++;control.abort();}),{code:'ABORTED'});
 assert.equal(calls,1);
 assert.equal((await dispatch('statisticalProfile',args)).cached,false);
 const {DatasetWorkerClient}=await client;
 let receive,sent;
 const fake={addEventListener(kind,fn){if(kind==='message')receive=fn;},postMessage(m){if(!m.kind)sent=m;},terminate(){}};
 const workerClient=new DatasetWorkerClient({workerFactory:()=>fake});
 const late=new AbortController();
 const pending=workerClient.request('statisticalProfile',args,{signal:late.signal});
 late.abort();receive({data:{protocol:1,id:sent.id,ok:true,value:'late profile'}});
 await assert.rejects(pending,{code:'ABORTED'});
 workerClient.close();
});

test('policy, rename, duplicate and linked replacement preserve the correct profile pins',async()=>{
 const {createWorkerService}=await worker;
 const dispatch=createWorkerService();
 const manage=(action,options)=>dispatch('manageDatasets',{action,...options});
 const register=(name,rows)=>dispatch('register',{input:base([{name:'Value',type:'number'}],rows,name)});
 const request=d=>({...pin(d),columnIds:[d.columns[0].id]});
 const run=d=>dispatch('statisticalProfile',request(d));
 const managerPin=d=>({id:d.id,version:d.version});
 const a=register('Current',[[2],['NA'],[4]]),replacement=register('Laboratory correction',[[10],[14]]);
 assert.equal((await run(a)).columns[0].counts.invalid,1);
 assert.equal((await run(a)).cached,true);
 const revised=await dispatch('validationRevision',{...pin(a),columnId:a.columns[0].id,
  change:{validationPolicy:{missingTokens:['NA']}},apply:true});
 const policy={...a,version:revised.version};
 assert.equal((await run(policy)).columns[0].counts.missing,1);
 const old=await run(a);
 assert.equal(old.cached,false);
 assert.equal(old.columns[0].counts.invalid,1);
 const renamed=manage('rename',{pin:managerPin(policy),name:'Calibration'}).dataset;
 assert.equal((await run({...a,version:renamed.version})).columns[0].profile.metrics.mean.value,3);
 const copied=manage('duplicate',{pin:managerPin(renamed),expectedVersion:renamed.version,name:'QA copy',requestKey:'c0e00b77-7666-4aa5-aba8-129982951aab'}).dataset;
 const copy=dispatch('list').datasets.find(d=>d.id===copied.id);
 const rowId=dispatch('range',{...pin(copy),limit:1}).rowIds[0];
 const edited=await dispatch('explorerEdit',{...pin(copy),columnId:copy.columns[0].id,rowIndex:0,rowId,value:24});
 assert.equal((await run(edited)).columns[0].profile.metrics.mean.value,14);
 assert.equal((await run({...a,version:renamed.version})).columns[0].profile.metrics.mean.value,3);
 const linked=manage('replace',{pin:managerPin(renamed),source:managerPin(replacement),name:'Successor',requestKey:'422ca575-119a-464a-9cf7-bfc7cca37575',confirmed:true}).dataset;
 const successor=dispatch('list').datasets.find(d=>d.id===linked.id);
 assert.equal((await run(successor)).columns[0].profile.metrics.mean.value,12);
 assert.equal(manage('deletePreview',{pin:managerPin(renamed)}).canDelete,false);
 manage('delete',{pin:managerPin(successor),confirmed:true});
 await assert.rejects(run(successor),{code:'UNKNOWN_DATASET'});
});

test('paired covariance retains tiny terms when extreme opposite products cancel',async()=>{
 const {pairStatistics}=await import('../pyplot/core/profile-paired.mjs');
 const magnitude=1e308,small=1e-20;
 const result=await pairStatistics(Float64Array.of(magnitude,magnitude,small,-small),
  Float64Array.of(magnitude,-magnitude,magnitude,-magnitude),async()=>{});
 assert.ok(Math.abs(result.populationCovariance.value/5e287-1)<1e-15);
 assert.ok(Math.abs(result.sampleCovariance.value/(2e288/3)-1)<1e-15);
 assert.deepEqual(result.pearson,{value:null,reason:'NUMERIC_UNDERFLOW'});
 assert.equal(result.spearman.value>0,true);
 const huge=2**1023,tiny=3*2**-53;
 for(const sign of [-1,1]){
  const subnormal=await pairStatistics(Float64Array.of(huge,huge,sign*tiny,-sign*tiny),
   Float64Array.of(huge,-huge,huge,-huge),async()=>{});
  assert.equal(subnormal.pearson.value,sign*Number.MIN_VALUE);
 }
});
