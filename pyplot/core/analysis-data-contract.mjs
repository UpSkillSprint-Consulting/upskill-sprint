import {DEFAULT_LIMITS,datasetReader} from './dataset.mjs';
import {compileObservationFilter} from './explorer-data.mjs';
import {checkFields} from './validation-policy.mjs';
import {fail,identifier,integer} from './variable-selection-contract.mjs';
import {prepareSelectionStructure} from './variable-selection-service.mjs';
import {analysisOutputKind} from './analysis-data-structures.mjs';

export const PROVIDER_VERSION=1;
export const PAGE_ROWS=80;
export const PAGE_CELLS=2048;
export const PAGE_BYTES=256*1024;
export const MAX_RETAINED_BYTES=24*1024*1024;
export const MAX_HANDLES=3;
const MAX_WORK=40_000_000,MAX_IDS=10_000;
const kinds=['auto','univariate','paired-vectors','matrix','grouped','ordered','subgrouped','count-exposure'];
const metrics=['count','valid-count','sum','mean','min','max','frequency-total','weight-total','weighted-mean','weighted-sum'];
const rowFields={all:['mode'],range:['mode','offset','count'],ids:['mode','ids'],mask:['mode','mask'],filter:['mode','filter']};
export const fields=(value,keys)=>checkFields(value,keys,'INVALID_PROVIDER_REQUEST');
function choice(value,values){
 if(!values.includes(value))fail('INVALID_PROVIDER_REQUEST','Choose a supported analysis preparation setting');
 return value;
}

function compileScope(input,dataset,reader){
 const mode=input?.mode;
 if(!Object.hasOwn(rowFields,mode))fail('INVALID_ROW_SELECTION','Choose a supported row-selection mode');
 fields(input,rowFields[mode]);
 const total=dataset.rowCount;
 if(mode==='all')return {mode,upper:total};
 if(mode==='range'){
  const {offset,count}=input;
  if(!integer(offset,0,total)||!integer(count,0,total-offset))
   fail('INVALID_ROW_SELECTION','Choose a source row range inside the pinned dataset');
  return {mode,offset,upper:count};
 }
 if(mode==='ids'){
  const ids=input.ids;
  if(!Array.isArray(ids)||ids.length>MAX_IDS||Object.keys(ids).length!==ids.length)
   fail('INVALID_ROW_SELECTION','Choose up to '+MAX_IDS+' explicit row identifiers');
  const values=new Set();
  for(const id of ids){
   identifier(id);
   const index=Number(id.slice(id.lastIndexOf(':')+1));
   if(!integer(index,0,total-1)||reader.rowId(index)!==id||values.has(index))
    fail('INVALID_ROW_SELECTION','Every row identifier must be unique and belong to this exact pin');
   values.add(index);
  }
  return {mode,values,upper:values.size};
 }
 if(mode==='mask'){
  if(!(input.mask instanceof Uint8Array)||!(input.mask.buffer instanceof ArrayBuffer)||input.mask.length!==total)
   fail('INVALID_ROW_SELECTION','Supply one byte per source row with a value of zero or one');
  const mask=Uint8Array.from(input.mask);
  if(mask.some(value=>value!==0&&value!==1))
   fail('INVALID_ROW_SELECTION','Supply one byte per source row with a value of zero or one');
  return {mode,mask,upper:mask.reduce((n,value)=>n+value,0)};
 }
 return {mode,filter:compileObservationFilter(input.filter,dataset,reader),upper:total};
}

export function compileAnalysisPlan(registry,input){
 fields(input,['providerSchemaVersion','selection','rowSelection','output','options']);
 if(input.providerSchemaVersion!==PROVIDER_VERSION)fail('UNSUPPORTED_PROVIDER_VERSION','This analysis provider request version is unsupported');
 const plan=prepareSelectionStructure(registry,input.selection),{dataset,schema,specification,assignments}=plan;
 const reader=datasetReader(dataset),scope=compileScope(input.rowSelection??{mode:'all'},dataset,reader);
 const output=input.output??{kind:'auto',delivery:'bounded'};
 fields(output,['kind','delivery']);
 choice(output.delivery??'bounded',['bounded']);
 const requested=choice(output.kind??'auto',kinds);
 const format=analysisOutputKind(schema,requested);
 const options=input.options??{};
 fields(options,['missingGroup','groupOrder','censoring','aggregates','groupedAggregates']);
 const missingGroup=choice(options.missingGroup??'exclude',['preserve','exclude','reject']);
 const groupOrder=choice(options.groupOrder??'first',['first','key','declared']);
 const censoring=choice(options.censoring??'exclude',['exclude','preserve']);
 if(censoring==='preserve'&&(schema.id!=='histogram'||specification.policies.censoredValues==='reject'))
  fail('INVALID_PROVIDER_POLICY','This selection cannot preserve censored observations');
 const groupedAggregates=options.groupedAggregates??false;
 if(typeof groupedAggregates!=='boolean')fail('INVALID_PROVIDER_REQUEST','Choose whether to aggregate by group');
 const columns=[...new Map(assignments.map(item=>[item.column.id,item])).values()];
 const selected=new Map(columns.map(item=>[item.column.id,item.column]));
 const roles=specification.roles;
 const numeric=id=>{
  const column=selected.get(id);
  return column&&['number','integer'].includes(column.type)&&!column.levels?.length&&
   !column.roles.some(role=>['nominal','ordinal','identifier'].includes(role));
 };
 const declarations=options.aggregates??[];
 if(!Array.isArray(declarations)||declarations.length>12||Object.keys(declarations).length!==declarations.length)
  fail('INVALID_PROVIDER_REQUEST','Choose up to twelve aggregate metrics');
 const aggregates=declarations.map(metric=>{
  fields(metric,['operation','columnId','weightColumnId']);
  const operation=choice(metric.operation,metrics);
  const columnId=metric.columnId??(operation==='frequency-total'?(roles.frequency??[])[0]:
   operation==='weight-total'?(roles.weight??[])[0]:undefined);
  if(operation==='count'){
   if(columnId!==undefined||metric.weightColumnId!==undefined)fail('INVALID_PROVIDER_REQUEST','Row count uses no columns');
   return {operation};
  }
  if(!selected.has(columnId)||operation!=='valid-count'&&!numeric(columnId))
   fail('INVALID_AGGREGATE','Choose an appropriate selected variable for aggregation');
  if(operation==='frequency-total'&&!roles.frequency?.includes(columnId)||operation==='weight-total'&&!roles.weight?.includes(columnId))
   fail('INVALID_AGGREGATE','Choose the selected frequency or weight role');
  if(operation==='weighted-mean'||operation==='weighted-sum'){
   const weightColumnId=metric.weightColumnId??roles.weight?.[0]??roles.frequency?.[0];
   if(!roles.frequency?.includes(weightColumnId)&&
      !(roles.weight?.includes(weightColumnId)&&['analytical','frequency','reliability'].includes(specification.options.weightType)))
    fail('INVALID_AGGREGATE','Choose a supported weight interpretation and selected weight');
   return {operation,columnId,weightColumnId};
  }
  if(metric.weightColumnId!==undefined)fail('INVALID_AGGREGATE','Only weighted operations accept a weight column');
  return {operation,columnId};
 });
 const pairs=plan.pairingSummary.pairs.map((pair,i)=>({...pair,pairId:'p'+(i+1)}));
 const orderIds=[...new Set([specification.options.orderColumnId??roles.order?.[0]??roles.time?.[0]??roles.eventTime?.[0],
  specification.options.secondaryOrderColumnId,...(roles.order??[])].filter(Boolean))];
 const sorted=specification.policies.observationOrder==='column-order'||specification.options.subgroupOrder==='column-order';
 const keys=sorted?orderIds.map(columnId=>({columnId,direction:specification.options.orderDirection??'asc',
  levels:selected.get(columnId)?.levels})):[];

 const optionalPresentation=new Set(['label','tooltip','colour','symbol']);
 const required=assignments.filter(a=>!optionalPresentation.has(a.rule.id));
 const companion=assignments.filter(a=>a.rule.companion&&!optionalPresentation.has(a.rule.id));
 const commonMatrix=schema.id==='correlation'&&format==='matrix'&&specification.policies.missingValues!=='pairwise-complete';
 const outputPairs=pairs.length?(commonMatrix?[{pairId:'matrix'},...pairs]:pairs):[{pairId:'main'}];
 const outputs=outputPairs.map(pair=>{
  const evaluation=specification.policies.missingValues==='pairwise-complete'&&pair.x?
   required.filter(item=>item.column.id===pair.x||item.column.id===pair.y||companion.includes(item)):required;
  const axisIds=new Set([pair.x,pair.y]);
  const otherIds=new Set(assignments.filter(item=>!['x','y','measurement'].includes(item.rule.id)).map(item=>item.column.id));
  const projection=pair.x?columns.filter(item=>axisIds.has(item.column.id)||otherIds.has(item.column.id)):columns;
  return {...pair,evaluation,projection};
 });
 const eligibilitySets=[...new Map(outputs.map(output=>[output.evaluation.map(item=>assignments.indexOf(item)).join(','),output.evaluation])).values()];
 const workload=scope.upper*(assignments.length+eligibilitySets.reduce((n,items)=>n+items.length+1,0));
 // Group/stage/facet and subgroup memberships can retain four extra indices.
 const indexBytes=4*scope.upper*(2+eligibilitySets.length*9);
 if(workload>MAX_WORK||indexBytes>MAX_RETAINED_BYTES||groupedAggregates&&outputs.length>1)
  fail('PROVIDER_RESOURCE_LIMIT','The exact selection exceeds the provider budget. Narrow the row scope, pairing, or grouping.');
 return {...plan,scope,reader,columns,pairs,outputs,format,keys,options:{missingGroup,groupOrder,censoring,groupedAggregates,aggregates},
  limits:{pageRows:PAGE_ROWS,pageBytes:PAGE_BYTES,maxSourceRows:DEFAULT_LIMITS.rows},estimatedIndexBytes:indexBytes};
}
