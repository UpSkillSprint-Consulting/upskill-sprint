// Reads one worksheet column for ML Studio. Every cell is judged by PyPlot's own validation, so ML sees the same blanks, invalid values
// and detection limits as every other analysis. Nothing is repaired or guessed.
import {DataError} from '../../data-error.mjs';
import {createObservationValidator} from '../../validation-values.mjs';
import {CELL} from '../contracts/projection.mjs';

export const refuseData=(code,message)=>{throw new DataError(code,message);};
const DAY=86400000,NUMBERS=['number','integer'],NAMES=['text','boolean',...NUMBERS];
/** What each use of a column accepts. */
const TYPES={number:NUMBERS,category:NAMES,group:NAMES,time:['date','datetime'],key:[...NAMES,'date','time','datetime','duration']};
const SAYS={number:'numbers',category:'text, numbers or true/false',group:'text, numbers or true/false',time:'dates',key:'a set type'};

/**
 * Returns `read(row)`, which gives {state, value}. `state` is a CELL marker. A value is a number, a category name, or milliseconds for a time.
 * The same object is returned every time, to keep long reads cheap.
 */
export function columnReader({dataset,reader,columnId,as}){
 const index=dataset.columns.findIndex(column=>column.id===columnId);
 if(index<0)refuseData('ML_DATA_COLUMN','A chosen column is no longer in the worksheet');
 const column=dataset.columns[index];
 if(!TYPES[as].includes(column.type))refuseData('ML_DATA_COLUMN',`"${column.name}" cannot be used here. It needs ${SAYS[as]}, and its type is ${column.type}. Change the column type in the worksheet, or choose another column`);
 const validate=createObservationValidator(column,column.validationPolicy??dataset.validationPolicy,reader.storedType(index)),cell={state:CELL.missing,value:null};
 const numeric=NUMBERS.includes(column.type),temporal=!NAMES.includes(column.type),give=(state,value)=>{cell.state=state;cell.value=value;return cell;};
 return {column,read(row){
  const raw=reader.value(row,index);
  // Only the validator decides what is blank. Whether empty text or spaces count as missing is a setting of the worksheet.
  const result=validate(raw);
  if(result.state==='missing')return give(CELL.missing,null);
  // A limit stays a limit in every kind of column. It never becomes an amount or the name of a category.
  if(result.state==='censored'&&!temporal){
   const {kind,upperBound,lowerBound,upperInclusive,lowerInclusive}=result.censoring,below=kind==='left',limit=below?upperBound:lowerBound;
   // As a key, "<5" and "<=5" are different answers.
   return give(below?CELL.below:CELL.above,as==='key'?`${limit+0}${(below?upperInclusive:lowerInclusive)?' inclusive':''}`:limit);
  }
  if(result.state!=='valid')return give(CELL.invalid,null);
  if(temporal)return give(CELL.value,column.type==='date'&&as==='time'?result.interpreted*DAY:result.interpreted);
  // Text that only looks like a number has not been converted. Other PyPlot analyses refuse it too.
  if(numeric)return typeof raw==='number'?give(CELL.value,as==='category'?String(raw+0):raw):give(CELL.invalid,null);
  return give(CELL.value,column.type==='boolean'?String(result.interpreted):String(raw));
 }};
}
