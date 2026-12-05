import {DataError,ROLES,DEFAULT_LIMITS} from './dataset.mjs';
import {normalizeConfiguration} from './dataset-configuration.mjs';

// Pure mapping plan only: no registry, parser, rows, or registration side effects.
// Validate the raw draft again against its pinned preview. Registry-assigned
// identifiers are bound only after independent registry validation.
const plans=new WeakSet();
const encodings={date:'epoch-days',time:'midnight-ms',datetime:'unix-ms',duration:'elapsed-ms'};
export function planConfigurationMapping(draft,preview){
 const config=normalizeConfiguration(draft,preview);
 const columns=config.columns.map(c=>{
  const out={name:c.name,type:c.type,roles:Object.freeze(c.roles.filter(r=>ROLES.includes(r)))};
  for(const key of ['unit','levels'])if(c[key]!==undefined)out[key]=c[key];
  if(Object.hasOwn(encodings,c.type)){
   const t={encoding:encodings[c.type]};if(c.type==='datetime')t.timezone=c.temporal?.timezone??'UTC';
   if(c.temporal?.sourceFormat!==undefined)t.sourceFormat=c.temporal.sourceFormat;
   out.temporal=Object.freeze(t);
  }
  return Object.freeze(out);
 });
 // All unmapped metadata is retained explicitly, not silently discarded.
 // This sidecar must be committed atomically with the dataset in a later phase.
 const plan=Object.freeze({version:1,name:config.name,columns:Object.freeze(columns),configuration:config});plans.add(plan);return plan;
}
export function bindConfigurationColumnIds(plan,registryColumns){
 if(!plans.has(plan)||plan.version!==1||!Array.isArray(plan.configuration?.columns)||!Array.isArray(plan.columns)||!Array.isArray(registryColumns)||registryColumns.length!==plan.columns.length||registryColumns.length!==plan.configuration.columns.length||registryColumns.length>DEFAULT_LIMITS.columns)throw new DataError('INVALID_CONFIGURATION','Mapping column count mismatch');
 const ids=new Set(),draftIds=new Set();
 const result=Array.from(registryColumns,(c,i)=>{
  const draft=plan.configuration.columns[i],expected=plan.columns[i];
  if(!c||!draft||!expected||typeof draft.id!=='string'||draftIds.has(draft.id)||draft.sourceIndex!==i||typeof c.id!=='string'||!c.id.trim()||c.id.length>4096||ids.has(c.id)||c.name!==expected.name||c.type!==expected.type||JSON.stringify(c.roles)!==JSON.stringify(expected.roles))throw new DataError('INVALID_CONFIGURATION','Registry column identity or metadata mismatch');
  if(c.unit!==expected.unit|| (expected.levels===undefined?c.levels!==undefined:!Array.isArray(c.levels)||c.levels.length!==expected.levels.length||Array.from(c.levels).some((v,j)=>!Object.is(v,expected.levels[j]))))throw new DataError('INVALID_CONFIGURATION','Registry column metadata mismatch');
  if(expected.temporal===undefined?c.temporal!==undefined:!c.temporal||Object.keys(c.temporal).length!==Object.keys(expected.temporal).length||Object.keys(expected.temporal).some(k=>c.temporal[k]!==expected.temporal[k]))throw new DataError('INVALID_CONFIGURATION','Registry temporal metadata mismatch');
  ids.add(c.id);draftIds.add(draft.id);return Object.freeze({draftId:draft.id,registryId:c.id,sourceIndex:i});
 });
 const byId=new Map(result.map(c=>[c.draftId,c.registryId]));
 const config=plan.configuration,resolve=id=>{if(!byId.has(id))throw new DataError('INVALID_CONFIGURATION','Unknown mapped draft column');return byId.get(id);};
 const order=config.order.kind==='source'?Object.freeze({kind:'source'}):Object.freeze({kind:'column',columnId:resolve(config.order.columnId),direction:config.order.direction});
 return Object.freeze({version:1,columns:Object.freeze(result),order,...(config.subgroupId===undefined?{}:{subgroupId:resolve(config.subgroupId)}),...(config.stageId===undefined?{}:{stageId:resolve(config.stageId)})});
}
