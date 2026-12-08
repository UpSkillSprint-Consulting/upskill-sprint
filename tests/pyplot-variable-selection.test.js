const {test}=require('node:test');
const assert=require('node:assert/strict');
const worker=import('../pyplot/core/worker-service.mjs');
const pairing=import('../pyplot/core/variable-pairing.mjs');
const register=(dispatch,columns,rows)=>dispatch('register',{input:{name:'Selection fixture',source:{kind:'sample'},columns,rows}});
const pin=d=>({datasetId:d.id,version:d.version});
const spec=(dataset,analysisId,roles,pairing,policies,options)=>({
 schemaVersion:1,analysisId,analysisSchemaVersion:1,datasetPin:pin(dataset),roles,
 ...(pairing?{pairing}:{}),...(policies?{policies}:{}),...(options?{options}:{})
});

test('pair plans preserve directed order, matrix settings, and expansion bounds',async()=>{
 const {buildPairing}=await pairing;
 const roles={x:['x2','x1'],y:['y2','y1']};
 assert.deepEqual(buildPairing(roles,{mode:'all-combinations'}).pairs,[
  {x:'x2',y:'y2'},{x:'x2',y:'y1'},{x:'x1',y:'y2'},{x:'x1',y:'y1'}
 ]);
 assert.deepEqual(buildPairing(roles,{mode:'custom',pairs:[{x:'x1',y:'y1'},{x:'x2',y:'y1'}]}).pairs,
  [{x:'x1',y:'y1'},{x:'x2',y:'y1'}]);
 assert.throws(()=>buildPairing(roles,{mode:'custom',pairs:[{x:'unknown',y:'y1'}]}),{code:'INVALID_CUSTOM_PAIR'});
 assert.equal(buildPairing({measurement:['a','b','c']},{mode:'symmetric',triangle:'both',diagonal:true}).pairCount,9);
 const panels=buildPairing(roles,{mode:'all-combinations',presentation:'panel-per-x'});
 assert.deepEqual([panels.pairCount,panels.panelCount,panels.panelRole,panels.seriesRole],[4,2,'x','y']);
 const customPanel=buildPairing(roles,{mode:'custom',presentation:'panel-per-y',pairs:[{x:'x1',y:'y1'},{x:'x2',y:'y1'}]});
 assert.deepEqual([customPanel.pairCount,customPanel.panelCount,customPanel.panelRole,customPanel.seriesRole],[2,1,'y','x']);
 assert.deepEqual(buildPairing({measurement:['a','b','c']},{mode:'symmetric',triangle:'lower'}).pairs,
  [{x:'b',y:'a'},{x:'c',y:'a'},{x:'c',y:'b'}]);
 assert.throws(()=>buildPairing({x:Array.from({length:20},(_,i)=>'X'+i),y:Array.from({length:20},(_,i)=>'Y'+i)},
  {mode:'all-combinations'}),{code:'PAIRING_LIMIT'});
});

test('typed roles inspect same-row values and exclude companion absences independently of other pairs',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const dataset=register(dispatch,[{name:'A',type:'number'},{name:'B',type:'number'},{name:'Y',type:'number'},{name:'Group',type:'text'}],
  [[1,3,5,'A'],[2,null,6,'A'],[3,4,7,null],['<2',5,8,'B'],['3',6,9,'B']]);
 const [x1,x2,y,group]=dataset.columns.map(c=>c.id);
 const check=(missingValues)=>dispatch('variableSelection',{action:'validate',specification:
  spec(dataset,'scatter',{x:[x1,x2],y:[y],group:[group]},{mode:'many-to-one'},{missingValues})});
 const pairwise=await check('pairwise-complete');
 assert.equal(pairwise.status,'valid');
 assert.deepEqual(pairwise.diagnostics.pairs.map(pair=>[pair.eligible,pair.excluded]),[[2,3],[3,2]]);
 assert.deepEqual(pairwise.diagnostics.pairs[0].counts,{missing:1,invalid:0,unresolved:1,censored:1});
 const listwise=await check('listwise-complete');
 assert.deepEqual(listwise.diagnostics.pairs.map(pair=>pair.eligible),[1,1]);
 assert.equal((await check('reject')).status,'invalid');
});
test('wide worker metadata search and exact pinned serialization do not expose cells',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const dataset=register(dispatch,Array.from({length:2000},(_,i)=>({name:i===1999?'Measure Δ <img>':i<2?'Repeated':'Variable '+(i+1),type:i%2?'number':'text'})),
  [Array.from({length:2000},(_,i)=>i%2?42:'private fixture')]);
 const [text,first]=dataset.columns,last=dataset.columns.at(-1);
 const invoke=(action,extra)=>dispatch('variableSelection',{action,...extra});
 const page=await invoke('variables',{datasetPin:pin(dataset),analysisId:'scatter',roleId:'x',
  query:{search:'measure Δ',types:['number'],limit:10,assignableOnly:true}});
 assert.deepEqual(page.items.map(x=>x.id),[last.id]);
 assert.equal(page.items[0].ordinal,2000);assert.equal(JSON.stringify(page).includes('private fixture'),false);
 const request=spec(dataset,'scatter',{x:[last.id],y:[first.id]},{mode:'one-to-one'});
 const serialized=await invoke('serialize',{specification:request});
 assert.equal(serialized.status,'valid');
 const restored=await invoke('restore',{serialized:serialized.serialized});
 assert.deepEqual(restored.specification,serialized.specification);
 const a=await invoke('serialize',{specification:{...request,roles:{y:[first.id],x:[last.id]}}});
 assert.equal(a.serialized,serialized.serialized);
 assert.equal((await invoke('validate',{specification:{...request,roles:{x:[text.id],y:[first.id]}}})).status,'invalid');
 const rename=dispatch('manageDatasets',{action:'rename',pin:{id:dataset.id,version:1},name:'Revision'}).dataset;
 assert.equal((await invoke('restore',{serialized:serialized.serialized})).specification.datasetPin.version,1);
 const remap=await invoke('remap',{serialized:serialized.serialized,datasetPin:pin(rename)});
 assert.equal(remap.status,'valid');assert.equal(remap.specification.datasetPin.version,2);
 assert.ok(remap.remapping.every(entry=>entry.status==='verified'));
 dispatch('delete',{id:dataset.id,version:2});
 assert.equal((await invoke('restore',{serialized:serialized.serialized})).errors[0].code,'UNKNOWN_DATASET');
 const replacement=register(dispatch,[{name:'Different X',type:'number'},{name:'Different Y',type:'number'}],[[1,2]]);
 const mappings=[{from:last.id,to:replacement.columns[0].id},{from:first.id,to:replacement.columns[1].id}];
 const recovery={serialized:serialized.serialized,datasetPin:pin(replacement),mappings};
 assert.equal((await invoke('remap',recovery)).errors[0].code,'REMAP_CONFIRMATION_REQUIRED');
 const recovered=await invoke('remap',{...recovery,acknowledgeChanges:true});
 assert.equal(recovered.status,'valid');
 assert.ok(recovered.remapping.every(entry=>entry.status==='explicit'&&entry.sourceMetadataUnavailable));
});

test('metadata category filter identifies declared categories and remapping uses exact derived lineage',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const base=register(dispatch,[{name:'Observed',type:'number'},{name:'Category code',type:'integer',roles:['ordinal']},
  {name:'Flag',type:'boolean'},{name:'Outcome',type:'number'}],[[1,2,true,3]]);
 const [x,category,flag,y]=base.columns;
 const page=await dispatch('variableSelection',{action:'variables',datasetPin:pin(base),
  query:{measurementLevels:['nominal','ordinal']}});
 assert.deepEqual(page.items.map(item=>item.id),[category.id,flag.id]);
 const copy=dispatch('duplicate',{id:base.id,name:'Registered derivative'});
 const serialized=JSON.stringify(spec(base,'scatter',{x:[x.id],y:[y.id]},{mode:'one-to-one'}));
 const remap=await dispatch('variableSelection',{action:'remap',serialized,datasetPin:pin(copy)});
 assert.equal(remap.status,'valid');
 assert.ok(remap.remapping.every(entry=>entry.status==='lineage'));
 const unrelated=register(dispatch,[{name:'Observed',type:'number'},{name:'Outcome',type:'number'}],[[1,3]]);
 const rejected=await dispatch('variableSelection',{action:'remap',serialized,datasetPin:pin(unrelated)});
 assert.equal(rejected.errors[0].code,'REMAP_CONFIRMATION_REQUIRED');
 assert.ok(rejected.remapping.every(entry=>entry.status==='unmapped'));
});

test('one-to-many derived lineage requires an explicit destination even for same-name source columns',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const source=register(dispatch,[{name:'Repeated',type:'number'},{name:'Repeated',type:'number'}],[[null,10],[2,11]]);
 const [x,y]=source.columns;
 assert.notEqual(x.id,y.id);
 assert.equal(x.name,y.name);
 const selected=spec(source,'scatter',{x:[x.id],y:[y.id]},{mode:'one-to-one'});
 const check=(action,fields)=>dispatch('variableSelection',{action,...fields});
 const original=await check('confirm',{specification:selected});
 assert.equal(original.status,'valid');
 assert.equal(original.diagnostics.pairs[0].eligible,1);
 assert.equal(original.diagnostics.pairs[0].counts.missing,1);

 const preview=await dispatch('transform',{action:'preview',specification:{schemaVersion:1,operation:'columns',
  sourcePins:[pin(source)],parameters:{action:'duplicate',columnId:x.id,name:'Duplicated measurement'},
  output:{name:'Ambiguous lineage fixture'}}});
 const derived=await dispatch('transform',{action:'execute',requestKey:'phase19_ambiguous_lineage',confirmed:true,token:preview.token});
 const input={serialized:JSON.stringify(selected),datasetPin:derived.outputPin};
 const pending=await check('remap',input);
 assert.equal(pending.status,'invalid');
 assert.equal(pending.errors[0].code,'REMAP_CONFIRMATION_REQUIRED');
 assert.deepEqual(pending.remapping.map(entry=>entry.status),['ambiguous','lineage']);
 assert.equal(pending.remapping[0].to,null);

 const page=await check('variables',{datasetPin:derived.outputPin});
 const chosen=page.items.find(column=>column.name==='Duplicated measurement');
 assert.ok(chosen);
 const remapped=await check('remap',{...input,mappings:[{from:x.id,to:chosen.id}]});
 assert.equal(remapped.status,'valid');
 assert.deepEqual(remapped.remapping.map(entry=>entry.status),['explicit','lineage']);
 assert.deepEqual(remapped.specification.datasetPin,derived.outputPin);
 assert.deepEqual(remapped.specification.roles.x,[chosen.id]);
 assert.deepEqual(remapped.diagnostics.pairs[0].counts,original.diagnostics.pairs[0].counts);
 assert.deepEqual(original.specification.datasetPin,pin(source));
});

test('invalid counts, weights and an unresolved secondary timestamp tie block confirmation',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const dataset=register(dispatch,[{name:'Count',type:'number'},{name:'Size',type:'number'},{name:'Time',type:'time'},
  {name:'Tie breaker',type:'number'},{name:'Weight',type:'number'}],
 [[2,4,1,1,0],[6,5,1,1,-1],[1.5,2,2,1,2]]);
 const [defectiveCount,sampleSize,time,secondary,weight]=dataset.columns.map(c=>c.id);
 const validate=specification=>dispatch('variableSelection',{action:'confirm',specification});
 const b=await validate(spec(dataset,'binomial',{defectiveCount:[defectiveCount],sampleSize:[sampleSize]}));
 assert.ok(b.errors.some(x=>x.code==='DEFECTIVES_EXCEED_SAMPLE_SIZE'));
 assert.equal(b.diagnostics.roleChecks.find(x=>x.roleId==='defectiveCount').violations,1);
 const w=await validate(spec(dataset,'regression',{response:[defectiveCount],continuousPredictor:[sampleSize],weight:[weight]},null,null,{weightType:'analytical'}));
 assert.ok(w.errors.some(x=>x.code==='ROLE_DATA_CONSTRAINT'));
 const t=await validate(spec(dataset,'sequence',{measurement:[sampleSize],time:[time]},null,null,
  {timeTies:'require-secondary',secondaryOrderColumnId:secondary}));
 assert.ok(t.errors.some(x=>x.code==='TIME_TIE_POLICY'));
});
test('sequence diagnostics warn about unresolved time, repeated order keys, subgroup gaps and sorted provenance',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const base=register(dispatch,[{name:'Measurement',type:'number'},{name:'Order',type:'number'},
  {name:'Time',type:'date'},{name:'Group',type:'text'}],[[6,1,'01/02/03','A'],[5,1,null,null],[4,2,'2026-11-26','B']]);
 const [measurement,order,time,subgroup]=base.columns.map(column=>column.id);
 const selection=spec(base,'sequence',{measurement:[measurement],order:[order],time:[time]},null,
  {observationOrder:'column-order'},{orderDirection:'asc'});
 const confirm=specification=>dispatch('variableSelection',{action:'confirm',specification});
 const reviewed=await confirm(selection);
 assert.ok(reviewed.warnings.some(issue=>issue.code==='DUPLICATE_ORDER_KEYS'));
 assert.ok(reviewed.warnings.some(issue=>issue.code==='TIME_UNRESOLVED'));
 const grouped=await confirm(spec(base,'subgroup',{measurement:[measurement],subgroup:[subgroup]}));
 assert.ok(grouped.warnings.some(issue=>issue.code==='MISSING_SUBGROUP_EXCLUDED'));
 const fixed=await confirm(spec(base,'subgroup',{measurement:[measurement]},null,null,
  {subgroupMode:'fixed',subgroupSize:2,subgroupOrder:'column-order'}));
 assert.ok(fixed.errors.some(issue=>issue.code==='SUBGROUP_ORDER_REQUIRED'));
 const preview=await dispatch('transform',{action:'preview',specification:{schemaVersion:1,operation:'sort',
  sourcePins:[pin(base)],parameters:{keys:[{columnId:order,direction:'desc'}]},output:{name:'Sorted source'}}});
 const transformed=await dispatch('transform',{action:'execute',requestKey:'phase19_sorted_source',confirmed:true,token:preview.token});
 const recovered=await dispatch('variableSelection',{action:'remap',serialized:JSON.stringify(selection),datasetPin:transformed.outputPin});
 assert.equal(recovered.status,'valid');
 assert.ok(recovered.remapping.every(entry=>entry.status==='lineage'));
 assert.ok(recovered.warnings.some(issue=>issue.code==='SORTED_SOURCE'));
});
test('malformed fields, forged metadata and cancelled scans cannot authorize confirmation',async()=>{
 const {createWorkerService}=await worker,dispatch=createWorkerService();
 const dataset=register(dispatch,[{name:'X',type:'number'}],Array.from({length:50000},(_,i)=>[i]));
 const measure=dataset.columns[0].id,request=spec(dataset,'histogram',{measurement:[measure]});
 const cancel=new AbortController();
 await assert.rejects(dispatch('variableSelection',{action:'confirm',specification:request},cancel.signal,()=>cancel.abort()),{code:'ABORTED'});
 assert.equal((await dispatch('variableSelection',{action:'confirm',specification:request})).status,'valid');
 await assert.rejects(dispatch('variableSelection',{action:'validate',specification:{...request,workspaceId:'foreign'}}),
  {code:'INVALID_SELECTION_REQUEST'});
 const raw=JSON.stringify(request).replace('"roles":{','"roles":{"__proto__":[],');
 assert.equal((await dispatch('variableSelection',{action:'restore',serialized:raw})).errors[0].code,'INVALID_SELECTION_REQUEST');
 const invalid=await dispatch('variableSelection',{action:'restore',serialized:JSON.stringify({...request,analysisSchemaVersion:7})});
 assert.equal(invalid.errors[0].code,'UNSUPPORTED_SELECTION_VERSION');
});
