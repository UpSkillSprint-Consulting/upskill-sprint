// One hash over everything in a worksheet that decides an analysis: every row, also the hidden and the left-out ones, and every column that
// trains, divides, filters or finds repeats. An exact replay compares it, so that data which is different anywhere in there is not taken for the
// same. The hash leaves the worksheet worker; the cells do not. python-source.mjs works it out in the same way.
import {createSha256} from '../../sha256.mjs';
import {CELL} from '../contracts/projection.mjs';
import {interpretNumber} from '../../validation-values.mjs';
import {columnReader} from './cells.mjs';

/** The kinds of column that a Python file can read. */
export const READABLE=Object.freeze(['number','integer','text','boolean','date','datetime']);

/** The columns in a fixed order, each once: target, predictors, group, time, weight, repeat keys, and the columns of the filter. */
export const identityColumns=({roles},rules,rowFilter)=>[...new Set([roles.target,...roles.predictors.map(item=>item.columnId),roles.group,roles.time,roles.weight,...(rules?.duplicates?.keys??[]),...(rowFilter??[]).map(item=>item.columnId)].filter(Boolean))];
/**
 * A usable cell counts by its value, so 3 and 3.0 are the same. A missing cell counts as missing, whatever stands for it. Any other cell counts by
 * its text, so one unreadable text is not another. That is enough for everything that judges a cell. A filter does not judge: it compares what is
 * stored, so "NA" and "N/A" differ for it although both are missing. So the columns of the filter count a second time, by what is stored and its
 * kind. Equal cells and the same filter always show the same rows, so nobody has to know what the filter looks for. Blank and empty text stay one
 * choice, as in the filter itself.
 */
export async function sourceDigest({dataset,reader,columnIds,filterColumns=[],checkpoint}){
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
 for(const [place,{columnId}] of filterColumns.entries()){
  const {form}=storedColumn({dataset,reader,columnId});put(`|filter|${place}|${dataset.rowCount}|`);let text='';
  for(let row=0;row<dataset.rowCount;row++){if((row&511)===0){await checkpoint();put(text);text='';}text+=JSON.stringify(form(row).cell)+',';}
  put(text);
 }
 return sha.hex();
}
const LOOKS_LIKE_NUMBER=value=>!/^[+-]?0\d/.test(value)&&interpretNumber(value).state==='valid';
/** What is stored in one column of a filter: nothing, or its kind (s text, n number, b true or false) with its text. `clear` is false for a cell that a CSV or Excel file cannot tell from another one. */
function storedColumn({dataset,reader,columnId}){
 const index=dataset.columns.findIndex(column=>column.id===columnId),type=dataset.columns[index]?.type,temporal=['date','datetime'].includes(type),number=['number','integer'].includes(type);
 const judge=READABLE.includes(type)?columnReader({dataset,reader,columnId,as:'key'}).read:null;
 return {judge,form(row){
  const raw=reader.value(row,index);if(raw===null||raw==='')return {cell:null,clear:true};
  if(typeof raw==='string')return {cell:['s',raw],clear:!(number&&LOOKS_LIKE_NUMBER(raw))};
  if(typeof raw==='boolean')return {cell:['b',String(raw)],clear:type==='boolean'};
  return {cell:['n',String(Object.is(raw,-0)?0:raw)],clear:number||temporal&&judge(row).state===CELL.value&&Object.is(judge(row).value,raw)};
 }};
}
/**
 * For each column of the filter: `text` if it holds only text as it was typed, `values` if it holds numbers, dates or true/false, and `unclear` if
 * a file cannot show what is stored, such as the text "5" beside the number 5. Then no file can be proved to be the same data.
 */
export async function readFilterColumns({dataset,reader,checkpoint}){
 const list=[];
 for(const {columnId} of dataset.rowFilter??[]){
  const column=storedColumn({dataset,reader,columnId}),kinds=new Set();let clear=column.judge!==null;
  for(let row=0;clear&&row<dataset.rowCount;row++){if((row&511)===0)await checkpoint();const {cell,clear:own}=column.form(row);clear&&=own;if(cell)kinds.add(cell[0]==='s'?'s':'v');}
  const type=dataset.columns.find(item=>item.id===columnId)?.type,mixed=kinds.size>1&&!['number','integer'].includes(type);
  list.push({columnId,stored:!clear||mixed?'unclear':kinds.has('v')?'values':'text'});
 }
 return list;
}
