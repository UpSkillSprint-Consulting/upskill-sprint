// Canonical, locale-independent temporal scalars. Parsing is explicit and
// separate from classification. No ambient browser time zone is consulted.
export const TEMPORAL_TYPES=Object.freeze(['date','time','datetime','duration']);
export const DAY_MS=86400000;
export const MAX_EPOCH_MS=8640000000000000;
export function isTemporalValue(value,type){
 if(!Number.isSafeInteger(value))return false;
 switch(type){
  case 'date':return Math.abs(value)<=MAX_EPOCH_MS/DAY_MS;
  case 'time':return value>=0&&value<DAY_MS;
  case 'datetime':return Math.abs(value)<=MAX_EPOCH_MS;
  case 'duration':return true;
  default:return false;
 }
}
const invalid=()=>{throw new RangeError('Invalid temporal value or unsupported format');};
// Strict four-digit ISO civil date. Avoid Date.UTC's 1900 offset for years 0–99.
export function parseIsoDate(text){
 if(typeof text!=='string'||text.trim()!==text||!/^\d{4}-\d{2}-\d{2}$/.test(text))invalid();
 const [y,m,d]=text.split('-').map(Number);
 const date=new Date(0);date.setUTCFullYear(y,m-1,d);
 if(date.getUTCFullYear()!==y||date.getUTCMonth()!==m-1||date.getUTCDate()!==d)invalid();
 return date.getTime()/DAY_MS;
}
export function parseIsoTime(text){
 if(typeof text!=='string'||text.trim()!==text)invalid();
 const m=/^(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(text);
 if(!m)invalid();
 const h=+m[1],min=+m[2],s=+(m[3]??0),ms=+(m[4]??'').padEnd(3,'0');
 if(h>23||min>59||s>59)invalid();
 return ((h*60+min)*60+s)*1000+ms;
}
// Offset required. Local ambiguous or nonexistent DST wall times are not
// guessed; the future parser must resolve them explicitly.
export function parseIsoDatetime(text){
 if(typeof text!=='string'||text.trim()!==text)invalid();
 const m=/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?)(Z|[+-]\d{2}:\d{2})$/.exec(text);
 if(!m)invalid();
 let offset=0;
 if(m[3]!=='Z'){
  const h=+m[3].slice(1,3),min=+m[3].slice(4);
  if(h>23||min>59)invalid();
  offset=(m[3][0]==='-'?-1:1)*(h*60+min)*60000;
 }
 const value=parseIsoDate(m[1])*DAY_MS+parseIsoTime(m[2])-offset;
 if(!isTemporalValue(value,'datetime'))invalid();
 return value;
}
// Excel serial dates are not Unix epoch dates. Serial 60 in the 1900
// system denotes a nonexistent date and must not be silently repaired.
export function excelSerialToDate(serial,system){
 if(!Number.isSafeInteger(serial)||serial<0||!['1900','1904'].includes(system))invalid();
 if(system==='1900'&&serial===60)invalid();
 const origin=parseIsoDate(system==='1900'?'1899-12-31':'1904-01-01');
 const value=origin+serial-(system==='1900'&&serial>60?1:0);
 if(!isTemporalValue(value,'date'))invalid();
 return value;
}
