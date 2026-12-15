const {test}=require('node:test');
const assert=require('node:assert/strict');
const worker=import('../pyplot/core/worker-service.mjs');
const portable=import('../pyplot/core/workspace-portable.mjs');
const ws=(dispatch,action,args={},signal,onProgress)=>dispatch('workspacePersistence',{action,...args},signal,onProgress);
const register=(dispatch,name,columns,rows)=>dispatch('register',{input:{name,source:{kind:'sample'},columns,rows}});
const pin=data=>({datasetId:data.id,version:data.version});
const by=(data,i)=>data.columns[i].id;
const preview=(dispatch,input,options)=>dispatch('analysisData',{action:'prepare',request:input},options);

test('portable reconstruction is bit-exact for mixed scalars and registry revisions',async()=>{
 const {createWorkerService}=await worker,source=createWorkerService();
 const data=register(source,'Manufacturing',[
  {name:'Measurement',type:'number'},{name:'Machine',type:'mixed'},{name:'When',type:'datetime'},
  {name:'Censored',type:'number'}
 ],[[-0,'',1735689600000,'<2'],[Number.MIN_VALUE,true,1735689600001,'ND'],
   [Number.MAX_VALUE,1,null,'>100'],[null,'1',1735689600002,null]]);
 const p=pin(data),[x,machine,time,censor]=data.columns.map(c=>c.id);
 const before=source('range',{...p,offset:0,limit:4,columnOffset:0,columnLimit:4});
 const changed=await source('explorerEdit',{...p,columnId:x,rowIndex:1,rowId:before.rowIds[1],value:22});
 source('manageDatasets',{action:'rename',pin:{id:data.id,version:changed.version},name:'Revised'});
 source('manageDatasets',{action:'select',pin:{id:data.id,version:1}});
 const selection={schemaVersion:1,analysisSchemaVersion:1,analysisId:'histogram',datasetPin:p,
  roles:{measurement:[x],group:[machine]}};
 const provider={providerSchemaVersion:1,selection,rowSelection:{mode:'range',offset:0,count:3},output:{kind:'auto',delivery:'bounded'}};
 const explorer={datasetPin:p,query:{filter:{columnId:censor,state:'censored'},sort:{columnId:time,direction:'desc'}},columnId:machine,columnOffset:1};
 const captured=await ws(source,'capture',{confirmed:true,configuration:{selector:selection,provider,explorer}});
 assert.equal(captured.datasetCount,1);
 const destination=createWorkerService({portableImportsEnabled:true});
 register(destination,'Unsaved prior',[{name:'prior'}],[[false]]);
 const imported=await ws(destination,'importPortable',{confirmed:true,blob:captured.blob});
 assert.deepEqual(imported.activePin,p);
 assert.deepEqual(imported.configuration.explorer,explorer);
 assert.deepEqual(imported.configuration.selector,captured.configuration.selector);
 const result=destination('range',{...p,offset:0,limit:4,columnOffset:0,columnLimit:4});
 assert.deepEqual(result,before);
 assert.ok(Object.is(result.columns[0].values[0],-0));
 assert.equal(destination('range',{datasetId:data.id,version:3,offset:0,limit:4,columnOffset:0,columnLimit:4}).columns[0].values[1],22);
 assert.equal(destination('metadata',{datasetId:data.id,version:3}).name,'Revised');
 const pa=await preview(source,captured.configuration.provider),pb=await preview(destination,imported.configuration.provider);
 assert.deepEqual(pa.diagnostics,pb.diagnostics);
 const read=(dispatch,record)=>dispatch('analysisData',{action:'page',handle:record.handle,offset:0,limit:10});
 assert.deepEqual((await read(source,pa)).rows,(await read(destination,pb)).rows);
 const again=await ws(destination,'capture',{confirmed:true,configuration:imported.configuration});
 assert.equal(again.fingerprint,captured.fingerprint);
 await assert.rejects(ws(source,'inspectPortable',{blob:captured.blob}),{code:'IMPORTS_DISABLED'});
 await assert.rejects(ws(source,'importPortable',{blob:captured.blob,confirmed:true}),{code:'IMPORTS_DISABLED'});
});

test('temporary archive allocation failure preserves the active workspace and permits a retry',async()=>{
 const {createWorkerService}=await worker;
 const source=createWorkerService(),target=createWorkerService({portableImportsEnabled:true});
 const saved=register(source,'Saved fixture',[{name:'Value',type:'number'}],[[5],[7]]);
 const prior=register(target,'Active fixture',[{name:'Value',type:'number'}],[[11]]);
 const {blob}=await ws(source,'capture',{confirmed:true});
 // Let the header and manifest load before simulating a binary frame allocation failure.
 class AllocationLimitedBlob extends Blob{
  reads=0;
  slice(start,end){
   if(++this.reads===3)throw new RangeError('Synthetic ArrayBuffer allocation limit');
   return super.slice(start,end);
  }
 }
 const limited=new AllocationLimitedBlob([blob]);
 await assert.rejects(ws(target,'importPortable',{confirmed:true,blob:limited}),{code:'WORKSPACE_RESOURCE_LIMIT',message:/Temporary memory/});
 assert.equal(limited.reads,3);
 assert.equal(target('list').activeId,prior.id);
 const restored=await ws(target,'importPortable',{confirmed:true,blob});
 assert.deepEqual(restored.activePin,pin(saved));
});

test('selected workspace exports retain each saved analysis and its exact dataset dependency',async()=>{
 const {createWorkerService}=await worker,source=createWorkerService();
 const left=register(source,'Left',[{name:'Value',type:'number'}],[[1],[2]]);
 const right=register(source,'Right',[{name:'Value',type:'number'}],[[3],[4]]);
 const analyses=[left,right].map((data,index)=>({
  id:'00000000-0000-4000-8000-00000000000'+index,
  label:'Histogram · '+data.name,
  specification:{schemaVersion:1,analysisSchemaVersion:1,analysisId:'histogram',
   datasetPin:pin(data),roles:{measurement:[by(data,0)]}}
 }));
 const args={confirmed:true,mode:'selected',datasetIds:[left.id],configuration:{analyses}};
 const captured=await ws(source,'capture',args);
 assert.equal(captured.datasetCount,2);
 const decoded=await (await portable).deserializeWorkspace(captured.blob);
 assert.deepEqual(decoded.dependencies,[pin(left),pin(right)]);
 const target=createWorkerService({portableImportsEnabled:true});
 const restored=await ws(target,'importPortable',{confirmed:true,blob:captured.blob});
 assert.deepEqual(restored.configuration.analyses,captured.configuration.analyses);
 await assert.rejects(ws(source,'capture',{...args,configuration:{analyses:[analyses[0],analyses[0]]}}),
  {code:'INVALID_WORKSPACE_CONFIGURATION'});
});

test('selected exports carry multi-parent transformation lineage',async()=>{
 const {createWorkerService}=await worker,source=createWorkerService();
 const left=register(source,'Left',[{name:'Key',type:'number'},{name:'A',type:'number'}],[[1,7],[2,11]]);
 const right=register(source,'Right',[{name:'Key',type:'number'},{name:'B',type:'number'}],[[1,13],[2,17]]);
 const spec={schemaVersion:1,operation:'join',sourcePins:[pin(left),pin(right)],
  parameters:{kind:'inner',leftKeys:[by(left,0)],rightKeys:[by(right,0)]},
  output:{name:'Joined'}};
 const plan=await source('transform',{action:'preview',specification:spec});
 const made=await source('transform',{action:'execute',token:plan.token,confirmed:true,requestKey:'workspace_restore_join_fixture'});
 const original=await source('transform',{action:'lineage',pin:made.outputPin,row:0});
 const file=await ws(source,'capture',{mode:'selected',datasetIds:[made.outputPin.datasetId],confirmed:true});
 assert.equal(file.datasetCount,3);
 const destination=createWorkerService({portableImportsEnabled:true});
 const restored=await ws(destination,'importPortable',{confirmed:true,blob:file.blob});
 assert.equal(restored.datasets.length,3);
 const clone=await destination('transform',{action:'lineage',pin:made.outputPin,row:0});
 assert.deepEqual(clone,original);
 const expected=source('range',{...made.outputPin,offset:0,limit:2,columnOffset:0,columnLimit:4});
 assert.deepEqual(destination('range',{...made.outputPin,offset:0,limit:2,columnOffset:0,columnLimit:4}),expected);
});

test('invalid files and interrupted restores preserve the active workspace',async()=>{
 const {createWorkerService}=await worker,{serializeWorkspace,deserializeWorkspace}=await portable;
 const source=createWorkerService();
 register(source,'Saved fixture',[{name:'Value',type:'number'}],Array.from({length:32000},(_,i)=>[i]));
 const file=await ws(source,'capture',{confirmed:true});
 const target=createWorkerService({portableImportsEnabled:true});
 const before=register(target,'Active prior',[{name:'Stable'}],[[false]]);
 const bytes=new Uint8Array(await file.blob.arrayBuffer());bytes[bytes.length-1]^=1;
 await assert.rejects(ws(target,'importPortable',{blob:new Blob([bytes]),confirmed:true}),{code:'CORRUPT_WORKSPACE'});
 assert.equal(target('list').activeId,before.id);
 const decoded=await deserializeWorkspace(file.blob);
 decoded.datasetGraph.datasets[0].versions[0].meta.rowCount+=1;
 const invalid=await serializeWorkspace(decoded);
 await assert.rejects(ws(target,'importPortable',{blob:invalid.blob,confirmed:true}),{code:'INVALID_WORKSPACE_PAYLOAD'});
 assert.equal(target('list').activeId,before.id);
 const control=new AbortController();
 await assert.rejects(ws(target,'importPortable',{blob:file.blob,confirmed:true},control.signal,()=>control.abort()),{code:'ABORTED'});
 assert.equal(target('list').activeId,before.id);
 await assert.rejects(ws(target,'new'),{code:'WORKSPACE_CONFIRMATION_REQUIRED'});
 const emptied=await ws(target,'new',{confirmed:true});
 assert.deepEqual(emptied.datasets,[]);
});

test('legacy version one migrates without writing the input and a future version is rejected',async()=>{
 const {createWorkerService}=await worker,{deserializeWorkspace}=await portable;
 const source=createWorkerService();
 const before=register(source,'Revision fixture',[{name:'Unicode',type:'text'}],[['é'],['𝛑']]);
 const captured=await ws(source,'capture',{confirmed:true});
 const original=Buffer.from(await captured.blob.arrayBuffer());
 const magicBytes=Buffer.byteLength('PYPLOTWS1\n'),headerBytes=magicBytes+4+32;
 const jsonLength=original.readUInt32BE(magicBytes);
 const current=JSON.parse(original.subarray(headerBytes,headerBytes+jsonLength));
 const {mode,datasetGraph,configuration,frames}=current;
 function withManifest(manifest){
  const data=Buffer.from(JSON.stringify(manifest));
  const header=Buffer.from(original.subarray(0,headerBytes));
  header.writeUInt32BE(data.length,magicBytes);
  const {createHash}=require('node:crypto');
  createHash('sha256').update(data).digest().copy(header,magicBytes+4);
  return new Blob([header,data,original.subarray(headerBytes+jsonLength)]);
 }
 const legacy=withManifest({version:1,kind:mode,datasetGraph,configuration,frames});
 const unchanged=Buffer.from(await legacy.arrayBuffer());
 const target=createWorkerService({portableImportsEnabled:true});
 const restored=await ws(target,'importPortable',{confirmed:true,blob:legacy});
 assert.deepEqual(restored.activePin,pin(before));
 assert.deepEqual(target('range',{...pin(before),offset:0,limit:2}),source('range',{...pin(before),offset:0,limit:2}));
 assert.deepEqual(Buffer.from(await legacy.arrayBuffer()),unchanged);
 const migrated=await ws(target,'capture',{confirmed:true});
 assert.equal(migrated.fingerprint,captured.fingerprint);
 await assert.rejects(deserializeWorkspace(withManifest({...current,version:4})),{code:'UNSUPPORTED_WORKSPACE_VERSION'});
});
