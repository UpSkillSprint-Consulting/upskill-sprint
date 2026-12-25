import {createObservationValidator} from './validation-values.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {fail} from './variable-selection-contract.mjs';
import {validateRoleValue,validateCountPair} from './analysis-data-structures.mjs';

const temporal=new Set(['date','time','datetime','duration']);
const numeric=new Set(['number','integer']);
const reasonNames=[
 'INVALID_SAMPLE_SIZE','DEFECTIVES_EXCEED_SAMPLE_SIZE','INVALID_EXPOSURE','INVALID_FREQUENCY','INVALID_WEIGHT',
 'INVALID_ORDER','MISSING_SUBGROUP','MISSING_GROUP','ROLE_CONSTRAINT','CENSORED','INVALID','UNRESOLVED','MISSING'
];
const reasonBit=Object.fromEntries(reasonNames.map((code,index)=>[code,1<<index]));
const invalidRoles={sampleSize:'INVALID_SAMPLE_SIZE',exposure:'INVALID_EXPOSURE',opportunity:'INVALID_EXPOSURE',
 frequency:'INVALID_FREQUENCY',weight:'INVALID_WEIGHT',order:'INVALID_ORDER',time:'INVALID_ORDER',eventTime:'INVALID_ORDER'};
const MAX_EXAMPLES=6;
const valid=(value)=>({state:'valid',value});

export function executionCheckpoint(signal){
 let last=performance.now();
 return async(force=false)=>{
  if(signal?.aborted)fail('ABORTED','Analysis preparation cancelled');
  if(force||performance.now()-last>=8){
   await yieldToEventLoop();
   last=performance.now();
   if(signal?.aborted)fail('ABORTED','Analysis preparation cancelled');
  }
 };
}

export function projectionReader(plan){
 const {columns,reader,dataset}=plan;
 const compiled=new Map(columns.map(({column,index})=>{
  const validate=createObservationValidator(column,column.validationPolicy??dataset.validationPolicy,reader.storedType(index));
  const number=numeric.has(column.type),discrete=column.levels?.length||
   column.roles.some(role=>['nominal','ordinal','identifier'].includes(role));
  return [column.id,(row)=>{
   const source=reader.value(row,index),result=validate(source);
   if(result.state!=='valid')return {state:result.state,value:null,reason:result.reason,
    ...(result.censoring?{censoring:result.censoring}:{})};
   if(number&&!discrete&&typeof source!=='number')return {state:'unresolved',value:null,reason:'STORED_NUMERIC_REQUIRED'};
   return valid(temporal.has(column.type)||column.type==='boolean'?result.interpreted:source);
  }];
 }));
 return (row,columnId)=>compiled.get(columnId)(row);
}

export async function scopeRows(plan,checkpoint){
 const {scope,dataset,reader}=plan;
 const rows=new Uint32Array(scope.upper);
 const start=scope.mode==='range'?scope.offset:0;
 const end=scope.mode==='range'?scope.offset+scope.upper:dataset.rowCount;
 let count=0;
 for(let row=start;row<end;row++){
  if((row&511)===0)await checkpoint();
  if(reader.hidden(row)||scope.mode==='ids'&&!scope.values.has(row)||scope.mode==='mask'&&!scope.mask[row]||
     scope.mode==='filter'&&!scope.filter.matches(row))continue;
  rows[count++]=row;
 }
 return rows.subarray(0,count);
}

function assignmentCheck(item,spec,options){
 const id=item.rule.id,checks=id==='weight'&&spec.options.weightType==='frequency'?
  [...item.checks,'nonnegative-integer']:item.checks;
 return observation=>{
  if(observation.state==='valid'){
   if(!checks.every(check=>validateRoleValue(check,observation.value)))
    return [reasonBit[invalidRoles[id]??'ROLE_CONSTRAINT'],spec.policies.invalidValues==='reject'];
   return [0,false];
  }
  if(observation.state==='missing'){
   const grouped=id==='group'||id==='factor';
   if(spec.policies.missingValues==='reject')
    return [reasonBit[grouped?'MISSING_GROUP':id==='subgroup'?'MISSING_SUBGROUP':'MISSING'],true];
   if(grouped)return options.missingGroup==='preserve'?[0,false]:[reasonBit.MISSING_GROUP,options.missingGroup==='reject'];
   if(id==='subgroup')return [reasonBit.MISSING_SUBGROUP,spec.options.missingSubgroup==='reject'];
   if(spec.policies.missingValues==='preserve'&&!invalidRoles[id]&&!['frequency','weight','sampleSize','exposure','opportunity'].includes(id))
    return [0,false];
   return [reasonBit.MISSING,false];
  }
  if(observation.state==='censored'){
   if(options.censoring==='preserve'&&id==='measurement')return [0,false];
   return [reasonBit.CENSORED,spec.policies.censoredValues==='reject'];
  }
  const reason=invalidRoles[id]??observation.state.toUpperCase();
  return [reasonBit[reason]??reasonBit.INVALID,spec.policies.invalidValues==='reject'];
 };
}

function summarizer(rows){
 return {rows:new Uint32Array(rows),count:0,primary:new Uint32Array(reasonNames.length),
  all:new Uint32Array(reasonNames.length),examples:[],rejected:0};
}
function countReasons(bucket,row,bits,reject){
 if(!bits){bucket.rows[bucket.count++]=row;return;}
 if(reject)bucket.rejected++;
 const primary=31-Math.clz32(bits&-bits),codes=[];
 bucket.primary[primary]++;
 for(let set=bits;set;set&=set-1){
  const index=31-Math.clz32(set&-set);
  bucket.all[index]++;
  if(bucket.examples.length<MAX_EXAMPLES)codes.push(reasonNames[index]);
 }
 if(codes.length)bucket.examples.push({sourceRow:row+1,primary:reasonNames[primary],reasons:codes});
}
const compactCounts=values=>Object.fromEntries(reasonNames.flatMap((name,i)=>values[i]?[[name,values[i]]]:[]));

export async function buildEligibility(plan,rows,get,checkpoint,onProgress){
 const {assignments,outputs,specification:spec,options}=plan;
 const columns=plan.columns.map(item=>item.column.id),columnsById=new Map(columns.map((id,i)=>[id,i]));
 const positions=new Map(assignments.map((item,i)=>[item,i]));
 const checks=assignments.map(item=>({index:columnsById.get(item.column.id),evaluate:assignmentCheck(item,spec,options)}));
 const unique=new Map(),byOutput=[];
 for(const output of outputs){
  const indices=output.evaluation.map(item=>positions.get(item)),key=indices.join(',');
  if(!unique.has(key))unique.set(key,{indices,bucket:summarizer(rows.length)});
  byOutput.push(unique.get(key).bucket);
 }
 const values=new Array(columns.length),masks=new Uint16Array(checks.length),rejects=new Uint8Array(checks.length);
 const defective=columnsById.get(spec.roles.defectiveCount?.[0]),sampleSize=columnsById.get(spec.roles.sampleSize?.[0]);
 let lastProgress=-Infinity;
 for(let position=0;position<rows.length;position++){
  const row=rows[position];
  for(let col=0;col<columns.length;col++)values[col]=get(row,columns[col]);
  for(let i=0;i<checks.length;i++){
   const [bits,reject]=checks[i].evaluate(values[checks[i].index]);
   masks[i]=bits;rejects[i]=Number(reject);
  }
  const compare=defective!==undefined&&sampleSize!==undefined&&values[defective].state==='valid'&&values[sampleSize].state==='valid';
  const cross=compare&&validateRoleValue('nonnegative-integer',values[defective].value)&&
   validateRoleValue('positive-integer',values[sampleSize].value)&&
   !validateCountPair(values[defective].value,values[sampleSize].value)?reasonBit.DEFECTIVES_EXCEED_SAMPLE_SIZE:0;
  for(const {indices,bucket} of unique.values()){
   let bits=cross,reject=Boolean(cross&&spec.policies.invalidValues==='reject');
   for(const index of indices){bits|=masks[index];reject||=Boolean(rejects[index]);}
   countReasons(bucket,row,bits,reject);
  }
  if((position&255)===0||position+1===rows.length){
   const now=performance.now();
   if(now-lastProgress>=200||position+1===rows.length){
    onProgress?.(position+1,rows.length);lastProgress=now;
   }
   await checkpoint();
  }
 }
 const summaries=new Map();
 for(const {bucket} of unique.values())summaries.set(bucket,{
  rows:bucket.rows.subarray(0,bucket.count),
  eligible:bucket.count,excluded:rows.length-bucket.count,rejected:bucket.rejected,
  reasons:compactCounts(bucket.all),primaryReasons:compactCounts(bucket.primary),examples:bucket.examples
 });
 return byOutput.map(bucket=>summaries.get(bucket));
}
