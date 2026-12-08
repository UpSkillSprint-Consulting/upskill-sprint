import {DataError,TYPES} from './dataset.mjs';
import {createObservationValidator} from './validation-values.mjs';
import {normalizeValidationPolicy} from './validation-policy.mjs';

export const fail=(message,code='INVALID_TRANSFORMATION')=>{throw new DataError(code,message);};
export const requireRule=(test,message,code)=>{if(!test)fail(message,code);};
export const bounded=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
export const own=(value,key)=>Object.hasOwn(value,key);
export const scalar=value=>value===null||typeof value==='boolean'||typeof value==='string'&&value.length<=4096||
 typeof value==='number'&&Number.isFinite(value);
export const nonempty=value=>typeof value==='string'&&value.trim().length>0&&value.length<=240;
export const checkedName=name=>{requireRule(nonempty(name),'Enter a name of up to 240 characters');return name.trim();};
export const choices=(value,values,message)=>{requireRule(values.includes(value),message);return value;};
export const array=(value,min,max,message)=>{requireRule(Array.isArray(value)&&bounded(value.length,min,max),message);return value;};
export const numberType=type=>type==='number'||type==='integer';
export const temporalType=type=>['date','time','datetime','duration'].includes(type);
export const types=TYPES;
const defaultPolicy=normalizeValidationPolicy();

export function fields(value,allowed,message='Unexpected transformation fields'){
 requireRule(value!==null&&typeof value==='object'&&!Array.isArray(value)&&
  (Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null)&&
  Object.keys(value).every(name=>allowed.includes(name)),message);
 return value;
}

// Clone into inert plain data, enforcing the total budget before any field-specific compiler runs.
export function canonicalSpecification(input){
 let count=0,text=0;
 function visit(value,depth){
  requireRule(++count<=4096&&depth<=16,'Transformation specification is too complex');
  if(scalar(value)){
   if(typeof value==='string'){text+=value.length;requireRule(text<=32768,'Transformation specification text exceeds its limit');}
   return value;
  }
  requireRule(value&&typeof value==='object','Use finite scalar values or structured parameters');
  if(Array.isArray(value)){
   requireRule(value.length<=2000&&Object.keys(value).length===value.length,'Invalid parameter list');
   return Object.freeze(Array.from(value,entry=>visit(entry,depth+1)));
  }
  requireRule(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null,
   'Use plain parameter records');
  const result=Object.create(null);
  for(const name of Object.keys(value).sort()){
   requireRule(/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/.test(name)&&!['constructor','prototype'].includes(name),'Invalid parameter name');
   result[name]=visit(value[name],depth+1);
  }
  return Object.freeze(result);
 }
 const spec=fields(visit(input,0),['schemaVersion','operation','sourcePins','parameters','output','executionPolicy']);
 requireRule(spec.schemaVersion===1&&nonempty(spec.operation),'Use transformation specification version 1');
 array(spec.sourcePins,1,2,'Choose one or two source datasets');
 for(const pin of spec.sourcePins){
  fields(pin,['datasetId','version']);
  requireRule(typeof pin.datasetId==='string'&&pin.datasetId.length>0&&pin.datasetId.length<=4096&&
   bounded(pin.version,1,Number.MAX_SAFE_INTEGER),'Pin a dataset and exact version');
 }
 const output=fields(spec.output,['name']);
 checkedName(output.name);
 const policy=fields(spec.executionPolicy??{},['missingValuePolicy','invalidValuePolicy','orderingPolicy']);
 choices(policy.missingValuePolicy??'explicit',['explicit'],'Choose explicit missing-value treatment');
 choices(policy.invalidValuePolicy??'reject',['reject','null'],'Choose whether invalid derived values fail the operation or become missing');
 choices(policy.orderingPolicy??'preserve',['preserve','specified'],'Invalid ordering policy');
 return Object.freeze({...spec,parameters:spec.parameters??Object.freeze({}),output:Object.freeze({name:checkedName(output.name)}),
  executionPolicy:Object.freeze({missingValuePolicy:'explicit',invalidValuePolicy:policy.invalidValuePolicy??'reject',
   orderingPolicy:policy.orderingPolicy??'preserve'})});
}
export const tag=value=>Object.is(value,-0)?['negative-zero']:[typeof value,value];
export function signature(value){
 if(Object.is(value,-0))return '-0';
 if(Array.isArray(value))return '['+value.map(signature).join(',')+']';
 if(value!==null&&typeof value==='object')return '{'+Object.keys(value).sort().map(name=>JSON.stringify(name)+':'+signature(value[name])).join(',')+'}';
 return JSON.stringify(value);
}
export const key=values=>JSON.stringify(values.map(tag));
export function compare(a,b){
 if(Object.is(a,b)||a===b)return 0;
 if(typeof a!==typeof b)return typeof a<typeof b?-1:1;
 return a<b?-1:1;
}
export function classify(field,value){
 return field.validate(value).state;
}
export function validator(column,policy,storedType=column.type){
 return createObservationValidator(column,column.validationPolicy??policy??defaultPolicy,storedType);
}
export function compatible(type,value){
 if(value===null)return true;
 if(typeof value!=='string'&&!scalar(value))return false;
 if(type==='unknown'||type==='mixed')return true;
 // Compatibility for ordering, key matching and output cells requires canonical stored values.
 if(numberType(type))return typeof value==='number'&&(type==='number'||Number.isSafeInteger(value));
 if(temporalType(type))return Number.isSafeInteger(value)&&validator({type},defaultPolicy)(value).state==='valid';
 return typeof value===(type==='text'?'string':type);
}
export function normalizedColumn(column,{name=column.name,type=column.type,changed=false,unit=column.unit}={}){
 if(changed)return {name,type,...(unit==null?{}:{unit})};
 const {id,...metadata}=column;
 return {...metadata,name};
}
export const outputColumn=(name,type,unit)=>normalizedColumn({}, {name:checkedName(name),type,unit,changed:true});
export function newColumn(name,type='number',unit){
 choices(type,TYPES,'Unsupported output type');
 return outputColumn(name,type,unit);
}
