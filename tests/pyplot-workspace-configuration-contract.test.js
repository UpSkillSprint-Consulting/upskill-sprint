const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {test}=require('node:test');

test('trusted configuration families preserve the version 2 wire format and reject unknown versions',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {deserializeWorkspace,serializeWorkspace}=await import('../pyplot/core/workspace-portable.mjs');
 let next=0;
 const source=createWorkerService({idFactory:()=>`configuration-fixture-${++next}`,clock:()=>new Date(0)});
 const saved=source('register',{input:{name:'Readings',source:{kind:'sample'},columns:[{name:'Reading',type:'number'}],rows:[[2],[4]]}});
 const datasetPin={datasetId:saved.id,version:1},[column]=saved.columns;
 const selector={schemaVersion:1,analysisSchemaVersion:1,analysisId:'histogram',datasetPin,roles:{measurement:[column.id]}};
 const provider={providerSchemaVersion:1,selection:selector};
 const explorer={datasetPin,columnId:column.id};
 const configuration={provider,explorer,selector};
 const capture=config=>source('workspacePersistence',{action:'capture',configuration:config,confirmed:true});
 const archive=await capture(configuration);
 const content=Buffer.from(await archive.blob.arrayBuffer());
 // This full-file digest was captured at 0e37d8ac before the family registry refactor.
 assert.equal(createHash('sha256').update(content).digest('hex'),'d9d23270ee9dfd0867720af93f70d19f47e3e0c94fa7ef95c1a036d631897342');

 const decoded=await deserializeWorkspace(archive.blob);
 assert.equal(decoded.version,2);
 assert.deepEqual(Object.keys(decoded.configuration),['explorer','selector','provider']);
 assert.deepEqual(decoded.dependencies,[datasetPin]);

 const target=createWorkerService({portableImportsEnabled:true});
 const restore=blob=>target('workspacePersistence',{action:'importPortable',blob,confirmed:true});
 const restored=await restore(archive.blob);
 assert.deepEqual(restored.configuration,archive.configuration);
 const recaptured=await target('workspacePersistence',{action:'capture',configuration:restored.configuration,confirmed:true});
 assert.deepEqual(Buffer.from(await recaptured.blob.arrayBuffer()),content);

 for(const [entry,code] of [
  [{unknownFamily:{schemaVersion:1}},'INVALID_WORKSPACE_REQUEST'],
  [{selector:{...selector,schemaVersion:2}},'UNSUPPORTED_SELECTION_VERSION'],
  [{provider:{...provider,providerSchemaVersion:2}},'UNSUPPORTED_PROVIDER_VERSION']
 ]){
  const invalid={...configuration,...entry};
  await assert.rejects(capture(invalid),{code});
  const altered=await serializeWorkspace({...decoded,configuration:invalid});
  await assert.rejects(restore(altered.blob),{code});
  assert.equal(target('list').activeId,saved.id);
 }
});

test('all eight analysis preparation consumers preserve pinned output across workspace restore',async t=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const source=createWorkerService();
 const columns=[['Horizontal','number'],['Vertical','number'],['Period','integer'],['Group','text'],['Exposure','number']];
 const data=source('register',{input:{name:'Consumer fixtures',source:{kind:'sample'},
  columns:columns.map(([name,type])=>({name,type})),rows:[[3,2,30,'B',1.5],[1,0,10,'A',4],[2,1,20,'A',2.5]]}});
 const [horizontal,vertical,period,group,exposure]=data.columns.map(column=>column.id);
 const datasetPin={datasetId:data.id,version:data.version};
 const sourceRange=source('range',{...datasetPin,offset:0,limit:3});
 const consumers=[
  ['scatter',{x:[horizontal],y:[vertical]},'paired-vectors',[1,2,3]],
  ['histogram',{measurement:[horizontal],group:[group]},'univariate',[1,2,3]],
  ['box-plot',{measurement:[horizontal],factor:[group]},'grouped',[1,2,3]],
  ['correlation',{measurement:[horizontal,vertical]},'matrix',[1,2,3]],
  ['regression',{response:[vertical],continuousPredictor:[horizontal],weight:[exposure]},'matrix',[1,2,3],{options:{weightType:'analytical'}}],
  ['sequence',{measurement:[horizontal],order:[period],stage:[group]},'ordered',[2,3,1],{policies:{observationOrder:'column-order'},options:{orderDirection:'asc'}}],
  ['subgroup',{measurement:[horizontal],subgroup:[group]},'subgrouped',[1,2,3]],
  ['count-exposure',{defectCount:[vertical],exposure:[exposure],order:[period]},'count-exposure',[2,3,1],{policies:{observationOrder:'column-order'},options:{orderDirection:'asc'}}]
 ];
 const prepare=async(dispatch,request,expected)=>{
  const summary=await dispatch('analysisData',{action:'prepare',request});
  const {handle,...record}=summary;
  assert.equal(summary.status,'complete',JSON.stringify(summary.errors));
  try{
   const outputs=[];
   for(const {pairId} of summary.outputs){
    const page=await dispatch('analysisData',{action:'page',handle,pairId,offset:0,limit:3});
    assert.deepEqual(page.rows.map(row=>row.sourceRow),expected);
    assert.deepEqual(page.rows.map(row=>row.rowId),expected.map(index=>sourceRange.rowIds[index-1]));
    outputs.push(page.rows);
   }
   return {record,outputs};
  }finally{await dispatch('analysisData',{action:'release',handle});}
 };
 for(const [analysisId,roles,format,order,advanced] of consumers)await t.test(analysisId,async()=>{
  const selector={schemaVersion:1,analysisSchemaVersion:1,analysisId,datasetPin,roles,...advanced};
  const provider={providerSchemaVersion:1,selection:selector};
  const before=await prepare(source,provider,order);
  assert.equal(before.record.format,format);
  const captured=await source('workspacePersistence',{action:'capture',confirmed:true,configuration:{selector,provider}});
  const target=createWorkerService({portableImportsEnabled:true});
  const restored=await target('workspacePersistence',{action:'importPortable',confirmed:true,blob:captured.blob});
  assert.deepEqual(restored.configuration,captured.configuration);
  assert.deepEqual(await prepare(target,restored.configuration.provider,order),before);
 });
});
