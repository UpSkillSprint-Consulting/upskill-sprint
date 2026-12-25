// Column filters, as in Excel. A filter belongs to a worksheet version: it hides rows and never changes them. Every
// analysis of that version skips the hidden rows, so removing the filter brings all of them back.
import {DataError} from './data-error.mjs';
import {formatExplorerValue} from './explorer-values.mjs';

export const MAX_FILTER_VALUES=2000;
export const FILTER_OPERATORS=Object.freeze([
 ['equals','equals'],['not-equals','does not equal'],['greater','is greater than'],['at-least','is at least'],['less','is less than'],
 ['at-most','is at most'],['between','is between'],['contains','contains'],['not-contains','does not contain'],['begins','begins with'],['ends','ends with'],
]);
const TEMPORAL=['date','time','datetime'];
const invalid=message=>{throw new DataError('INVALID_FILTER',message);};
const only=(value,keys)=>{if(!value||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).some(key=>!keys.includes(key)))invalid('This filter is not valid.');};
// Missing cells and empty text are one choice, "(Blanks)", stored as null.
export const filterKey=value=>value===null||value===''?'blank':typeof value+':'+(Object.is(value,-0)?0:value);

// `filter` is a list with at most one entry for each column. Entries for columns that no longer exist are dropped.
export function normalizeRowFilter(filter,columns){
 if(filter===null||filter===undefined)return undefined;
 if(!Array.isArray(filter)||filter.length>columns.length)invalid('Choose one filter for each column.');
 const seen=new Set();
 const list=Array.from(filter,entry=>{
  only(entry,['columnId','values','condition']);
  const {columnId,values,condition}=entry;
  if(seen.has(columnId)||!columns.some(column=>column.id===columnId))invalid('Choose one filter for each column.');
  seen.add(columnId);
  if(!values&&!condition)invalid('Choose values or a condition to filter by.');
  const next={columnId};
  if(values){
   only(values,['mode','items']);
   if(!['keep','hide'].includes(values.mode)||!Array.isArray(values.items)||values.items.length>MAX_FILTER_VALUES||
      Array.from(values.items).some(item=>item!==null&&!['string','boolean'].includes(typeof item)&&!Number.isFinite(item)||typeof item==='string'&&(!item||item.length>32767)))
    invalid('Choose up to '+MAX_FILTER_VALUES.toLocaleString('en')+' values, or use a condition.');
   next.values=Object.freeze({mode:values.mode,items:Object.freeze([...values.items])});
  }
  if(condition){
   only(condition,['operator','value','second']);
   if(!FILTER_OPERATORS.some(([id])=>id===condition.operator)||typeof condition.value!=='string'||!condition.value.trim()||condition.value.length>4096||
      (condition.operator==='between')!==(typeof condition.second==='string'&&Boolean(condition.second.trim())))invalid('Enter a value for the filter condition.');
   next.condition=Object.freeze({operator:condition.operator,value:condition.value.trim(),...(condition.second?{second:condition.second.trim()}:{})});
  }
  return Object.freeze(next);
 });
 return list.length?Object.freeze(list):undefined;
}

function conditionTest({operator,value,second},type){
 const text=item=>formatExplorerValue(item,type).toLowerCase(),want=value.toLowerCase(),numeric=!TEMPORAL.includes(type);
 const compare=(item,operand)=>{
  const number=Number(operand);
  if(typeof item==='number'&&numeric)return Number.isFinite(number)?item-number:NaN;
  const shown=text(item),other=operand.toLowerCase();
  return shown<other?-1:shown>other?1:0;
 };
 const tests={
  equals:item=>compare(item,value)===0,'not-equals':item=>compare(item,value)!==0,
  greater:item=>compare(item,value)>0,'at-least':item=>compare(item,value)>=0,less:item=>compare(item,value)<0,'at-most':item=>compare(item,value)<=0,
  between:item=>compare(item,value)>=0&&compare(item,second)<=0,
  contains:item=>text(item).includes(want),'not-contains':item=>!text(item).includes(want),begins:item=>text(item).startsWith(want),ends:item=>text(item).endsWith(want),
 };
 const negative=operator.startsWith('not-');
 return item=>item===null||item===''?negative:tests[operator](item);
}

// One test for each filtered column: [column index, value => shown].
export function rowFilterTests(filter,columns,storedType){
 return (filter??[]).map(({columnId,values,condition})=>{
  const index=columns.findIndex(column=>column.id===columnId),keys=values&&new Set(values.items.map(filterKey)),keep=values?.mode==='keep';
  const test=condition&&conditionTest(condition,storedType(index));
  return [index,value=>(!keys||keys.has(filterKey(value))===keep)&&(!test||test(value))];
 });
}

// One byte for each row, 1 when hidden. Returns null when nothing is filtered.
export function hiddenRows(filter,columns,{rowCount,value,storedType}){
 if(!filter?.length)return null;
 const hidden=new Uint8Array(rowCount);
 for(const [index,shown] of rowFilterTests(filter,columns,storedType)){
  const known=new Map();
  for(let row=0;row<rowCount;row++){
   if(hidden[row])continue;
   const item=value(row,index);
   let result=known.get(item);
   if(result===undefined){result=shown(item);if(known.size<50000)known.set(item,result);}
   if(!result)hidden[row]=1;
  }
 }
 return hidden;
}
