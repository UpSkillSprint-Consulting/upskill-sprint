// Applies a validated import configuration to raw parser cells (ingest/cells.mjs).
// One place for every source format. Never guesses: a value either matches the
// declared type's explicit grammar, is a declared missing token, or is invalid.
import {DataError} from '../dataset.mjs';
import {TEMPORAL_TYPES,DAY_MS,isTemporalValue,parseIsoDate,parseIsoTime,parseIsoDatetime,excelSerialToDate} from '../temporal.mjs';
import {rawCellKind} from './cells.mjs';
import {createObservationValidator,interpretNumber} from '../validation-values.mjs';
import {normalizeValidationPolicy} from '../validation-policy.mjs';

export const ENCODINGS=Object.freeze({number:'number',integer:'integer',date:'date',time:'time',datetime:'datetime',duration:'duration',text:'text',boolean:'boolean',mixed:'mixed',unknown:'mixed'});
const UNIT_MS=Object.freeze({ms:1,s:1000,min:60000,h:3600000,d:DAY_MS});
// Missing-value reasons reported per column; 'invalid' is never silently kept.
export const COUNTERS=Object.freeze(['present','missing','blank','token','error','uncached','convertedText','dateAsNumber','invalid']);
const MAX_EXAMPLES=20;

function decimalGrammar(sep){
 const d=sep===','?',':'\\.';
 return new RegExp('^[+-]?(?:\\d+(?:'+d+'\\d*)?|'+d+'\\d+)(?:[eE][+-]?\\d+)?$');
}
// Significant decimal digits of a valid lexeme, used to refuse silent rounding
// (DATA-09): more than 15 significant digits must round-trip exactly.
function significant(text){
 const m=text.replace(/^[+-]/,'').split(/[eE]/)[0].replace(/[.,]/,'').replace(/^0+/,'').replace(/0+$/,'');
 return m;
}
function parseDecimal(text,grammar,sep){
 if(!grammar.test(text)||/\s$/.test(text))return undefined;
 const plain=sep===','?text.replace(',','.'):text;
 const n=Number(plain);
 if(!Number.isFinite(n))return undefined;
 const digits=significant(plain);
 if(digits.length>15&&n!==0){const exact=significant(n.toPrecision(Math.min(100,digits.length)));if(exact!==digits)return NaN;}
 return n;
}
const underflow=(value,text)=>value===0&&/[1-9]/.test(text.split(/[eE]/,1)[0]);
const dotDecimalGrammar=decimalGrammar('.');
export const parseDotDecimal=text=>parseDecimal(text,dotDecimalGrammar,'.');
// Excel time fractions and decimal unit conversions are not exact in binary.
// Round to the nearest millisecond only when within floating-point error.
function wholeMs(x){const r=Math.round(x);return Math.abs(x-r)<=Math.abs(x)*8*Number.EPSILON+1e-9?r:undefined;}
// Interpret a timezone-free wall time in an IANA zone. Gaps and folds are
// invalid rather than guessed (TEMPORAL_AND_ROW_CONTRACTS.md).
const zoneFormatters=new Map();
function zoneOffset(zone,instant){
 let f=zoneFormatters.get(zone);
 if(!f){f=new Intl.DateTimeFormat('en-US',{timeZone:zone,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});if(zoneFormatters.size>16)zoneFormatters.clear();zoneFormatters.set(zone,f);}
 const p={};for(const part of f.formatToParts(new Date(instant)))p[part.type]=part.value;
 const asUtc=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);
 return asUtc-Math.floor(instant/1000)*1000;
}
export function wallTimeToInstant(wall,zone){
 if(zone==='UTC')return wall;
 const ms=((wall%1000)+1000)%1000,base=wall-ms;
 const candidates=new Set();
 for(const probe of [base-86400000,base,base+86400000]){const t=base-zoneOffset(zone,probe);if(t+zoneOffset(zone,t)===base)candidates.add(t);}
 if(candidates.size!==1)return undefined;
 return [...candidates][0]+ms;
}

export function createTyping(config,{parser={},dateSystem='1900'}={}){
 if(!config||!Array.isArray(config.columns)||!config.columns.length)throw new DataError('INVALID_CONFIGURATION','Typing requires a validated configuration');
 if(!['1900','1904'].includes(dateSystem))throw new DataError('INVALID_CONFIGURATION','Invalid date system');
 // Whitespace trimming is an adapter (delimited-text) option, never applied
 // to quoted text or spreadsheet strings here (DATA-08).
 const sep=parser.decimalSeparator??'.',grammar=decimalGrammar(sep);
 const classifyBound=createObservationValidator({type:'unknown'},normalizeValidationPolicy({numericLocale:sep===','?'eu':'strict'}));
 const columns=config.columns.map((c,index)=>Object.freeze({index,name:c.name,type:c.type,encoding:ENCODINGS[c.type],tokens:new Set(c.missingTokens??[]),zone:c.temporal?.timezone??'UTC',unit:c.temporal?.durationUnit??null}));
 const counts=columns.map(()=>Object.fromEntries(COUNTERS.map(k=>[k,0])));
 const examples=[];
 let invalidTotal=0;
 function invalid(row,col,reason){
  counts[col].invalid++;invalidTotal++;
  if(examples.length<MAX_EXAMPLES)examples.push(Object.freeze({row,column:col,columnName:columns[col].name,reason}));
  return undefined;
 }
 // Serial kind must suit the column (DATA-11): time-only cells are not dates,
 // and 1900-system serial 0 ("1900-01-00") is as invalid as serial 60.
 const DATE_PART_IN_TIME=Symbol('date part in time column');
 function serialToTemporal(serial,kind,type,zone){
  if(serial<0)return undefined;
  if(type==='date'&&kind==='time'||type==='datetime'&&kind==='time'||type==='time'&&kind==='date')return undefined;
  let day=Math.floor(serial),ms=Math.round((serial-day)*DAY_MS);
  // A fraction that rounds to 24:00 rolls over to the next day (DATA-10).
  if(ms>=DAY_MS){ms-=DAY_MS;day+=1;}
  // Time columns take time-only cells (whole part 0); a fraction rounding to
  // 24:00 becomes 00:00. A cell with a date part is invalid instead of being
  // reduced to its time of day (V-07): the date would be lost silently. Use a
  // datetime column to keep both; no implicit date-to-time conversion exists.
  if(type==='time'){if(Math.floor(serial)!==0)return DATE_PART_IN_TIME;return ms;}
  if(dateSystem==='1900'&&day===0)return undefined;
  if(type==='date'){if(serial!==Math.floor(serial))return undefined;try{return excelSerialToDate(day,dateSystem);}catch{return undefined;}}
  if(type==='datetime'){
   let date;try{date=excelSerialToDate(day,dateSystem);}catch{return undefined;}
   const value=wallTimeToInstant(date*DAY_MS+ms,zone);
   return value!==undefined&&isTemporalValue(value,'datetime')?value:undefined;
  }
  return undefined;
 }
 function textToTemporal(text,col){
  try{
   if(col.type==='date')return parseIsoDate(text);
   if(col.type==='time')return parseIsoTime(text);
   if(col.type==='datetime'){
    if(/(Z|[+-]\d{2}:\d{2})$/.test(text))return parseIsoDatetime(text);
    // Offset-free ISO wall time is resolved in the declared zone (default UTC).
    const wall=parseIsoDatetime(text+'Z');const v=wallTimeToInstant(wall,col.zone);
    return v!==undefined&&isTemporalValue(v,'datetime')?v:undefined;
   }
  }catch{return undefined;}
  return undefined;
 }
 // Returns {value, kind} where kind is 'missing' or the stored scalar kind.
 // Throws only on internal misuse; invalid source values are counted.
 function convert(raw,row,col){
  const c=columns[col],n=counts[col];
  const k=rawCellKind(raw);
  if(k==='invalid')throw new DataError('INVALID_SOURCE_DATA','Parser produced an invalid raw cell');
  if(k==='missing'){n.missing++;return null;}
  if(k==='error'){n.error++;return null;}
  if(k==='uncached'){n.uncached++;return null;}
  const text=k==='text'?raw:null;
  // Missing tokens match text and the canonical text of numbers/booleans, so a
  // sentinel such as -999 is missing whether stored as text or number (DATA-05).
  if(c.tokens.size&&(text!==null&&c.tokens.has(text)||k==='number'&&c.tokens.has(String(raw))||k==='boolean'&&(c.tokens.has(raw?'TRUE':'FALSE')||c.tokens.has(String(raw))))){n.token++;return null;}
  if(text&&/^[<>≤≥]/.test(text)&&classifyBound(text).state==='censored'){
   if(c.encoding==='number'||c.encoding==='integer')
    return invalid(row,col,'Censored measurement. Select mixed storage to preserve the original bound, then declare the measurement type in the explorer.');
   if(c.encoding==='text'||c.encoding==='mixed'){n.censored=(n.censored??0)+1;n.present++;return text;}
  }
  switch(c.encoding){
   case 'text':
    if(k==='text'){n.present++;return text;}
    if(k==='number'||k==='boolean'){n.convertedText++;n.present++;return k==='boolean'?(raw?'TRUE':'FALSE'):Object.is(raw,-0)?'-0':String(raw);}
    return invalid(row,col,'date/time cell in a text column');
   case 'number':case 'integer':{
    let v;
    // Date/time-formatted cells are not numbers; declare a date/time type (DATA-02).
    if(k==='serial')return invalid(row,col,'date/time cell in a number column');
    if(k==='number')v=raw;else if(k==='text'){
     if(text===''){n.blank++;return null;}
     if(/^[+-]?0\d/.test(text)&&grammar.test(text))return invalid(row,col,'Leading zeros may be part of an identifier. Choose text or mixed storage.');
     v=parseDecimal(text,grammar,sep);
     if(underflow(v,text))return invalid(row,col,'Nonzero number is too small to represent.');
     if(Number.isInteger(v)&&!Number.isSafeInteger(v)&&interpretNumber(sep===','?text.replace(',','.'):text).state!=='valid')
      return invalid(row,col,'Number cannot be represented at the requested precision.');
    }
    if(Number.isNaN(v))return invalid(row,col,'more digits than a number can hold exactly');
    if(v===undefined||k==='boolean')return invalid(row,col,'not a number');
    if(c.encoding==='integer'&&!Number.isSafeInteger(v))return invalid(row,col,'not a safe integer');
    n.present++;return v;
   }
   case 'boolean':
    if(k==='boolean'){n.present++;return raw;}
    if(k==='text'){if(text===''){n.blank++;return null;}const t=text.toLowerCase();if(t==='true'||t==='false'){n.present++;return t==='true';}}
    return invalid(row,col,'not a boolean');
   case 'date':case 'time':case 'datetime':{
    let v;
    // Plain numbers are not dates: only date/time-formatted Excel cells or ISO text.
    if(k==='serial')v=serialToTemporal(raw.serial,raw.kind,c.type,c.zone);
    else if(k==='text'){if(text===''){n.blank++;return null;}v=textToTemporal(text,c);}
    if(v===DATE_PART_IN_TIME)return invalid(row,col,'date and time value in a time column (the date would be lost; use a datetime column)');
    if(v===undefined)return invalid(row,col,'not a valid '+c.type);
    n.present++;return v;
   }
   case 'duration':{
    if(!c.unit)return invalid(row,col,'duration requires a declared unit');
    let v;if(k==='number')v=raw;else if(k==='text'){
     if(text===''){n.blank++;return null;}
     v=parseDecimal(text,grammar,sep);
     if(underflow(v,text))return invalid(row,col,'Nonzero duration is too small to represent.');
    }
    if(v===undefined||Number.isNaN(v))return invalid(row,col,'not a duration');
    const ms=wholeMs(v*UNIT_MS[c.unit]);
    if(ms===undefined||!Number.isSafeInteger(ms))return invalid(row,col,'duration is not a whole number of milliseconds');
    n.present++;return ms;
   }
   case 'mixed':
    // Kept as the serial number but counted so the user is warned (DATA-03).
    if(k==='serial'){n.dateAsNumber++;n.present++;return raw.serial;}
    if(k==='number'&&Number.isNaN(raw))return invalid(row,col,'invalid number');
    n.present++;return k==='text'?text:raw;
  }
  throw new DataError('INVALID_CONFIGURATION','Unsupported column type');
 }
 return Object.freeze({
  columns:Object.freeze(columns),
  // Converts one dense row of raw cells in place-safe manner; returns typed cells.
  row(cells,rowNumber){
   if(!Array.isArray(cells)||cells.length!==columns.length)throw new DataError('INVALID_SOURCE_DATA','Row width does not match the configuration');
   const out=new Array(cells.length);
   for(let j=0;j<cells.length;j++){const v=convert(cells[j],rowNumber,j);out[j]=v;}
   return out;
  },
  get invalidCount(){return invalidTotal;},
  report(){return Object.freeze({invalid:invalidTotal,columns:Object.freeze(counts.map((n,i)=>Object.freeze({index:i,name:columns[i].name,...n}))),examples:Object.freeze([...examples])});}
 });
}
export const isTemporalType=t=>TEMPORAL_TYPES.includes(t);
