// Finds rows that repeat, by the key columns that a person chose. It never looks at the target unless the target was chosen as a key.
import {CELL} from '../contracts/projection.mjs';
import {columnReader} from './cells.mjs';

/** Text that is equal only for equal keys, or null when the row cannot repeat: a key is unreadable, or blank while blanks differ. */
function keyReader(source,{keys,blanks}){
 const columns=keys.map(columnId=>columnReader({...source,columnId,as:'key'}).read);
 return row=>{
  const parts=[];
  for(const read of columns){
   const {state,value}=read(row);
   if(state===CELL.invalid||state===CELL.missing&&blanks==='differ')return null;
   // -0 and 0 are the same amount. A limit equals only the same kind of limit.
   parts.push([state,typeof value==='number'?value+0:value]);
  }
  return JSON.stringify(parts);
 };
}
/**
 * `rows` are the worksheet rows that could be used, in worksheet order. Returns every set of two or more, in the order of its first row.
 * `timeOf(row)` is needed only to keep the earliest or latest row. Rows with the same time are settled by their place in the worksheet.
 */
export async function findRepeats({source,rule,rows,timeOf,checkpoint}){
 const keyOf=keyReader(source,rule),found=new Map();
 for(let index=0;index<rows.length;index++){
  if((index&511)===0)await checkpoint();
  const key=keyOf(rows[index]);if(key===null)continue;
  const set=found.get(key);if(set)set.push(rows[index]);else found.set(key,[rows[index]]);
 }
 const sets=[...found.values()].filter(set=>set.length>1),choose={
  first:set=>set[0],last:set=>set.at(-1),
  earliest:set=>set.reduce((best,row)=>timeOf(row)<timeOf(best)?row:best),
  latest:set=>set.reduce((best,row)=>timeOf(row)>=timeOf(best)?row:best)
 }[rule.keep];
 const removed=choose?sets.flatMap(set=>{const kept=choose(set);return set.filter(row=>row!==kept);}).sort((a,b)=>a-b):[];
 return {sets,removed:Uint32Array.from(removed),counts:{sets:sets.length,rows:sets.reduce((sum,set)=>sum+set.length,0),removed:removed.length}};
}
