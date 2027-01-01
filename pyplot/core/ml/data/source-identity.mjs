// One hash over everything in a worksheet that decides an analysis: every row, also the hidden and the left-out ones, and every column that
// trains, divides, filters or finds repeats. An exact replay compares it, so that data which is different anywhere in there is not taken for the
// same. The hash leaves the worksheet worker; the cells do not. python-source.mjs works it out in the same way.
import {createSha256} from '../../sha256.mjs';
import {CELL} from '../contracts/projection.mjs';
import {columnReader} from './cells.mjs';

/** The columns in a fixed order, each once: target, predictors, group, time, weight, repeat keys, and the columns of the filter. */
export const identityColumns=({roles},rules,rowFilter)=>[...new Set([roles.target,...roles.predictors.map(item=>item.columnId),roles.group,roles.time,roles.weight,...(rules?.duplicates?.keys??[]),...(rowFilter??[]).map(item=>item.columnId)].filter(Boolean))];
/**
 * A usable cell counts by its value, so 3 and 3.0 are the same. A missing cell counts as missing, whatever stands for it. Any other cell counts by
 * its text, so one unreadable text is not another.
 */
export async function sourceDigest({dataset,reader,columnIds,checkpoint}){
 const sha=createSha256(),encoder=new TextEncoder(),put=text=>sha.update(encoder.encode(text)),plain=value=>String(Object.is(value,-0)?0:value);
 for(const [place,columnId] of columnIds.entries()){
  const index=dataset.columns.findIndex(column=>column.id===columnId),number=['number','integer'].includes(dataset.columns[index]?.type),{read}=columnReader({dataset,reader,columnId,as:number?'number':'key'});
  put(`|${place}|${dataset.rowCount}|`);let text='';
  for(let row=0;row<dataset.rowCount;row++){
   if((row&511)===0){await checkpoint();put(text);text='';}
   const {state,value}=read(row);text+=JSON.stringify([state,state===CELL.missing?null:plain(state===CELL.value?value:reader.value(row,index))])+',';
  }
  put(text);
 }
 return sha.hex();
}
