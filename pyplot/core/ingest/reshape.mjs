// Optional clean-up between a source reader and value typing, for every format: which row the data starts on, which
// columns are kept, blank rows, stray characters and letter case. The Open file window runs the same code on its
// preview rows, so what it shows is what is imported.
import {DataError,DEFAULT_LIMITS} from '../dataset.mjs';

// 'first': the first imported row holds the names. 'none': there are no names. 'source': the reader supplies them
// (Excel tables and JSON records).
const HEADERS=['first','none','source'];
const FLAGS=['skipBlankRows','cleanText','matchCase'];
const fail=message=>{throw new DataError('INVALID_INGESTION_REQUEST',message);};

export function normalizeReshape(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!['firstRow','headers','columns',...FLAGS].includes(key)))fail('Invalid import layout');
 const {firstRow,headers,columns}=value;
 if(!Number.isSafeInteger(firstRow)||firstRow<1||firstRow>DEFAULT_LIMITS.rows)fail('Invalid first row');
 if(!HEADERS.includes(headers))fail('Invalid column name setting');
 if(!Array.isArray(columns)||!columns.length||columns.length>DEFAULT_LIMITS.columns||
  Array.from(columns).some((column,index)=>!Number.isSafeInteger(column)||column<0||column>=DEFAULT_LIMITS.columns||index>0&&column<=columns[index-1]))fail('Invalid column selection');
 if(FLAGS.some(flag=>typeof value[flag]!=='boolean'))fail('Invalid import layout');
 return Object.freeze({firstRow,headers,columns:Object.freeze([...columns]),...Object.fromEntries(FLAGS.map(flag=>[flag,value[flag]]))});
}

export function headerText(cell){
 if(cell===null||cell===undefined)return null;
 if(typeof cell!=='object')return typeof cell==='boolean'?(cell?'TRUE':'FALSE'):String(cell);
 return cell.error??(cell.uncached?null:String(cell.serial));
}

// Line breaks and tabs become spaces; other control characters and zero-width marks are removed.
export function cleanCell(cell){
 if(typeof cell!=='string'||cell==='')return cell;
 const text=cell.replace(/[\t\n\r]+/g,' ').replace(/[\u0000-\u001f\u007f-\u009f\u200b\ufeff]/g,'').replace(/\s+/g,' ').trim();
 return text===''?null:text;
}
const blank=cell=>cell===null||typeof cell==='string'&&!cell.trim();

// start({headers,columns,dateSystem}) and row(cells) take a reader's output. onRow also receives the 1-based row
// number the reader gave, so a problem can be found in the file.
export function createReshape(plan,types,{onStart,onRow}){
 const spellings=plan.matchCase?types.map(type=>type==='text'?new Map():null):null;
 let seen=0,meta=null,waiting=false;
 const pick=cells=>plan.columns.map(column=>cells[column]??null);
 function start(info){
  if(plan.columns.at(-1)>=info.columns)throw new DataError('INVALID_CONFIGURATION','The selected columns are not in the file any more');
  if((plan.headers==='source')!==Array.isArray(info.headers))throw new DataError('INVALID_CONFIGURATION','The column names in the file changed since the preview');
  meta={...info,columns:plan.columns.length};
  if(plan.headers==='first'){waiting=true;return undefined;}
  return onStart({...meta,headers:info.headers?pick(info.headers):null});
 }
 function row(cells){
  seen++;
  if(seen<plan.firstRow)return undefined;
  let kept=pick(cells);
  if(waiting){waiting=false;return onStart({...meta,headers:kept.map(headerText)});}
  if(plan.cleanText)kept=kept.map(cleanCell);
  if(plan.skipBlankRows&&kept.every(blank))return undefined;
  if(spellings)kept=kept.map((cell,index)=>{
   const known=spellings[index];
   if(!known||typeof cell!=='string')return cell;
   const key=cell.toLowerCase();
   if(!known.has(key))known.set(key,cell);
   return known.get(key);
  });
  return onRow(kept,seen);
 }
 return Object.freeze({start,row});
}
