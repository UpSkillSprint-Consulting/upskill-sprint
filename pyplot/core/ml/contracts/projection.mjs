// The rows and columns sent to the ML worker. Every missing, invalid or limited value stays visible, and every left-out row is counted.
import {contract,fingerprint,header,integer,list,listBytes,nullable,hash,oneOf,record,refuse,sourceId,text} from './base.mjs';
import {readSource} from './config.mjs';
import {LIMITS} from './limits.mjs';

/** What each value means. A "below" or "above" value holds the detection limit, never a measured amount. */
export const CELL=Object.freeze({value:0,missing:1,invalid:2,below:3,above:4});
export const EXCLUSIONS=Object.freeze(['filtered','missing-target','invalid-target','missing-group','missing-time','missing-weight','invalid-weight','censored']);

const array=(Type,rows)=>(value,at)=>{
 if(!(value instanceof Type)||!(value.buffer instanceof ArrayBuffer))refuse('invalid',`${at} must be a ${Type.name}`);
 return value.length===rows?value.slice():refuse('invalid',`${at} must have one value for each row`);
};
function readColumn(rows){
 const flags=array(Uint8Array,rows);
 const shapes={
  number:record({columnId:sourceId,type:oneOf(['number']),values:array(Float64Array,rows),flags}),
  /** Codes start at 1 and point into `levels`. Code 0 means there is no category; the marker says whether it was blank or invalid. */
  category:record({columnId:sourceId,type:oneOf(['category']),codes:array(Uint32Array,rows),flags,levels:list(text(LIMITS.levelCharacters),{max:LIMITS.levels,unique:true})}),
  /** Milliseconds since 1970, UTC. */
  time:record({columnId:sourceId,type:oneOf(['time']),values:array(Float64Array,rows),flags})
 };
 return (value,at)=>{
  if(!Object.hasOwn(shapes,value?.type))refuse('invalid',`${at} has an unknown type`);
  const column=shapes[value.type](value,at),highest=column.type==='number'?CELL.above:CELL.invalid;
  for(let row=0;row<rows;row++){
   const state=column.flags[row],known=state!==CELL.missing&&state!==CELL.invalid,amount=column.type==='category'?column.codes[row]:column.values[row];
   // An unmarked blank, an infinite value or a code outside the list is an error, not something to train on.
   const fits=column.type==='category'?known===(amount>0)&&amount<=column.levels.length:known?Number.isFinite(amount):Number.isNaN(amount);
   if(state>highest||!fits)refuse('invalid',`${at} row ${row+1} does not match its marker`);
  }
  return column;
 };
}
/** Sizes are added up first, from the lengths alone, so an oversized request is refused before anything is copied. */
function checkSize(value,rows){
 const columns=Array.isArray(value.columns)?value.columns:[];
 if(columns.length*rows>LIMITS.cells)refuse('limit',`The data has more than ${LIMITS.cells} cells`);
 let arrays=0,levels=0,labels=listBytes(value.rowIds,LIMITS.identifierBytes);
 for(const column of columns){
  for(const key of ['values','codes','flags'])if(ArrayBuffer.isView(column?.[key]))arrays+=column[key].byteLength;
  if(typeof column?.columnId==='string')labels+=listBytes([column.columnId],LIMITS.identifierBytes);
  levels+=listBytes(column?.levels,LIMITS.levelBytes);
  if(levels>LIMITS.levelBytes)refuse('limit',`The category values are larger than ${LIMITS.levelBytes} bytes`);
 }
 if(labels>LIMITS.identifierBytes)refuse('limit',`The row and column labels are larger than ${LIMITS.identifierBytes} bytes`);
 if(arrays>LIMITS.arrayBytes)refuse('limit',`The columns are larger than ${LIMITS.arrayBytes} bytes`);
}
function read(value,at){
 const rows=integer(1,LIMITS.rows)(value.rowCount,`${at}.rowCount`);
 checkSize(value,rows);
 const projection=record({
  ...header('ml-projection',1),source:readSource,rowCount:integer(1,LIMITS.rows),sourceRowCount:integer(1),
  /** PyPlot's own row labels, in the order of the arrays. They tie each prediction back to a worksheet row. */
  rowIds:list(sourceId,{min:rows,max:rows}),
  filter:nullable(hash),excluded:list(record({reason:oneOf(EXCLUSIONS),count:integer(1)}),{max:EXCLUSIONS.length}),
  columns:list(readColumn(rows),{min:2,max:LIMITS.predictors+4})
 })(value,at);
 if(new Set(projection.rowIds).size!==rows)refuse('invalid','Two rows share a label');
 if(new Set(projection.columns.map(column=>column.columnId)).size!==projection.columns.length)refuse('invalid','A column is included twice');
 if(new Set(projection.excluded.map(item=>item.reason)).size!==projection.excluded.length)refuse('invalid','A reason for leaving rows out is listed twice');
 if(rows+projection.excluded.reduce((sum,item)=>sum+item.count,0)!==projection.sourceRowCount)refuse('invalid','The row counts do not add up');
 if(projection.filter===null&&projection.excluded.some(item=>item.reason==='filtered'))refuse('invalid','Filtered rows need the filter that removed them');
 return projection;
}
export const readMLProjection=contract('ml-projection',{1:read});
export const arraysOf=projection=>projection.columns.flatMap(column=>[column.type==='category'?column.codes:column.values,column.flags]);
/** Identity of the exact data. The worker recalculates it, so a lost or reordered row cannot go unnoticed. */
export function projectionFingerprint(projection){
 return fingerprint({...projection,columns:projection.columns.map(({columnId,type,levels})=>({columnId,type,...(levels?{levels}:{})}))},arraysOf(projection));
}
/** Which left-out rows the configuration allows. Rows removed by the person's own filter are always allowed, and always counted. */
function allowedExclusions({roles,policies}){
 const role=(name,...reasons)=>roles[name]!==null&&policies.missingRole==='exclude'?reasons:[];
 return new Set(['filtered',...(policies.missingTarget==='exclude'?['missing-target','invalid-target']:[]),
  ...role('group','missing-group'),...role('time','missing-time'),...role('weight','missing-weight','invalid-weight'),
  ...(policies.censored==='exclude-row'?['censored']:[])]);
}
/** Checks that the data is what the configuration asked for: the right version, columns, types and policies, and nothing extra. */
export function matchProjection(projection,config){
 const {roles,task,policies}=config,columns=new Map(projection.columns.map(column=>[column.columnId,column]));
 if(projection.source.datasetId!==config.source.datasetId||projection.source.version!==config.source.version)refuse('mismatch','The data comes from another worksheet version');
 const allowed=allowedExclusions(config);
 for(const {reason} of projection.excluded)if(!allowed.has(reason))refuse('mismatch',`The configuration does not allow rows to be left out as ${reason}`);
 const need=new Map([[roles.target,task==='regression'?['number']:['category']],...roles.predictors.map(item=>[item.columnId,[item.as==='numeric'?'number':'category']])]);
 if(roles.group!==null)need.set(roles.group,['category','number']);
 if(roles.time!==null)need.set(roles.time,['time']);
 if(roles.weight!==null)need.set(roles.weight,['number']);
 for(const [columnId,types] of need)if(!types.includes(columns.get(columnId)?.type))refuse('mismatch','A chosen column is missing or has the wrong type');
 for(const columnId of columns.keys())if(!need.has(columnId))refuse('mismatch','The data includes a column that was not chosen');
 for(const [name,columnId] of [['target',roles.target],['group',roles.group],['time',roles.time],['weight',roles.weight]])
  if(columnId!==null&&columns.get(columnId).flags.some(state=>state!==CELL.value))refuse('invalid',`Every row needs a usable ${name}`);
 if(roles.weight!==null&&(columns.get(roles.weight).values.some(value=>value<0)||!columns.get(roles.weight).values.some(value=>value>0)))refuse('invalid','Weights must be zero or more, and at least one must be above zero');
 const states=new Set(roles.predictors.flatMap(item=>[...new Set(columns.get(item.columnId).flags)]));
 if((states.has(CELL.below)||states.has(CELL.above))&&!['use-limit','use-half-limit'].includes(policies.censored))refuse('mismatch','The data has values below or above a detection limit, and the configuration does not allow them');
 if(states.has(CELL.above)&&policies.censored==='use-half-limit')refuse('mismatch','Half the limit makes sense only for values below a limit');
 if(states.has(CELL.invalid)&&policies.invalidPredictor!=='treat-as-blank')refuse('mismatch','The data has invalid predictor values, and the configuration does not allow them');
 if(task==='classification'){
  const target=columns.get(roles.target),present=new Set(target.codes).size;
  if(present<2||present>LIMITS.classes)refuse('invalid',`A class target needs 2 to ${LIMITS.classes} classes`);
  if(present!==target.levels.length)refuse('invalid','The class target lists a class that no row has');
 }
 return projection;
}
/** Which lanes have blanks, for the capability check. Invalid values allowed as blanks count as blanks. */
export function blanksIn(projection,config){
 const columns=new Map(projection.columns.map(column=>[column.columnId,column]));
 return Object.fromEntries(['numeric','category'].map(lane=>[lane,config.roles.predictors.some(item=>item.as===lane&&columns.get(item.columnId).flags.some(state=>state===CELL.missing||state===CELL.invalid))]));
}
