import {DAY_MS,isTemporalValue,parseIsoDate,parseIsoTime,parseIsoDatetime} from './temporal.mjs';
import {parseDotDecimal} from './ingest/typing.mjs';

const asText=value=>Object.is(value,-0)?'-0':String(value);

export function formatExplorerValue(value,type){
 if(value===null)return 'Missing';
 if(value==='')return 'Empty text';
 if(isTemporalValue(value,type)){
  if(type==='date')return new Date(value*DAY_MS).toISOString().split('T')[0];
  if(type==='time')return new Date(value).toISOString().slice(11,23);
  if(type==='datetime')return new Date(value).toISOString();
  return asText(value)+' ms';
 }
 return asText(value);
}

function explorerDate(text){
 if(!/^[+-]\d{6}-\d{2}-\d{2}$/.test(text))return parseIsoDate(text);
 const date=new Date(text+'T00:00:00.000Z');
 if(!Number.isFinite(date.getTime())||date.toISOString().split('T')[0]!==text)throw new Error('Invalid extended ISO date');
 return date.getTime()/DAY_MS;
}
function explorerDatetime(text){
 const extended=/^([+-]\d{6}-\d{2}-\d{2})(T.+)$/.exec(text);
 if(!extended)return parseIsoDatetime(text);
 const delta=parseIsoDatetime('2000-01-01'+extended[2])-parseIsoDate('2000-01-01')*DAY_MS;
 const value=explorerDate(extended[1])*DAY_MS+delta;
 if(!isTemporalValue(value,'datetime'))throw new Error('Invalid extended ISO datetime');
 return value;
}
export function parseExplorerEdit(kind,text,type){
 if(kind==='missing')return null;
 if(kind==='text')return text;
 if(kind==='boolean'){
  if(text==='true'||text==='false')return text==='true';
  throw new Error('Enter true or false.');
 }
 if(kind!=='number')throw new Error('Choose a value kind.');
 if(type==='date'||type==='time'||type==='datetime'){
  try{
   return type==='date'?explorerDate(text):type==='time'?parseIsoTime(text):explorerDatetime(text);
  }catch{throw new Error('Enter an ISO date, time, or datetime with offset for the selected type.');}
 }
 const value=parseDotDecimal(text);
 if(!Number.isFinite(value))throw new Error('Enter a finite number with representable precision.');
 if((type==='integer'||type==='duration')&&!Number.isSafeInteger(value))throw new Error('Enter a safe integer.');
 if(!value&&/[1-9]/.test(text.split(/[eE]/)[0]))throw new Error('The number is too small to represent.');
 return value;
}
