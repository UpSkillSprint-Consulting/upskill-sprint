import {datasetReader} from './dataset.mjs';
import {storeFromComputedRows} from './column-store.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {canonicalSpecification,compatible,fail,fields,requireRule,signature,validator} from './transform-contract.mjs';
import {fieldColumn,transformations as rowOperations} from './transform-rows.mjs';
import {transformations as relationalOperations} from './transform-relational.mjs';
import {operationMetadata} from './transform-descriptors.mjs';

const definitions=[
 ['filter','Filter rows','Rows','Keep rows that match a typed Boolean condition.'],
 ['removeMissing','Remove missing rows','Rows','Remove rows by selected missing or eligible observations.'],
 ['uniqueRows','Remove duplicate rows','Rows','Keep the first or last complete exact key occurrence.'],
 ['sort','Sort rows','Rows','Change derived observation order using stable keys.'],
 ['rank','Rank or number rows','Rows','Add ranks with explicit tie handling or assign row numbers.'],
 ['columns','Manage columns','Schema','Keep, remove, reorder, rename or duplicate columns.'],
 ['calculate','Calculate column','Schema','Add a column from a structured, allowlisted expression.'],
 ['convert','Convert type','Schema','Append a typed conversion using explicit failure behavior.'],
 ['recode','Recode values','Categories','Map typed categories, ranges or conditional rules.'],
 ['bin','Bin measurements','Categories','Create interval labels from explicit or computed boundaries.'],
 ['encode','Encode categories','Categories','Assign declared ordinal positions or Boolean indicator columns.'],
 ['math','Transform measurements','Measurements','Scale measurements or apply an explicit mathematical function.'],
 ['ordered','Ordered calculations','Measurements','Compare or summarize observations within explicit order and group boundaries.'],
 ['impute','Fill missing values','Measurements','Fill explicitly missing values and optionally add an indicator.'],
 ['stack','Stack columns','Combine and reshape','Stack selected measurements with a label and source lineage.'],
 ['unpivot','Unpivot columns','Combine and reshape','Convert multiple wide columns to labeled observations.'],
 ['pivot','Pivot rows','Combine and reshape','Spread key values into columns with explicit duplicate handling.'],
 ['unstack','Unstack columns','Combine and reshape','Spread labeled observations back into separate columns.'],
 ['join','Join datasets','Combine and reshape','Join two exact source versions using typed keys.'],
 ['append','Append datasets','Combine and reshape','Combine rows with explicit compatibility or column mapping.'],
 ['combine','Combine columns','Combine and reshape','Combine by row position with explicit row-alignment acknowledgement.'],
 ['aggregate','Summarize groups','Combine and reshape','Create exact grouped summaries and member provenance.']
];
const descriptors=Object.freeze(definitions.map(([id,name,category,help])=>{
 const parentCount=['join','append','combine'].includes(id)?2:1;
 return Object.freeze({id,name,category,help,parentCount,preview:true,...operationMetadata(id,parentCount)});
}));
const handlers=new Map(Object.entries({...rowOperations,...relationalOperations}));
const registryDescriptors=new Map(descriptors.map(item=>[item.id,item]));
const commandKey=value=>{requireRule(typeof value==='string'&&/^[A-Za-z0-9_-]{16,128}$/.test(value),'Use a stable transformation request key');return value;};
const abort=signal=>{if(signal?.aborted)fail('Transformation cancelled','ABORTED');};
const LIMIT_TEMP_BYTES=160*1024*1024,MAX_PREVIEWS=6,MAX_LEDGER=256,ABSENT=0xffffffff;

function createContext(registry,spec,signal,progress){
 const descriptor=registryDescriptors.get(spec.operation);
 requireRule(descriptor&&handlers.has(spec.operation),'Choose an available transformation');
 requireRule(spec.sourcePins.length===descriptor.parentCount,'Wrong number of pinned inputs');
 const inputs=spec.sourcePins.map((pin,slot)=>{
  const dataset=registry.get(pin.datasetId,pin.version),reader=datasetReader(dataset);
  const fields=dataset.columns.map((column,index)=>{
   const policy=column.validationPolicy??dataset.validationPolicy,check=validator(column,policy,reader.storedType(index));
   const read=row=>reader.value(row,index);
   return {type:column.type,index,column,policy,storedType:reader.storedType(index),
    inheritPolicy:spec.sourcePins.length>1&&!!policy,read,validate:check,state:row=>check(read(row)).state,
    origin:{sourceSlot:slot,columnId:column.id}};
  });
  return {dataset,reader,fields,byId:new Map(fields.map(f=>[f.column.id,f]))};
 });
 const field=(id,slot=0)=>{
  const f=inputs[slot]?.byId.get(id);requireRule(f,'Choose a variable by its ID in the pinned dataset');return f;
 };
 let done=0,lastYield=-Infinity,lastMessage=-Infinity,maxTemporary=0;
 const total=Math.max(1,128*inputs.reduce((n,x)=>n+x.dataset.rowCount,0)+registry.datasetLimits.rows+1);
 const warnings=new Set();
 return {
  inputs,field,columns:(slot=0)=>inputs[slot].fields.map(f=>fieldColumn(f)),descriptor,
  warn:code=>warnings.add(code),warnings,
  budget:(rows,columns,extras)=>registry.assertDerivedBudget(rows,columns,extras),
  temporary(bytes){maxTemporary=Math.max(maxTemporary,bytes);if(maxTemporary>LIMIT_TEMP_BYTES)
   fail('Transformation exceeds its temporary workspace budget','DATASET_LIMIT');},
  get maxTemporary(){return maxTemporary;},
  async check(units=0,force=false){
   abort(signal);
   const now=performance.now();
   if(units){done=Math.min(total-1,done+units);if(now-lastMessage>=250){progress?.(done,total);lastMessage=now;}}
   if(force||now-lastYield>=8){await yieldToEventLoop();lastYield=performance.now();abort(signal);}
  },
  complete(){abort(signal);progress?.(total,total);}
 };
}
function outputValue(ctx,spec,plan,row,col,stats){
 try{
  const value=plan.value(row,col);
  const column=plan.columns[col];
  if(column.preserve||column.origins.length&&!column.strict&&column.origins.length===1&&column.read===ctx.inputs[column.origins[0].sourceSlot].byId.get(column.origins[0].columnId)?.read)
   return value;
  if(value===null||compatible(column.column.type,value))return value;
  fail('An output does not match the declared type','TRANSFORMATION_DOMAIN');
 }catch(error){
  if(error.code!=='TRANSFORMATION_DOMAIN'||spec.executionPolicy.invalidValuePolicy!=='null')throw error;
  stats.invalid++;
  ctx.warn('INVALID_OUTPUT_REPLACED_WITH_MISSING');
  return null;
 }
}
function safeCell(value,limit=200){
 if(typeof value!=='string'||value.length<=limit)return value;
 if(limit===0)return '';
 let end=limit-1;
 if(end&&/[\ud800-\udbff]/.test(value[end-1]))end--;
 return value.slice(0,end)+'…';
}
function measure(ctx,spec,plan,shape){
 const stats={strings:0,missing:0,invalid:0,generatedValues:0};
 const read=row=>{
  plan.prepareRow?.(row);
  const cells=plan.columns.map((col,index)=>{
   const value=outputValue(ctx,spec,plan,row,index,stats);
   if(typeof value==='string')stats.strings+=value.length;
   if(value===null)stats.missing++;
   if(!col.origins.length||col.strict)stats.generatedValues++;
   return value;
  });
  if(stats.strings>shape.stringLimit)fail('Transformation exceeds its output text budget','DATASET_LIMIT');
  return cells;
 };
 return {stats,read};
}
function dimensions(registry,ctx,plan){
 const rows=plan.rows,width=plan.columns.length,usage=registry.usage,limits=registry.datasetLimits;
 const vectorUnits=plan.lineageUnits??rows*ctx.inputs.length;
 const lineageUnits=vectorUnits+width*16;
 ctx.budget(rows,width,{lineageUnits});
 ctx.temporary((plan.shareColumns?width*8:rows*width*13)+vectorUnits*8+(plan.retainedBytes??0));
 return {rows,columns:width,cells:rows*width,lineageUnits,temporaryBytes:ctx.maxTemporary,
  stringLimit:Math.min(limits.stringUnits,registry.limits.stringUnits-usage.stringUnits)};
}
function report(ctx,spec,plan,shape,stats){
 const referenced=new Set(plan.columns.flatMap(column=>column.origins.map(origin=>origin.sourceSlot+'|'+origin.columnId)));
 return {operation:spec.operation,sourcePins:spec.sourcePins,inputs:ctx.inputs.map(({dataset})=>({rows:dataset.rowCount,columns:dataset.columnCount})),
  output:{rows:shape.rows,columns:shape.columns},schema:plan.columns.slice(0,48).map(({column})=>({name:safeCell(column.name),type:column.type,unit:column.unit&&safeCell(column.unit)})),
  omittedColumns:Math.max(0,shape.columns-48),statistics:{...stats,
   addedColumns:plan.columns.filter(column=>column.strict).length,
   removedColumns:ctx.inputs.reduce((count,input)=>count+input.fields.length,0)-referenced.size,
   excludedRows:plan.excludedRows??(ctx.descriptor.category==='Rows'?Math.max(0,ctx.inputs[0].dataset.rowCount-shape.rows):0)},
  warnings:[...ctx.warnings].sort(),resource:{...shape,textUnits:stats.strings},details:plan.details??null};
}

async function vectorsFor(ctx,plan){
 const result=[];
 for(let slot=0;slot<ctx.inputs.length;slot++){
  if(plan.members){
   const offsets=new Uint32Array(plan.rows+1),indices=new Uint32Array(plan.memberCount);
   let next=0;
   for(let row=0;row<plan.rows;row++){
    const members=plan.members(row,slot);
    for(let i=0;i<members.length;i++){indices[next++]=members[i];if(next%4096===0)await ctx.check(0);}
    offsets[row+1]=next;
    if((row+1)%2048===0)await ctx.check(0);
   }
   requireRule(next===indices.length,'Invalid grouped membership count','INVALID_LINEAGE');
   result.push({indices,offsets});
  }else{
   const indices=new Uint32Array(plan.rows),sourceColumns=plan.sourceColumn?new Uint32Array(plan.rows):null;
   for(let row=0;row<plan.rows;row++){
    indices[row]=plan.source(row,slot)??ABSENT;
    if(sourceColumns)sourceColumns[row]=plan.sourceColumn(row,slot)??ABSENT;
    if((row+1)%2048===0)await ctx.check(0);
   }
   result.push({indices,...(sourceColumns?{sourceColumns}:{})});
  }
 }
 return result;
}

export function createTransformationService(registry){
 const previews=new Map(),committed=new Map();
 async function prepare(input,signal,progress){
  abort(signal);
  const started=performance.now(),spec=canonicalSpecification(input),ctx=createContext(registry,spec,signal,progress);
  const validationMs=performance.now()-started;
  await ctx.check(0,true);
  const plan=await handlers.get(spec.operation)(ctx,spec.parameters);
  const shape=dimensions(registry,ctx,plan);
  return {spec,ctx,plan,shape,validationMs};
 }
 async function inspect(input,action,signal,progress){
  const {spec,ctx,plan,shape,validationMs}=await prepare(input,signal,progress);
  if(action!=='preview'){ctx.complete();return {status:'valid',operation:spec.operation,resource:shape,validationMs,details:plan.details??null};}
  const {stats,read}=measure(ctx,spec,plan,shape);
  const resultRows=[],sourceRows=[],cap=Math.min(shape.rows,12);
  let sampleText=32000;
  const boundedCell=value=>{
   const result=safeCell(value,Math.min(200,sampleText));
   if(typeof result==='string')sampleText-=result.length;
   return result;
  };
  let chunk=0;
  for(let row=0;row<shape.rows;row++){
   const cells=read(row);
   if(row<cap){
    resultRows.push(cells.slice(0,Math.min(shape.columns,24)).map(boundedCell));
   }
   if(++chunk*Math.max(1,shape.columns)>=8192){await ctx.check(chunk);chunk=0;}
  }
  const primary=ctx.inputs[0];
  for(let row=0;row<Math.min(12,primary.dataset.rowCount);row++)sourceRows.push(primary.fields.slice(0,24).map(f=>boundedCell(f.read(row))));
  ctx.complete();
  const token=crypto.randomUUID(),summary=report(ctx,spec,plan,shape,stats);
  if(previews.size===MAX_PREVIEWS)previews.delete(previews.keys().next().value);
  previews.set(token,{spec,signature:signature(spec),summary});
  return {status:'preview',token,...summary,resultRows,sourceRows,
   sourceSchema:ctx.inputs[0].fields.slice(0,24).map(field=>safeCell(field.column.name)),sampleTextLimited:sampleText===0};
 }
 async function execute(args,signal,progress){
  const requestKey=commandKey(args.requestKey),match=committed.get(requestKey);
  if(match){
   requireRule(args.token===match.token,'Request key was used for another transformation','TRANSFORMATION_CONFLICT');
   registry.get(match.result.outputPin.datasetId,1);
   return {...structuredClone(match.result),replayed:true};
  }
  const preview=previews.get(args.token);
  requireRule(preview,'Preview the exact transformation before committing','STALE_PREVIEW');
  requireRule(args.confirmed===true,'Confirm the preview before creating the derived dataset','CONFIRMATION_REQUIRED');
  if(preview.summary.warnings.includes('MANY_TO_MANY'))
   requireRule(args.acceptExpansion===true,'Confirm the displayed many-to-many expansion','CONFIRMATION_REQUIRED');
  requireRule(committed.size<MAX_LEDGER,'Transformation retry ledger is full','WORKSPACE_LIMIT');
  const started=performance.now(),epoch=registry.epoch,{spec,ctx,plan,shape}=await prepare(preview.spec,signal,progress);
  requireRule(preview.signature===signature(spec)&&preview.summary.output.rows===shape.rows&&
   preview.summary.output.columns===shape.columns,'The confirmed preview is stale','STALE_PREVIEW');
  const {stats,read}=measure(ctx,spec,plan,shape);
  const vectors=await vectorsFor(ctx,plan);
  let last=0;
  let columnar;
  if(plan.shareColumns){
   const chunk=Math.max(1,Math.floor(8192/shape.columns));
   for(let row=0;row<shape.rows;row++){
    read(row);if((row+1)%chunk===0)await ctx.check(chunk);
   }
   columnar=ctx.inputs[0].reader.project(plan.shareColumns);
  }else columnar=await storeFromComputedRows(shape.rows,shape.columns,read,{maxStringUnits:shape.stringLimit,
   checkpoint:async row=>{const delta=row-last;last=row;await ctx.check(delta);}});
  ctx.complete();
  const summary=report(ctx,spec,plan,shape,stats);
  requireRule(stats.strings===preview.summary.statistics.strings&&stats.missing===preview.summary.statistics.missing&&
   stats.invalid===preview.summary.statistics.invalid&&signature(summary.warnings)===signature(preview.summary.warnings),
   'Preview and execution outcomes differ','STALE_PREVIEW');
  const history={id:requestKey,recipeVersion:1,algorithmVersion:1,specification:spec,input:summary.inputs,
   outputDimensions:summary.output,statistics:summary.statistics,warnings:summary.warnings,resource:summary.resource,
   details:summary.details,conventions:{quantile:'Hyndman–Fan type 7',identity:'typed exact equality'}};
  const commitStart=performance.now();
  const d=registry.registerDerived({name:spec.output.name,columns:plan.columns.map(f=>f.column),columnar,
   storedTypes:plan.columns.map(f=>f.storedType??f.column.type),
   validationPolicy:ctx.inputs.length===1?ctx.inputs[0].dataset.validationPolicy:undefined,
   parents:spec.sourcePins,history,vectors,origins:plan.columns.map(f=>f.origins)},{signal,epoch});
  const result={status:'committed',outputPin:{datasetId:d.id,version:d.version},...summary,
   timings:{evaluationMs:commitStart-started,commitMs:performance.now()-commitStart}};
  committed.set(requestKey,{token:args.token,result});
  return structuredClone(result);
 }
 return {
  invalidate(datasetId){for(const [token,item] of previews)if(item.spec.sourcePins.some(pin=>pin.datasetId===datasetId))previews.delete(token);},
  async dispatch(args,signal,progress){
   abort(signal);
   fields(args,['action','specification','token','requestKey','confirmed','acceptExpansion','pin','row','offset','limit','columnOffset']);
   switch(args.action){
    case 'list':return {schemaVersion:1,operations:descriptors};
    case 'validate':case 'estimate':case 'preview':return inspect(args.specification,args.action,signal,progress);
    case 'execute':return execute(args,signal,progress);
    case 'status':{
     const result=committed.get(commandKey(args.requestKey))?.result;
     if(!result)return {status:'not-found'};
     try{registry.get(result.outputPin.datasetId,1);}catch(error){if(error.code==='UNKNOWN_DATASET')return {status:'deleted'};throw error;}
     return structuredClone(result);
    }
    case 'history':case 'lineage':{
     const pin=fields(args.pin,['datasetId','version']);
     requireRule(typeof pin.datasetId==='string'&&Number.isSafeInteger(pin.version)&&pin.version>=1,'Pin an exact dataset version');
     return args.action==='history'?registry.transformationHistory(pin.datasetId,pin.version):
      registry.transformationLineage(pin.datasetId,pin.version,{row:args.row,offset:args.offset,limit:args.limit,columnOffset:args.columnOffset});
    }
    default:fail('Choose a supported transformation action');
   }
  }
 };
}
