import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {normalizeSmoothFit} from './scatter-smooth-fit.mjs';

const code='INVALID_STATISTICAL_REQUEST';
const invalid=()=>{throw new DataError(code,'Choose a valid fit for this group.');};
export function normalizeGroupFit(input,scatter){
 checkFields(input,['method','span','window'],code);
 const {method}=input;
 if(method==='none'||(scatter?method==='linear':method==='normal')){
  if(Object.keys(input).length!==1)invalid();
  return {method};
 }
 if(!scatter)invalid();
 const {scope,...fit}=normalizeSmoothFit({...input,scope:'all'});
 return fit;
}

export function normalizeScatterGroupFits(input){
 if(!Array.isArray(input)||input.length>24)invalid();
 const keys=new Set();
 return Array.from(input,entry=>{
  checkFields(entry,['key','fit'],code);
  if(typeof entry.key!=='string'||!/^[a-f0-9]{64}$/.test(entry.key)||keys.has(entry.key))invalid();
  keys.add(entry.key);
  return {key:entry.key,fit:normalizeGroupFit(entry.fit,true)};
 });
}

export function requestedGroupFits(view){
 return (view?.styles??[]).flatMap(({key,fit})=>fit?[{key,fit}]:[]).sort((a,b)=>a.key.localeCompare(b.key));
}
