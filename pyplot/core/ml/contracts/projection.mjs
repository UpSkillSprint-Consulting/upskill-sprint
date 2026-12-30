// The rows and columns sent to the ML worker. Every missing, invalid or limited value stays visible, and every left-out row is counted.
import {contract,fingerprint,header,integer,list,nullable,hash,oneOf,record,refuse,sourceId,text} from './base.mjs';
import {readSource} from './config.mjs';
import {LIMITS} from './limits.mjs';

/** What each number means. A "below" or "above" value holds the detection limit, never a measured amount. */
export const CELL=Object.freeze({value:0,missing:1,invalid:2,below:3,above:4});
export const EXCLUSIONS=Object.freeze(['filtered','missing-target','invalid-target','missing-group','missing-time','missing-weight','invalid-weight','censored']);

const array=(Type,rows)=>(value,at)=>{
 if(!(value instanceof Type)||!(value.buffer instanceof ArrayBuffer))refuse('invalid',`${at} must be a ${Type.name}`);
 return value.length===rows?value.slice():refuse('invalid',`${at} must have one value for each row`);
};
function readColumn(rows){
 const shapes={
  number:record({columnId:sourceId,type:oneOf(['number']),values:array(Float64Array,rows),flags:array(Uint8Array,rows)}),
  category:record({columnId:sourceId,type:oneOf(['category']),codes:array(Uint32Array,rows),levels:list(text(LIMITS.levelCharacters),{max:LIMITS.levels,unique:true})}),
  /** Milliseconds since 1970, UTC. */
  time:record({columnId:sourceId,type:oneOf(['time']),values:array(Float64Array,rows),flags:array(Uint8Array,rows)})
 };
 return (value,at)=>{
  if(!Object.hasOwn(shapes,value?.type))refuse('invalid',`${at} has an unknown type`);
  const column=shapes[value.type](value,at);
  if(column.type==='category'){
   for(const code of column.codes)if(code>column.levels.length)refuse('invalid',`${at} has a value outside its list of categories`);
   return column;
  }
  const highest=column.type==='time'?CELL.invalid:CELL.above;
  for(let row=0;row<rows;row++){
   const state=column.flags[row],amount=column.values[row],known=state===CELL.value||state===CELL.below||state===CELL.above;
   // An unmarked blank or an infinite value is an error, not something to train on.
   if(state>highest||known!==Number.isFinite(amount)||!known&&!Number.isNaN(amount))refuse('invalid',`${at} row ${row+1} does not match its marker`);
  }
  return column;
 };
}
function read(value,at){
 const rows=integer(1,LIMITS.rows)(value.rowCount,`${at}.rowCount`);
 if(Array.isArray(value.columns)&&value.columns.length*rows>LIMITS.cells)refuse('limit',`${at} has more than ${LIMITS.cells} cells`);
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
export const arraysOf=projection=>projection.columns.flatMap(column=>column.type==='category'?[column.codes]:[column.values,column.flags]);
/** Identity of the exact data. The worker recalculates it, so a lost or reordered row cannot go unnoticed. */
export function projectionFingerprint(projection){
 return fingerprint({...projection,columns:projection.columns.map(({columnId,type,levels})=>({columnId,type,...(levels?{levels}:{})}))},arraysOf(projection));
}
/** Checks that the data is what the configuration asked for: the right version, columns and types, and nothing extra. */
export function matchProjection(projection,config){
 const {roles,task,policies}=config,columns=new Map(projection.columns.map(column=>[column.columnId,column]));
 if(projection.source.datasetId!==config.source.datasetId||projection.source.version!==config.source.version)refuse('mismatch','The data comes from another worksheet version');
 const need=new Map([[roles.target,task==='regression'?['number']:['category']],...roles.predictors.map(item=>[item.columnId,[item.as==='numeric'?'number':'category']])]);
 if(roles.group!==null)need.set(roles.group,['category','number']);
 if(roles.time!==null)need.set(roles.time,['time']);
 if(roles.weight!==null)need.set(roles.weight,['number']);
 for(const [columnId,types] of need)if(!types.includes(columns.get(columnId)?.type))refuse('mismatch','A chosen column is missing or has the wrong type');
 for(const columnId of columns.keys())if(!need.has(columnId))refuse('mismatch','The data includes a column that was not chosen');
 const complete=(columnId,name)=>{
  const column=columns.get(columnId);
  if(column.type==='category'?column.codes.includes(0):column.flags.some(state=>state!==CELL.value))refuse('invalid',`Every row needs a usable ${name}`);
 };
 complete(roles.target,'target');
 for(const name of ['group','time','weight'])if(roles[name]!==null)complete(roles[name],name);
 if(roles.weight!==null&&(columns.get(roles.weight).values.some(value=>value<0)||!columns.get(roles.weight).values.some(value=>value>0)))refuse('invalid','Weights must be zero or more, and at least one must be above zero');
 if(['reject','exclude-row'].includes(policies.censored)&&roles.predictors.some(item=>columns.get(item.columnId).flags?.some(state=>state===CELL.below||state===CELL.above)))
  refuse('invalid','The data has values below or above a detection limit, and the configuration does not allow them');
 if(task==='classification'){
  const target=columns.get(roles.target),present=new Set(target.codes).size;
  if(present<2||present>LIMITS.classes)refuse('invalid',`A class target needs 2 to ${LIMITS.classes} classes`);
 }
 return projection;
}
