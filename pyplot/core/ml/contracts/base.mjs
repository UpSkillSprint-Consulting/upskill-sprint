// Shared readers for the ML Studio contracts. A reader checks a value and returns a frozen copy, or throws.
// Nothing is repaired, guessed or dropped: an unknown field, version or value is refused.
import {DataError} from '../../data-error.mjs';
import {createSha256} from '../../sha256.mjs';

export const CODES=Object.freeze({
 invalid:'ML_CONTRACT_INVALID',version:'ML_CONTRACT_VERSION',limit:'ML_CONTRACT_LIMIT',mismatch:'ML_CONTRACT_MISMATCH',state:'ML_CONTRACT_STATE'
});
export function refuse(reason,message){throw new DataError(CODES[reason],message);}
const plain=value=>value!==null&&typeof value==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(value));

export const integer=(min,max=Number.MAX_SAFE_INTEGER)=>(value,at)=>Number.isSafeInteger(value)&&value>=min&&value<=max?value:refuse('invalid',`${at} must be a whole number from ${min} to ${max}`);
export const number=(min=-Infinity,max=Infinity)=>(value,at)=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max?value:refuse('invalid',`${at} must be a finite number in range`);
export const flag=(value,at)=>typeof value==='boolean'?value:refuse('invalid',`${at} must be true or false`);
export const text=(max=200)=>(value,at)=>typeof value==='string'&&value.trim()&&value.length<=max?value:refuse('invalid',`${at} must be text of 1 to ${max} characters`);
export const oneOf=values=>(value,at)=>values.includes(value)?value:refuse('invalid',`${at} must be one of: ${values.join(', ')}`);
export const nullable=reader=>(value,at)=>value===null?null:reader(value,at);
const pattern=(expression,name)=>(value,at)=>typeof value==='string'&&expression.test(value)?value:refuse('invalid',`${at} must be ${name}`);
/** Names used by this code, such as a method or a step. Worksheet columns and datasets use `sourceId`. */
export const id=pattern(/^[a-z0-9][a-z0-9._-]{0,63}$/,'a short lowercase name');
export const sourceId=text(4096);
export const hash=pattern(/^[0-9a-f]{64}$/,'a SHA-256 value');
export const version=pattern(/^\d{1,5}(\.\d{1,5}){1,3}$/,'a version number');
export const instant=(value,at)=>pattern(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/,'a UTC time')(value,at)&&!Number.isNaN(Date.parse(value))?value:refuse('invalid',`${at} must be a real UTC time`);

export function list(reader,{min=0,max,unique=false}){
 return (value,at)=>{
  if(!Array.isArray(value)||value.length<min)refuse('invalid',`${at} must be a list of ${min} or more`);
  if(value.length>max)refuse('limit',`${at} has more than ${max} entries`);
  const result=Array.from(value,(item,index)=>reader(item,`${at}[${index}]`));
  if(unique&&new Set(result.map(item=>typeof item==='object'?JSON.stringify(item):item)).size!==result.length)refuse('invalid',`${at} has a repeated entry`);
  return Object.freeze(result);
 };
}
/** `shape` maps every allowed field to its reader. Every field is required; use `nullable` where a value may be absent. */
export function record(shape){
 return (value,at)=>{
  if(!plain(value))refuse('invalid',`${at} must be a plain record`);
  for(const key of Reflect.ownKeys(value))if(!Object.hasOwn(shape,key))refuse('invalid',`${at} has an unknown field: ${String(key)}`);
  return Object.freeze(Object.fromEntries(Object.entries(shape).map(([key,reader])=>{
   if(!Object.hasOwn(value,key))refuse('invalid',`${at} is missing ${key}`);
   return [key,reader(value[key],`${at}.${key}`)];
  })));
 };
}
/** A record whose field names are data, such as the settings of one step. */
export function dictionary(reader,{max}){
 return (value,at)=>{
  if(!plain(value))refuse('invalid',`${at} must be a plain record`);
  const keys=Reflect.ownKeys(value);
  if(keys.length>max)refuse('limit',`${at} has more than ${max} entries`);
  return Object.freeze(Object.fromEntries(keys.map(key=>{
   if(typeof key!=='string'||!/^[A-Za-z][A-Za-z0-9._-]{0,63}$/.test(key))refuse('invalid',`${at} has an entry with a name that is not allowed`);
   return [key,reader(value[key],`${at}.${key}`)];
  })));
 };
}
/**
 * Reads a stored or transferred contract. `readers` maps each supported version to its reader.
 * To support an old version later, add its reader and have it return the current form. A version is never guessed.
 */
export function contract(kind,readers){
 const latest=Math.max(...Object.keys(readers).map(Number));
 return value=>{
  if(!plain(value)||value.kind!==kind)refuse('invalid',`This is not a ${kind} record`);
  const found=value.schemaVersion;
  if(!Number.isSafeInteger(found)||found<1)refuse('version',`This ${kind} record has no valid version`);
  if(found>latest)refuse('version',`This ${kind} record was made by a newer version of PyPlot`);
  if(!Object.hasOwn(readers,found))refuse('version',`This ${kind} record is too old to open`);
  return readers[found](value,kind);
 };
}
export const header=(kind,schemaVersion)=>({kind:oneOf([kind]),schemaVersion:oneOf([schemaVersion])});

/** JSON with sorted field names, so equal records always give equal text. */
export function canonical(value){
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(value!==null&&typeof value==='object')return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
 if(typeof value==='number'&&!Number.isFinite(value)||value===undefined)refuse('invalid','A value cannot be stored');
 return JSON.stringify(value);
}
/** Hash of a record, optionally followed by raw arrays. Each array is preceded by its length. */
export function fingerprint(value,arrays=[]){
 const sha=createSha256(),encoder=new TextEncoder();
 sha.update(encoder.encode(canonical(value)));
 for(const array of arrays){sha.update(encoder.encode(`|${array.byteLength}|`));sha.update(new Uint8Array(array.buffer,array.byteOffset,array.byteLength));}
 return sha.hex();
}
/** Bytes of UTF-8 text, counted without making a copy. Stops early once `cap` is passed. */
export function textBytes(value,cap=Infinity){
 let bytes=0;
 for(let index=0;index<value.length&&bytes<=cap;index++){
  const code=value.charCodeAt(index);
  if(code<0x80)bytes++;else if(code<0x800)bytes+=2;
  else if(code>=0xd800&&code<0xdc00&&value.charCodeAt(index+1)>=0xdc00&&value.charCodeAt(index+1)<0xe000){bytes+=4;index++;}
  else bytes+=3;
 }
 return bytes;
}
/** Total bytes of a list of texts, without copying. Anything that is not text counts as nothing and is refused by its reader. */
export function listBytes(values,cap=Infinity){
 let bytes=0;
 if(Array.isArray(values))for(const value of values){if(typeof value==='string')bytes+=textBytes(value,cap);if(bytes>cap)break;}
 return bytes;
}
/**
 * Refuses a record that is too large before it is copied or turned into JSON. Counts text, numbers, names and raw arrays,
 * and stops at the limit. A record nested deeper than any contract is refused too, which also stops a record that contains itself.
 */
export function checkBytes(value,cap,name){
 let bytes=0;
 const walk=(item,depth)=>{
  if(bytes>cap)refuse('limit',`${name} is larger than ${cap} bytes`);
  if(depth>12)refuse('invalid',`${name} is nested too deeply`);
  if(typeof item==='string')bytes+=textBytes(item,cap)+2;
  else if(typeof item==='number')bytes+=String(item).length+1;
  else if(ArrayBuffer.isView(item))bytes+=item.byteLength;
  else if(Array.isArray(item)){bytes+=2;for(const entry of item)walk(entry,depth+1);}
  else if(item!==null&&typeof item==='object'){bytes+=2;for(const key of Object.keys(item)){bytes+=textBytes(key,cap)+3;walk(item[key],depth+1);}}
  else bytes+=5;
 };
 walk(value,0);
 if(bytes>cap)refuse('limit',`${name} is larger than ${cap} bytes`);
 return bytes;
}
/** Exact size of a record as stored JSON. Call `checkBytes` first when the record comes from outside. */
export const storedBytes=value=>new TextEncoder().encode(JSON.stringify(value)).length;
