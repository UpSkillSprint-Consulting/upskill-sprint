import {compileAnalysisPlan,fields,PROVIDER_VERSION,PAGE_ROWS,PAGE_CELLS,PAGE_BYTES,MAX_HANDLES,MAX_RETAINED_BYTES} from './analysis-data-contract.mjs';
import {buildEligibility,executionCheckpoint,projectionReader,scopeRows} from './analysis-data-projection.mjs';
import {orderAnalysisRows,partitionAnalysisRows,summarizeAnalysisRows} from './analysis-data-structures.mjs';
import {fail,integer} from './variable-selection-contract.mjs';

const ACTIONS={
 plan:['action','request'],prepare:['action','request'],page:['action','handle','pairId','offset','limit','columnOffset','columnLimit'],
 text:['action','handle','pairId','rowOffset','columnId','offset','limit'],
 describe:['action','handle'],release:['action','handle'],resources:['action']
};
const encoder=new TextEncoder(),MAX_AGE=15*60*1000,MAX_STRUCTURE_SUMMARY=64*1024,TEXT_CHUNK_UNITS=4096;
const protectedColumns=entries=>entries.map(({column})=>{
 const {id,name,type,unit}=column;
 return {id,name:name.slice(0,200),type,...(unit?{unit:unit.slice(0,80)}:{})};
});
const handleKey=value=>{
 if(typeof value!=='string'||!/^adp-[0-9a-f-]{36}$/.test(value))fail('INVALID_PROVIDER_HANDLE','Choose a valid prepared data handle');
 return value;
};
const bytes=value=>encoder.encode(JSON.stringify(value)).byteLength;

function publicDescription(plan){
 const {specification,dataset,scope}=plan;
 return {
  providerSchemaVersion:PROVIDER_VERSION,format:plan.format,datasetPin:specification.datasetPin,
  analysisId:specification.analysisId,analysisSchemaVersion:specification.analysisSchemaVersion,columns:protectedColumns(plan.columns),
  roles:specification.roles,pairs:plan.pairs,limits:plan.limits,
  provenance:{sourceKind:dataset.source.kind,...(dataset.source.parentDatasetId?{parentPin:{
   datasetId:dataset.source.parentDatasetId,version:dataset.source.parentVersion}}:{}),
   rowSelectionMode:scope.mode,pairing:specification.pairing.mode,presentation:specification.pairing.presentation,
   observationOrder:specification.policies.observationOrder,...(plan.keys.length?{ordering:plan.keys.map(({columnId,direction})=>({columnId,direction}))}:{})},
  policies:specification.policies,errors:plan.errors,warnings:[
   ...plan.warnings,
   ...(plan.schema.id==='correlation'&&specification.policies.missingValues==='pairwise-complete'?[{
    code:'PAIRWISE_MATRIX_DIFFERENT_SCOPES',message:'Pairwise inputs can use different row sets. Each pair is delivered separately.'
   }]:[])
  ]
 };
}
async function identity(specification){
 const hash=await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify(specification)));
 return Array.from(new Uint8Array(hash),value=>value.toString(16).padStart(2,'0')).join('');
}
const publicEligibility=(pairId,values)=>({
 pairId,eligible:values.eligible,excluded:values.excluded,rejected:values.rejected,
 reasons:values.reasons,primaryReasons:values.primaryReasons,examples:values.examples
});

async function groupedMetrics(rows,membership,metrics,get,checkpoint){
 if(!membership.groupIds?.length)return [];
 const byGroup=new Map();
 for(let i=0;i<rows.length;i++){
  if((i&511)===0)await checkpoint();
  const id=membership.groupIds[i];
  if(!byGroup.has(id))byGroup.set(id,[]);
  byGroup.get(id).push(rows[i]);
 }
 if(byGroup.size*metrics.length>256)fail('PROVIDER_RESOURCE_LIMIT','Reduce aggregate metrics or group cardinality');
 const groups=[];
 for(const [groupId,indices] of byGroup)
  groups.push({groupId,metrics:await summarizeAnalysisRows(indices,metrics,get,checkpoint)});
 return groups;
}

function splitStructure(value){
 const memberships={},description={};
 for(const [key,item] of Object.entries(value)){
  if(ArrayBuffer.isView(item))memberships[key]=item;
  else description[key]=item;
 }
 if(bytes(description)>MAX_STRUCTURE_SUMMARY)fail('PROVIDER_RESOURCE_LIMIT','Grouping and sequence summaries exceed the bounded result budget');
 return {memberships,description};
}

export function createAnalysisDataProvider(registry){
 const handles=new Map();
 const usage=()=>Array.from(handles.values()).reduce((sum,item)=>sum+item.retainedBytes,0);
 function prune(){
  const time=performance.now();
  for(const [key,item] of handles)if(time>=item.expires)handles.delete(key);
 }
 function getHandle(key){
  const item=handles.get(handleKey(key));
  if(!item)fail('STALE_PROVIDER_HANDLE','The prepared result expired or was released. Prepare it again.');
  registry.get(item.summary.datasetPin.datasetId,item.summary.datasetPin.version);
  item.guard?.();
  return item;
 }
 function admit(plan){
  if(handles.size>=MAX_HANDLES||usage()+plan.estimatedIndexBytes>MAX_RETAINED_BYTES)
   fail('PROVIDER_RESOURCE_LIMIT','Release an existing preparation before creating this result');
 }
 async function prepare(plan,description,signal,onProgress,guard){
  if(plan.errors.length)return {...description,status:'invalid',exactness:'unevaluated'};
  admit(plan);
  const checkpoint=executionCheckpoint(signal);
  await checkpoint(true);
  const get=projectionReader(plan),scope=await scopeRows(plan,checkpoint);
  let rows=scope,subgroupScopeRows;
  let orderDiagnostics=null;
  if(plan.keys.length){
   const tiePolicy=plan.specification.options.timeTies??'warn';
   const roles=plan.specification.roles,primaryTimeId=roles.time?.[0]??roles.eventTime?.[0];
   const configuration={keys:plan.keys,tiePolicy,primaryTimeId,secondaryTimeId:plan.specification.options.secondaryOrderColumnId};
   const ordered=await orderAnalysisRows(scope,configuration,get,checkpoint);
   if(plan.specification.policies.observationOrder==='column-order')rows=ordered.rows;
   if(plan.specification.options.subgroupOrder==='column-order')subgroupScopeRows=ordered.rows;
   orderDiagnostics=ordered.diagnostics;
   description.warnings=[...description.warnings,...(ordered.warnings??[])];
  }else if(plan.specification.options.timeTies!=='allow'){
   const primaryTimeId=plan.specification.roles.time?.[0]??plan.specification.roles.eventTime?.[0];
   if(primaryTimeId){
    const secondaryTimeId=plan.specification.options.secondaryOrderColumnId;
    const keys=[primaryTimeId,secondaryTimeId].filter(Boolean).map(columnId=>({columnId,direction:'asc'}));
    const audited=await orderAnalysisRows(scope,{keys,primaryTimeId,secondaryTimeId,tiePolicy:plan.specification.options.timeTies??'warn'},get,checkpoint);
    orderDiagnostics=audited.diagnostics;
    description.warnings=[...description.warnings,...(audited.warnings??[])];
   }
  }
  const eligible=await buildEligibility(plan,rows,get,checkpoint,onProgress);
  const diagnostics={sourceRows:plan.dataset.rowCount,selectedRows:rows.length,excludedByScope:plan.dataset.rowCount-rows.length,
   outputs:eligible.map((values,i)=>publicEligibility(plan.outputs[i].pairId,values)),order:orderDiagnostics};
  if(eligible.some(values=>values.rejected)){
   return {...description,diagnostics,status:'rejected',exactness:'exact-diagnostics',errors:[
    {code:'OBSERVATION_POLICY_REJECTED',message:'Rows in the selected scope violate a reject policy.'}
   ]};
  }
  const outputs=new Map(),stored=new Map(),configuration={
   roles:plan.specification.roles,options:{...plan.specification.options,subgroupScopeRows},
   groupOrder:plan.options.groupOrder,categoryLevels:new Map(plan.columns.map(({column})=>[column.id,column.levels]))
  };
  const specs=plan.outputs;
  for(let i=0;i<eligible.length;i++){
   const values=eligible[i],spec=specs[i];
   if(!stored.has(values)){
    const memberships=await partitionAnalysisRows(rows,values.rows,configuration,get,checkpoint);
    const parts=splitStructure(memberships);
    const aggregates=plan.options.aggregates.length?await summarizeAnalysisRows(values.rows,plan.options.aggregates,get,checkpoint):[];
    const groupedAggregates=plan.options.groupedAggregates&&aggregates.length?
     await groupedMetrics(values.rows,memberships,plan.options.aggregates,get,checkpoint):[];
    stored.set(values,{...parts,aggregates,groupedAggregates,structureId:spec.pairId});
   }
   const parts=stored.get(values);
   outputs.set(spec.pairId,{...parts,rows:values.rows,columns:protectedColumns(spec.projection)});
  }
  const summary={...description,diagnostics,selectionIdentity:await identity(plan.specification),
   status:eligible.some(values=>values.eligible)?'complete':'empty',exactness:'exact',outputs:[]};
  const accounted=new Set();
  let retainedBytes=0;
  for(const [pairId,output] of outputs){
   for(const value of [output.rows,...Object.values(output.memberships)])if(!accounted.has(value.buffer)){
    accounted.add(value.buffer);retainedBytes+=value.buffer.byteLength;
   }
   summary.outputs.push({pairId,columns:output.columns,...(output.structureId===pairId?
    {...output.description,aggregates:output.aggregates,groupedAggregates:output.groupedAggregates}:{structureRef:output.structureId})});
  }
  const summaryBytes=bytes(summary);
  retainedBytes+=summaryBytes;
  if(summaryBytes>PAGE_BYTES||retainedBytes+usage()>MAX_RETAINED_BYTES||handles.size>=MAX_HANDLES)
   fail('PROVIDER_RESOURCE_LIMIT','Prepared result exceeds the workspace resource budget');
  if(signal?.aborted)fail('ABORTED','Analysis preparation cancelled before publication');
  registry.get(plan.dataset.id,plan.dataset.version);
  guard?.();
  const handle='adp-'+crypto.randomUUID();
  summary.handle=handle;
  handles.set(handle,{summary,retainedBytes,expires:performance.now()+MAX_AGE,outputs,get,rowId:plan.reader.rowId,...(guard?{guard}:{})});
  return structuredClone(summary);
 }
 async function page(item,args,signal){
  const pairId=args.pairId??item.outputs.keys().next().value;
  const output=item.outputs.get(pairId);
  if(!output)fail('INVALID_PROVIDER_OUTPUT','Choose a prepared output or pair');
  const {rows,columns,memberships}=output,offset=args.offset??0,limit=args.limit??40,columnOffset=args.columnOffset??0;
  const columnLimit=args.columnLimit??24;
  if(!integer(offset,0,rows.length)||!integer(limit,1,PAGE_ROWS)||!integer(columnOffset,0,columns.length)||
     !integer(columnLimit,1,96))fail('INVALID_PROVIDER_PAGE','Choose a bounded analysis page');
  const selected=columns.slice(columnOffset,columnOffset+columnLimit);
  const response={providerSchemaVersion:PROVIDER_VERSION,status:'complete',exactness:'exact-page',datasetPin:item.summary.datasetPin,
   handle:item.summary.handle,pairId,selectionIdentity:item.summary.selectionIdentity,columns:selected,columnOffset,
   columnTotal:columns.length,offset,total:rows.length,rows:[]};
  let measured=bytes(response)+64;
  const checkpoint=executionCheckpoint(signal),end=Math.min(rows.length,offset+limit,offset+Math.floor(PAGE_CELLS/Math.max(1,selected.length)));
  const membershipKeys={groupIds:'groupId',facetIds:'facetId',colourIds:'colourId',symbolIds:'symbolId',subgroupIds:'subgroupId',stageIds:'stageId',
   sequencePositions:'sequencePosition',sequenceGaps:'sequenceGap'};
  for(let i=offset;i<end;i++){
   await checkpoint();
   const index=rows[i],row={rowId:item.rowId(index),sourceRow:index+1,
    values:selected.map(({id})=>{
     const cell=item.get(index,id);
     return typeof cell.value==='string'&&cell.value.length>TEXT_CHUNK_UNITS?
      {...cell,value:null,text:{length:cell.value.length,delivery:'text-chunks'}}:cell;
    })};
   for(const [key,property] of Object.entries(membershipKeys))if(memberships[key]?.length)
    row[property]=key==='sequenceGaps'?memberships[key][i]:memberships[key][i]||null;
   measured+=bytes(row)+1;
   if(measured>PAGE_BYTES){
    if(!response.rows.length)fail('PROVIDER_PAGE_LIMIT','This row exceeds the transfer budget. Request fewer columns.');
    break;
   }
   response.rows.push(row);
  }
  const next=offset+response.rows.length;
  if(signal?.aborted)fail('ABORTED','Analysis page cancelled');
  // The owner may have withdrawn these rows while the page was being read.
  item.guard?.();
  return structuredClone({...response,nextOffset:next<rows.length?next:null});
 }
 function readText(item,args){
  const pairId=args.pairId??item.outputs.keys().next().value,output=item.outputs.get(pairId);
  if(!output||!integer(args.rowOffset,0,output.rows.length-1)||!output.columns.some(column=>column.id===args.columnId))
   fail('INVALID_PROVIDER_PAGE','Choose a visible row and selected variable in this prepared output');
  const row=output.rows[args.rowOffset],{state,value}=item.get(row,args.columnId);
  if(state!=='valid'||typeof value!=='string')fail('INVALID_PROVIDER_PAGE','The chosen cell has no exact text value');
  const offset=args.offset??0,limit=args.limit??TEXT_CHUNK_UNITS;
  if(!integer(offset,0,value.length)||!integer(limit,1,TEXT_CHUNK_UNITS))
   fail('INVALID_PROVIDER_PAGE','Choose a bounded text range');
  const next=Math.min(value.length,offset+limit);
  return {providerSchemaVersion:PROVIDER_VERSION,status:'complete',exactness:'exact-text-chunk',pairId,
   rowId:item.rowId(row),columnId:args.columnId,offset,total:value.length,nextOffset:next<value.length?next:null,value:value.slice(offset,next)};
 }
 return Object.freeze({
  invalidate(datasetId){
   for(const [key,item] of handles)if(item.summary.datasetPin.datasetId===datasetId)handles.delete(key);
  },
  /**
   * `guard` is for code in this worker that lends rows for a limited time. It throws once they are withdrawn, and is asked before a result is
   * published and at every later use of its handle. A message to the worker cannot set it, and a preparation without one works as before.
   */
  async dispatch(args,signal,onProgress,guard){
   if(signal?.aborted)fail('ABORTED','Analysis request cancelled');
   if(typeof args?.action!=='string'||!Object.hasOwn(ACTIONS,args.action))fail('INVALID_PROVIDER_REQUEST','Choose a supported analysis action');
   fields(args,ACTIONS[args.action]);prune();
   switch(args.action){
    case 'resources':return {handles:handles.size,retainedBytes:usage(),maxHandles:MAX_HANDLES,maxRetainedBytes:MAX_RETAINED_BYTES};
    case 'release':return {status:'released',released:handles.delete(handleKey(args.handle))};
    case 'describe':return structuredClone(getHandle(args.handle).summary);
    case 'page':return page(getHandle(args.handle),args,signal);
    case 'text':return readText(getHandle(args.handle),args);
    default:{
     const plan=compileAnalysisPlan(registry,args.request),description=publicDescription(plan);
     if(args.action==='plan')return {...description,status:plan.errors.length?'invalid':'planned',exactness:'unevaluated',
      estimatedIndexBytes:plan.estimatedIndexBytes,maximumSelectedRows:plan.scope.upper};
     return prepare(plan,description,signal,onProgress,guard);
    }
   }
  }
 });
}
